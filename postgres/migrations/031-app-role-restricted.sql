-- Phase 1 Task P1.13: 收敛数据库应用角色权限
-- voiceila_app 角色只能通过专用 API（领域命令）写入关键业务表
-- 通用网关 /api/db/execute 已在应用层禁止关键表写入，此迁移为数据库层第二道边界

-- 确保 voiceila_app 角色存在
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'voiceila_app') THEN
    CREATE ROLE voiceila_app LOGIN PASSWORD 'change-me-in-production';
  END IF;
END
$$;

-- 授予基础读取权限
GRANT USAGE ON SCHEMA public TO voiceila_app;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO voiceila_app;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO voiceila_app;

-- 关键业务表：仅授予 SELECT，禁止直接 INSERT/UPDATE/DELETE
-- 写入必须通过专用领域命令 API（在应用层使用超级连接或存储过程）
REVOKE INSERT, UPDATE, DELETE ON
  sales_orders, sales_order_items, inventory_items, inventory_batches,
  members, member_transactions, stock_adjustments, payment_transactions,
  api_idempotency_records
FROM voiceila_app;

-- 非关键表（配置、日志等）允许完整 CRUD
GRANT INSERT, UPDATE, DELETE ON
  store_settings, product_types, product_color_options, product_size_options,
  ocr_recognition_logs, import_logs, platform_api_usage_logs, platform_audit_logs,
  sales_drafts, member_tags, member_activity_logs, store_invite_codes,
  product_images, inventory_batches, inbound_items, inbound_tasks,
  stock_take_orders, stock_take_lines, stocktake_tasks, stocktake_records,
  coupons, member_coupons
TO voiceila_app;

-- 默认权限：未来新建的表自动授予 SELECT
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO voiceila_app;

COMMENT ON ROLE voiceila_app IS '应用低权限角色：关键业务表只读，写入须走专用领域命令 API';
