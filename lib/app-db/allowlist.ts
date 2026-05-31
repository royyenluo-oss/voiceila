/** Tables exposed through /api/db/execute (must match postgres/voiceila-init.sql). */
export const ALLOWED_TABLES = new Set([
  "stores",
  "wechat_users",
  "business_profiles",
  "product_types",
  "inventory_items",
  "inbound_items",
  "inbound_tasks",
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
  "stock_take_lines",
  "member_tags",
  "member_tag_assignments",
  "inventory_batches",
  "import_logs",
  "inbound_field_dict",
  "merchants",
  "ai_provider",
  "ai_global_config",
  "merchant_ai_config",
  "merchant_roles",
  "merchant_user_roles",
  "platform_admin_phones",
  "product_images",
  "ocr_recognition_logs",
]);

export function assertAllowedTable(table: string) {
  if (!ALLOWED_TABLES.has(table)) {
    throw new Error(`Table not allowed: ${table}`);
  }
}
