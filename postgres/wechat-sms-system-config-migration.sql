-- WeChat openid binding + system SMS config
-- psql -d voiceila -f postgres/wechat-sms-system-config-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

-- Merchant: permanent WeChat identity binding
ALTER TABLE IF EXISTS public.merchants
  ADD COLUMN IF NOT EXISTS wechat_openid varchar(128);

CREATE UNIQUE INDEX IF NOT EXISTS idx_merchants_wechat_openid
  ON public.merchants (wechat_openid)
  WHERE wechat_openid IS NOT NULL AND wechat_openid <> '';

-- WeChat users: openid -> user_id (before merchant profile is complete)
ALTER TABLE IF EXISTS public.wechat_users
  ADD COLUMN IF NOT EXISTS openid varchar(128);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wechat_users_openid
  ON public.wechat_users (openid)
  WHERE openid IS NOT NULL AND openid <> '';

-- Platform system config (singleton row id=1)
CREATE TABLE IF NOT EXISTS public.system_config (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  sms_secret_id text NOT NULL DEFAULT '',
  sms_secret_key text NOT NULL DEFAULT '',
  sms_template_id text NOT NULL DEFAULT '',
  sms_sign_name text NOT NULL DEFAULT '',
  is_sms_enabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.system_config (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;
