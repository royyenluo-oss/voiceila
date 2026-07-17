-- 应用专用数据库角色 voiceila_app（低权限，仅业务表 CRUD）
-- GRANT CONNECT 由 scripts/create-app-db-user.mjs 按库名执行
-- 创建登录密码: node scripts/create-app-db-user.mjs

\set ON_ERROR_STOP on

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'voiceila_app') THEN
    CREATE ROLE voiceila_app NOLOGIN;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO voiceila_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO voiceila_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO voiceila_app;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO voiceila_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO voiceila_app;

-- 禁止 DDL；迁移脚本仍以 postgres 执行
REVOKE CREATE ON SCHEMA public FROM voiceila_app;
