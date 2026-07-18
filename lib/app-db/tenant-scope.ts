import type { Pool } from "pg";
import type { DbFilter, DbRequest } from "./types";
import { getAccessibleStoreIds } from "@/lib/auth/store-access";

export type TenantContext = {
  userId: string;
  merchantId: string | null;
  storeIds: string[];
};

const g = globalThis as unknown as {
  __voiceilaTenantCache?: Map<string, { at: number; ctx: TenantContext }>;
};

const CACHE_MS = 30_000;
const CACHE_MAX_ENTRIES = 500; // P2.9: 容量上限，防止无界增长

const DENY_MERCHANT_TABLES = new Set([
  "platform_admin_phones",
  "ai_provider",
  "ai_global_config",
]);

/** 关键业务表禁止通过通用数据库网关写入（P1.10），必须走专用领域命令 API */
const DENY_WRITE_TABLES = new Set([
  "sales_orders",
  "sales_order_items",
  "inventory_items",
  "inventory_batches",
  "members",
  "member_transactions",
  "stock_adjustments",
  "inbound_items",
  "inbound_tasks",
  "stock_take_orders",
  "stock_take_lines",
  "payment_transactions",
  "coupons",
  "member_coupons",
  "api_idempotency_records",
]);

const OWNER_USER_TABLES: Record<string, "owner_user_id" | "user_id"> = {
  stores: "owner_user_id",
  merchants: "owner_user_id",
  business_profiles: "owner_user_id",
  wechat_users: "user_id",
};

const MERCHANT_ID_TABLES = new Set(["merchant_roles", "merchant_user_roles", "merchant_ai_config"]);

const STORE_ID_TABLES = new Set([
  "product_types",
  "inventory_items",
  "inbound_items",
  "inbound_tasks",
  "inbound_field_dict",
  "stocktake_tasks",
  "stocktake_records",
  "members",
  "coupons",
  "sales_orders",
  "sales_order_items",
  "store_settings",
  "stock_adjustments",
  "member_transactions",
  "store_invite_codes",
  "member_coupons",
  "member_activity_logs",
  "product_color_options",
  "product_size_options",
  "sales_drafts",
  "stock_take_orders",
  "member_tags",
  "inventory_batches",
  "import_logs",
  "product_images",
  "ocr_recognition_logs",
]);

async function loadTenantContext(pool: Pool, userId: string): Promise<TenantContext> {
  const now = Date.now();
  const cache = g.__voiceilaTenantCache ?? new Map();
  g.__voiceilaTenantCache = cache;
  const hit = cache.get(userId);
  if (hit && now - hit.at < CACHE_MS) return hit.ctx;

  const storeIds = await getAccessibleStoreIds(pool, userId);
  const merchantR = await pool.query<{ id: string }>(
    `SELECT id FROM merchants
     WHERE owner_user_id = $1::uuid
        OR id IN (SELECT merchant_id FROM merchant_user_roles WHERE user_id = $1::uuid)
     ORDER BY created_at ASC
     LIMIT 1`,
    [userId]
  );
  const ctx: TenantContext = {
    userId,
    merchantId: merchantR.rows[0]?.id ?? null,
    storeIds,
  };
  cache.set(userId, { at: now, ctx });
  // P2.9: 容量淘汰，删除最旧条目
  if (cache.size > CACHE_MAX_ENTRIES) {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [k, v] of cache) {
      if (v.at < oldestTime) {
        oldestTime = v.at;
        oldestKey = k;
      }
    }
    if (oldestKey) cache.delete(oldestKey);
  }
  return ctx;
}

function filterEqValue(filters: DbFilter[], column: string): unknown | undefined {
  for (const f of filters) {
    if (f.kind === "eq" && f.column === column) return f.value;
  }
  return undefined;
}

function filterInValues(filters: DbFilter[], column: string): unknown[] | undefined {
  for (const f of filters) {
    if (f.kind === "in" && f.column === column) return f.values;
  }
  return undefined;
}

function assertUuidInSet(value: unknown, allowed: string[], label: string) {
  const id = String(value ?? "");
  if (!allowed.includes(id)) {
    throw new Error(`无权访问该${label}`);
  }
}

function assertAllInSet(values: unknown[], allowed: string[], label: string) {
  for (const v of values) {
    assertUuidInSet(v, allowed, label);
  }
}

function injectStoreScope(filters: DbFilter[], storeIds: string[]): DbFilter[] {
  if (storeIds.length === 0) {
    return [{ kind: "eq", column: "store_id", value: "00000000-0000-0000-0000-000000000000" }];
  }
  if (storeIds.length === 1) {
    return [{ kind: "eq", column: "store_id", value: storeIds[0] }, ...filters];
  }
  return [{ kind: "in", column: "store_id", values: [...storeIds] }, ...filters];
}

function injectIdScope(filters: DbFilter[], ids: string[]): DbFilter[] {
  if (ids.length === 0) {
    return [{ kind: "eq", column: "id", value: "00000000-0000-0000-0000-000000000000" }];
  }
  if (ids.length === 1) {
    return [{ kind: "eq", column: "id", value: ids[0] }, ...filters];
  }
  return [{ kind: "in", column: "id", values: [...ids] }, ...filters];
}

function injectOwnerFilter(filters: DbFilter[], column: string, userId: string): DbFilter[] {
  const rest = filters.filter((f) => !(f.kind === "eq" && f.column === column));
  return [{ kind: "eq", column, value: userId }, ...rest];
}

function hasStoreFilter(filters: DbFilter[]): boolean {
  return (
    filters.some((f) => f.kind === "eq" && f.column === "store_id") ||
    filters.some((f) => f.kind === "in" && f.column === "store_id")
  );
}

function validateStoreFilters(filters: DbFilter[], storeIds: string[]) {
  const eq = filterEqValue(filters, "store_id");
  if (eq !== undefined) {
    assertUuidInSet(eq, storeIds, "门店");
    return;
  }
  const ins = filterInValues(filters, "store_id");
  if (ins !== undefined) {
    assertAllInSet(ins, storeIds, "门店");
  }
}

function validateRowsStoreId(rows: Record<string, unknown>[] | undefined, storeIds: string[]) {
  if (!rows?.length) return;
  for (const row of rows) {
    if ("store_id" in row && row.store_id != null) {
      assertUuidInSet(row.store_id, storeIds, "门店");
    }
  }
}

function validatePatchStoreId(patch: Record<string, unknown> | undefined, storeIds: string[]) {
  if (patch && "store_id" in patch && patch.store_id != null) {
    assertUuidInSet(patch.store_id, storeIds, "门店");
  }
}

async function assertMemberTagAssignmentScope(
  pool: Pool,
  req: DbRequest,
  storeIds: string[]
): Promise<void> {
  if (storeIds.length === 0) throw new Error("当前账号无门店");

  const tagId = filterEqValue(req.filters, "tag_id");
  const memberId = filterEqValue(req.filters, "member_id");

  if (req.insertRows?.length) {
    for (const row of req.insertRows) {
      if (row.tag_id) {
        const r = await pool.query(`SELECT store_id FROM member_tags WHERE id = $1::uuid`, [row.tag_id]);
        if (!r.rows[0]) throw new Error("标签不存在");
        assertUuidInSet(r.rows[0].store_id, storeIds, "门店");
      }
      if (row.member_id) {
        const r = await pool.query(`SELECT store_id FROM members WHERE id = $1::uuid`, [row.member_id]);
        if (!r.rows[0]) throw new Error("会员不存在");
        assertUuidInSet(r.rows[0].store_id, storeIds, "门店");
      }
    }
    return;
  }

  if (tagId) {
    const r = await pool.query(`SELECT store_id FROM member_tags WHERE id = $1::uuid`, [tagId]);
    if (!r.rows[0]) throw new Error("标签不存在");
    assertUuidInSet(r.rows[0].store_id, storeIds, "门店");
    return;
  }

  if (memberId) {
    const r = await pool.query(`SELECT store_id FROM members WHERE id = $1::uuid`, [memberId]);
    if (!r.rows[0]) throw new Error("会员不存在");
    assertUuidInSet(r.rows[0].store_id, storeIds, "门店");
    return;
  }

  if (req.operation === "select" || req.operation === "delete" || req.operation === "update") {
    throw new Error("缺少 tag_id 或 member_id 访问范围");
  }
}

async function assertStockTakeLineScope(
  pool: Pool,
  req: DbRequest,
  storeIds: string[]
): Promise<void> {
  if (storeIds.length === 0) throw new Error("当前账号无门店");

  const assertOrderInStore = async (orderId: unknown) => {
    if (!orderId) throw new Error("缺少 take_order_id");
    const r = await pool.query<{ store_id: string }>(
      `SELECT store_id FROM stock_take_orders WHERE id = $1::uuid`,
      [orderId]
    );
    if (!r.rows[0]) throw new Error("盘点单不存在");
    assertUuidInSet(r.rows[0].store_id, storeIds, "门店");
  };

  if (req.insertRows?.length) {
    for (const row of req.insertRows) {
      await assertOrderInStore(row.take_order_id);
      if (row.inventory_item_id) {
        const inv = await pool.query<{ store_id: string }>(
          `SELECT store_id FROM inventory_items WHERE id = $1::uuid`,
          [row.inventory_item_id]
        );
        if (!inv.rows[0]) throw new Error("库存 SKU 不存在");
        assertUuidInSet(inv.rows[0].store_id, storeIds, "门店");
      }
    }
    return;
  }

  const takeOrderId = filterEqValue(req.filters, "take_order_id");
  if (takeOrderId) {
    await assertOrderInStore(takeOrderId);
    return;
  }

  const lineId = filterEqValue(req.filters, "id");
  if (lineId) {
    const r = await pool.query<{ store_id: string }>(
      `SELECT o.store_id
       FROM stock_take_lines l
       JOIN stock_take_orders o ON o.id = l.take_order_id
       WHERE l.id = $1::uuid`,
      [lineId]
    );
    if (!r.rows[0]) throw new Error("盘点行不存在");
    assertUuidInSet(r.rows[0].store_id, storeIds, "门店");
    return;
  }

  if (req.operation === "select" || req.operation === "delete" || req.operation === "update") {
    throw new Error("缺少盘点单访问范围");
  }
}

function applyStoreScopedRequest(req: DbRequest, tenant: TenantContext): DbRequest {
  const filters = [...req.filters];
  validateStoreFilters(filters, tenant.storeIds);
  validateRowsStoreId(req.insertRows, tenant.storeIds);
  validatePatchStoreId(req.updatePatch, tenant.storeIds);

  if (req.operation === "select" || req.operation === "update" || req.operation === "delete") {
    if (!hasStoreFilter(filters) && tenant.storeIds.length > 0) {
      req.filters = injectStoreScope(filters, tenant.storeIds);
    } else if (!hasStoreFilter(filters)) {
      req.filters = [{ kind: "eq", column: "store_id", value: "00000000-0000-0000-0000-000000000000" }];
    } else {
      req.filters = filters;
    }
  }

  if (req.operation === "insert" || req.operation === "upsert") {
    for (const row of req.insertRows ?? []) {
      if (row.store_id == null) throw new Error("缺少 store_id");
      assertUuidInSet(row.store_id, tenant.storeIds, "门店");
    }
  }

  return req;
}

function bustTenantCache(userId: string) {
  g.__voiceilaTenantCache?.delete(userId);
}

export async function enforceTenantScope(pool: Pool, userId: string, req: DbRequest): Promise<DbRequest> {
  if (DENY_MERCHANT_TABLES.has(req.table)) {
    throw new Error("该数据表不允许通过此接口访问");
  }

  if (DENY_WRITE_TABLES.has(req.table) && req.operation !== "select") {
    throw new Error(`关键业务表 ${req.table} 不允许通过通用网关写入，请使用专用 API`);
  }

  const tenant = await loadTenantContext(pool, userId);

  if (req.table === "stores" && (req.operation === "insert" || req.operation === "delete")) {
    bustTenantCache(userId);
  }

  const ownerCol = OWNER_USER_TABLES[req.table];
  if (ownerCol) {
    const filters = [...req.filters];

    if (req.table === "stores") {
      if (req.operation === "select") {
        const sid = filterEqValue(filters, "id");
        if (sid) assertUuidInSet(sid, tenant.storeIds, "门店");
        req.filters = injectIdScope(filters, tenant.storeIds);
        return req;
      }
      if (req.operation === "update" || req.operation === "delete") {
        req.filters = injectOwnerFilter(filters, ownerCol, userId);
        const sid = filterEqValue(filters, "id");
        if (sid) assertUuidInSet(sid, tenant.storeIds, "门店");
        return req;
      }
    }

    if (req.table === "merchants" && req.operation === "select") {
      const mid = filterEqValue(filters, "id");
      if (mid !== undefined) {
        assertUuidInSet(mid, tenant.merchantId ? [tenant.merchantId] : [], "商户");
      }
      req.filters = injectIdScope(filters, tenant.merchantId ? [tenant.merchantId] : []);
      return req;
    }

    if (req.operation === "select" || req.operation === "update" || req.operation === "delete") {
      req.filters = injectOwnerFilter(filters, ownerCol, userId);
    }

    if (req.operation === "insert" || req.operation === "upsert") {
      for (const row of req.insertRows ?? []) {
        const key = ownerCol;
        if (String(row[key] ?? "") !== userId) {
          throw new Error("无权写入该资源");
        }
      }
    }

    return req;
  }

  if (MERCHANT_ID_TABLES.has(req.table)) {
    if (!tenant.merchantId) throw new Error("未找到商户主体");
    if (req.operation === "select" || req.operation === "delete" || req.operation === "update") {
      req.filters = injectOwnerFilter(req.filters, "merchant_id", tenant.merchantId);
    }
    for (const row of req.insertRows ?? []) {
      if (row.merchant_id != null) assertUuidInSet(row.merchant_id, [tenant.merchantId], "商户");
      else row.merchant_id = tenant.merchantId;
    }
    return req;
  }

  if (STORE_ID_TABLES.has(req.table)) {
    if (tenant.storeIds.length === 0 && req.operation !== "select") {
      throw new Error("当前账号无门店");
    }
    return applyStoreScopedRequest(req, tenant);
  }

  if (req.table === "member_tag_assignments") {
    await assertMemberTagAssignmentScope(pool, req, tenant.storeIds);
    return req;
  }

  if (req.table === "stock_take_lines") {
    await assertStockTakeLineScope(pool, req, tenant.storeIds);
    return req;
  }

  throw new Error(`未配置表访问策略: ${req.table}`);
}
