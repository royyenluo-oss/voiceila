import {
  appendToOptionPool,
  defaultInboundFieldDict,
  sortDictItems,
  type InboundFieldDictItem,
} from "@/lib/inbound-field-dict";

type Db = ReturnType<typeof import("@/lib/app-db/client").createAppDbClient>;

export async function loadInboundFieldDict(
  supabase: Db,
  storeId: string
): Promise<InboundFieldDictItem[]> {
  const { data, error } = await supabase
    .from("inbound_field_dict")
    .select("*")
    .eq("store_id", storeId)
    .order("sort_order", { ascending: true });
  if (error) {
    if (/does not exist|relation|not allowed/i.test(error.message)) {
      return defaultInboundFieldDict(storeId);
    }
    throw new Error(error.message);
  }
  const rows = (data ?? []) as InboundFieldDictItem[];
  if (rows.length === 0) return defaultInboundFieldDict(storeId);
  return sortDictItems(rows);
}

export async function saveInboundFieldDict(
  supabase: Db,
  storeId: string,
  items: InboundFieldDictItem[]
): Promise<void> {
  const sorted = sortDictItems(items);
  await supabase.from("inbound_field_dict").delete().eq("store_id", storeId);
  const payload = sorted.map((item) => ({
    store_id: storeId,
    sort_order: item.sort_order,
    field_key: item.field_key,
    field_label: item.field_label,
    control_type: item.control_type,
    default_value: item.default_value,
    option_pool: item.option_pool,
    data_type: item.data_type,
  }));
  const { error } = await supabase.from("inbound_field_dict").insert(payload);
  if (error) throw new Error(error.message);
}

export async function learnInboundFieldPools(
  supabase: Db,
  storeId: string,
  items: InboundFieldDictItem[],
  learn: Map<string, string[]>
): Promise<void> {
  if (learn.size === 0) return;
  const updated = items.map((item) => {
    const add = learn.get(item.field_key);
    if (!add?.length) return item;
    return { ...item, option_pool: appendToOptionPool(item.option_pool, add) };
  });
  try {
    await saveInboundFieldDict(supabase, storeId, updated);
  } catch {
    /* 表未迁移时忽略 */
  }
}
