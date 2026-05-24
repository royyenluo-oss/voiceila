import type { AppDbClient } from "@/lib/app-db/client";
import type { ConflictMode, MigrateInventoryRow, MigrateMemberRow, MigrateOrderRow } from "@/lib/migrate-parsers";

export type ImportFailure = { row: number; message: string; payload?: unknown };

export type ImportResult = {
  success: number;
  failures: ImportFailure[];
};

function importReportLines(label: string, success: number, failures: ImportFailure[]) {
  const lines = [
    `${label}：成功 ${success} 条，失败 ${failures.length} 条`,
    `记录时间：${new Date().toISOString()}`,
    ...failures.slice(0, 50).map((f) => `第 ${f.row} 行：${f.message}`),
  ];
  if (failures.length > 50) lines.push(`… 另有 ${failures.length - 50} 条失败未完整列出`);
  return lines;
}

function paySplit(method: string, total: number) {
  const t = Math.max(0, total);
  const m = (method || "现金").toLowerCase();
  const z = { cash: 0, wechat: 0, alipay: 0, card: 0 };
  if (m.includes("微")) z.wechat = t;
  else if (m.includes("支") || m.includes("宝")) z.alipay = t;
  else if (m.includes("卡")) z.card = t;
  else z.cash = t;
  return z;
}

async function writeImportLog(
  supabase: AppDbClient,
  payload: {
    store_id: string;
    source: "ocr" | "excel";
    data_type: "inventory" | "order" | "member";
    conflict_mode: ConflictMode;
    success_count: number;
    fail_count: number;
    summary: string;
    detail: unknown;
  }
) {
  const { error } = await supabase.from("import_logs").insert({
    store_id: payload.store_id,
    source: payload.source,
    data_type: payload.data_type,
    conflict_mode: payload.conflict_mode,
    success_count: payload.success_count,
    fail_count: payload.fail_count,
    summary: payload.summary,
    detail: payload.detail as object,
  });
  if (error && !/import_logs|schema cache|does not exist/i.test(error.message)) {
    console.warn("import_logs:", error.message);
  }
}

export async function importInventory(
  supabase: AppDbClient,
  storeId: string,
  rows: MigrateInventoryRow[],
  conflictMode: ConflictMode,
  source: "ocr" | "excel"
): Promise<ImportResult> {
  const failures: ImportFailure[] = [];
  let success = 0;
  const { data: types } = await supabase.from("product_types").select("id,name").eq("store_id", storeId);
  const typeMap = Object.fromEntries(((types as { id: string; name: string }[]) ?? []).map((t) => [t.name.trim(), t.id]));

  for (let i = 0; i < rows.length; i++) {
    const base = rows[i];
    const rowNum = i + 1;
    try {
      if (!base.style?.trim() || !base.product_code?.trim()) {
        failures.push({ row: rowNum, message: "缺少商品名称或条码", payload: base });
        continue;
      }
      let typeId = typeMap[base.product_type_name?.trim()] ?? null;
      if (!typeId) {
        const first = (types as { id: string; name: string }[])?.[0];
        if (!first) {
          failures.push({ row: rowNum, message: "门店下无商品类型，请先在系统设置中新增「商品类型」", payload: base });
          continue;
        }
        typeId = first.id;
      }

      let productCode = base.product_code.trim();
      const color = (base.color || "默认").trim();
      const size = (base.size || "均码").trim();
      const nowIso = new Date().toISOString();
      const qty = Math.max(1, Math.trunc(base.quantity));

      const lookup = async (code: string) =>
        supabase
          .from("inventory_items")
          .select("id,current_stock")
          .eq("store_id", storeId)
          .eq("product_code", code)
          .eq("color", color)
          .eq("size", size)
          .maybeSingle();

      let { data: existing } = await lookup(productCode);

      if (existing?.id && conflictMode === "skip") {
        failures.push({ row: rowNum, message: "重复条码+颜色+尺码（已跳过）", payload: base });
        continue;
      }
      if (existing?.id && conflictMode === "new") {
        const suffix = `M${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
        productCode = `${productCode}-${suffix}`.slice(0, 120);
        const { data: again } = await lookup(productCode);
        if (again?.id) {
          failures.push({ row: rowNum, message: "生成新条码后仍冲突，请手动修改条码", payload: base });
          continue;
        }
        existing = null;
      }

      if (existing?.id && conflictMode === "overwrite") {
        const cur = Number((existing as { current_stock: number }).current_stock ?? 0);
        const { error: u } = await supabase
          .from("inventory_items")
          .update({
            current_stock: cur + qty,
            cost_price: base.cost_price,
            sale_price: base.sale_price,
            style: base.style.trim(),
            product_type_id: typeId,
            last_inbound_at: nowIso,
            updated_at: nowIso,
          })
          .eq("id", (existing as { id: string }).id);
        if (u) {
          failures.push({ row: rowNum, message: u.message, payload: base });
          continue;
        }
        await supabase.from("inventory_batches").insert({
          store_id: storeId,
          inventory_item_id: (existing as { id: string }).id,
          qty_initial: qty,
          qty_remaining: qty,
          unit_cost: base.cost_price,
          received_at: nowIso,
          note: "搬家导入",
        });
        success++;
        continue;
      }

      const { data: still } = await lookup(productCode);
      if (still?.id) {
        failures.push({ row: rowNum, message: "重复 SKU（请选择覆盖或跳过）", payload: base });
        continue;
      }

      const { data: created, error: ce } = await supabase
        .from("inventory_items")
        .insert({
          store_id: storeId,
          product_code: productCode,
          style: base.style.trim(),
          product_type_id: typeId,
          color,
          size,
          current_stock: qty,
          safe_stock: 0,
          cost_price: base.cost_price,
          sale_price: base.sale_price,
          last_inbound_at: nowIso,
          updated_at: nowIso,
        })
        .select("id")
        .single();
      if (ce || !created) {
        failures.push({ row: rowNum, message: ce?.message ?? "插入失败", payload: base });
        continue;
      }
      await supabase.from("inventory_batches").insert({
        store_id: storeId,
        inventory_item_id: (created as { id: string }).id,
        qty_initial: qty,
        qty_remaining: qty,
        unit_cost: base.cost_price,
        received_at: nowIso,
        note: "搬家导入",
      });
      success++;
    } catch (e) {
      failures.push({ row: rowNum, message: String(e), payload: base });
    }
  }

  await writeImportLog(supabase, {
    store_id: storeId,
    source,
    data_type: "inventory",
    conflict_mode: conflictMode,
    success_count: success,
    fail_count: failures.length,
    summary: `库存导入 成功 ${success} 条，失败 ${failures.length} 条`,
    detail: {
      failures: failures.slice(0, 200),
      report_lines: importReportLines("库存导入", success, failures),
    },
  });

  return { success, failures };
}

export async function importMembers(
  supabase: AppDbClient,
  storeId: string,
  rows: MigrateMemberRow[],
  conflictMode: ConflictMode,
  source: "ocr" | "excel"
): Promise<ImportResult> {
  const failures: ImportFailure[] = [];
  let success = 0;

  for (let i = 0; i < rows.length; i++) {
    let r = { ...rows[i] };
    const rowNum = i + 1;
    try {
      const phone = (r.phone || "").replace(/\s/g, "");
      let memberNo = (r.member_no || "").trim();
      if (!memberNo && phone) memberNo = phone;
      if (!memberNo) {
        failures.push({ row: rowNum, message: "缺少会员编号或手机号", payload: r });
        continue;
      }

      const { data: byNo } = await supabase
        .from("members")
        .select("id")
        .eq("store_id", storeId)
        .eq("member_no", memberNo)
        .maybeSingle();

      const { data: byPhone } =
        phone.length >= 8
          ? await supabase.from("members").select("id").eq("store_id", storeId).eq("phone", phone).maybeSingle()
          : { data: null };

      const dup = byNo ?? byPhone;
      if (dup?.id && conflictMode === "skip") {
        failures.push({ row: rowNum, message: "重复会员编号或手机号（已跳过）", payload: r });
        continue;
      }

      if (dup?.id && conflictMode === "overwrite") {
        const { error: u } = await supabase
          .from("members")
          .update({
            name: r.name || null,
            phone: phone || null,
            level: r.level || "普通",
            balance: r.balance,
            points_balance: r.points_balance,
            birthday: r.birthday || null,
            gender: r.gender || null,
            registration_source: "manual",
          })
          .eq("id", (dup as { id: string }).id);
        if (u) failures.push({ row: rowNum, message: u.message, payload: r });
        else success++;
        continue;
      }

      if (dup?.id && conflictMode === "new") {
        memberNo = `${memberNo}-M${Math.random().toString(36).slice(2, 6).toUpperCase()}`.slice(0, 120);
        const { data: clash } = await supabase
          .from("members")
          .select("id")
          .eq("store_id", storeId)
          .eq("member_no", memberNo)
          .maybeSingle();
        if (clash?.id) {
          failures.push({ row: rowNum, message: "生成新会员编号后仍冲突，请重试", payload: r });
          continue;
        }
      }

      const { error: ins } = await supabase.from("members").insert({
        store_id: storeId,
        member_no: memberNo,
        name: r.name || null,
        phone: phone || null,
        level: r.level || "普通",
        balance: r.balance,
        points_balance: r.points_balance,
        birthday: r.birthday?.trim() ? r.birthday.trim().slice(0, 10) : null,
        gender: r.gender?.trim() ? r.gender.trim().slice(0, 20) : null,
        registration_source: "manual",
      });
      if (ins) failures.push({ row: rowNum, message: ins.message, payload: r });
      else success++;
    } catch (e) {
      failures.push({ row: rowNum, message: String(e), payload: r });
    }
  }

  await writeImportLog(supabase, {
    store_id: storeId,
    source,
    data_type: "member",
    conflict_mode: conflictMode,
    success_count: success,
    fail_count: failures.length,
    summary: `会员导入 成功 ${success} 条，失败 ${failures.length} 条`,
    detail: {
      failures: failures.slice(0, 200),
      report_lines: importReportLines("会员导入", success, failures),
    },
  });

  return { success, failures };
}

/** 历史订单：仅写入主单+一条汇总明细，不扣减当前库存 */
export async function importOrders(
  supabase: AppDbClient,
  storeId: string,
  rows: MigrateOrderRow[],
  conflictMode: ConflictMode,
  source: "ocr" | "excel"
): Promise<ImportResult> {
  const failures: ImportFailure[] = [];
  let success = 0;

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const rowNum = i + 1;
    try {
      if (!r.order_no?.trim()) {
        failures.push({ row: rowNum, message: "缺少订单编号", payload: r });
        continue;
      }
      let orderNoFinal = r.order_no.trim();
      const { data: exists } = await supabase
        .from("sales_orders")
        .select("id")
        .eq("store_id", storeId)
        .eq("order_no", orderNoFinal)
        .maybeSingle();

      if (exists?.id) {
        if (conflictMode === "skip") {
          failures.push({ row: rowNum, message: "订单号重复（已跳过）", payload: r });
          continue;
        }
        if (conflictMode === "new") {
          orderNoFinal = `${orderNoFinal}-M${Math.random().toString(36).slice(2, 6).toUpperCase()}`.slice(0, 120);
        } else if (conflictMode === "overwrite") {
          await supabase.from("sales_order_items").delete().eq("order_id", (exists as { id: string }).id);
          await supabase.from("sales_orders").delete().eq("id", (exists as { id: string }).id);
        }
      }

      if (conflictMode === "new" && exists?.id) {
        const { data: clash } = await supabase
          .from("sales_orders")
          .select("id")
          .eq("store_id", storeId)
          .eq("order_no", orderNoFinal)
          .maybeSingle();
        if (clash?.id) {
          orderNoFinal = `${r.order_no.trim()}-M${Date.now().toString(36).toUpperCase()}`.slice(0, 120);
        }
      }

      const pay = paySplit(r.pay_method, r.total_amount);
      const createdAt = (() => {
        const t = new Date(r.order_time.replace(" ", "T"));
        return Number.isNaN(t.getTime()) ? new Date().toISOString() : t.toISOString();
      })();

      const { data: ord, error: oe } = await supabase
        .from("sales_orders")
        .insert({
          store_id: storeId,
          order_no: orderNoFinal,
          customer_type: "walk_in",
          member_id: null,
          sales_mode: "retail",
          sales_staff: r.customer_name ? `客户:${r.customer_name.slice(0, 40)}` : "搬家导入",
          subtotal: r.total_amount,
          points_used: 0,
          points_deduct_amount: 0,
          coupon_id: null,
          coupon_discount: 0,
          total_amount: r.total_amount,
          balance_deduct_amount: 0,
          rounding_delta: 0,
          receivable_raw: r.total_amount,
          paid_cash: pay.cash,
          paid_alipay: pay.alipay,
          paid_wechat: pay.wechat,
          paid_card: pay.card,
          order_kind: "sale",
          ref_order_id: null,
          status: "completed",
          created_at: createdAt,
        })
        .select("id")
        .single();

      if (oe || !ord) {
        failures.push({ row: rowNum, message: oe?.message ?? "主单失败", payload: r });
        continue;
      }

      const oid = (ord as { id: string }).id;
      const { error: ie } = await supabase.from("sales_order_items").insert({
        store_id: storeId,
        order_id: oid,
        inventory_item_id: null,
        product_code: "MIGRATE",
        style: (r.line_summary || "历史明细").slice(0, 200),
        color: "-",
        size: "-",
        quantity: 1,
        unit_price: r.total_amount,
        discount_percent: 0,
        line_total: r.total_amount,
      });
      if (ie) {
        await supabase.from("sales_orders").delete().eq("id", oid);
        failures.push({ row: rowNum, message: ie.message, payload: r });
        continue;
      }
      success++;
    } catch (e) {
      failures.push({ row: rowNum, message: String(e), payload: r });
    }
  }

  await writeImportLog(supabase, {
    store_id: storeId,
    source,
    data_type: "order",
    conflict_mode: conflictMode,
    success_count: success,
    fail_count: failures.length,
    summary: `订单导入 成功 ${success} 条，失败 ${failures.length} 条（仅档案，不扣库存）`,
    detail: {
      failures: failures.slice(0, 200),
      report_lines: importReportLines("订单导入", success, failures),
    },
  });

  return { success, failures };
}
