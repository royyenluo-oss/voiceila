-- 用户协议与隐私政策（超管后台可配置，支持换行）
\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

ALTER TABLE IF EXISTS public.system_config
  ADD COLUMN IF NOT EXISTS terms_content text NOT NULL DEFAULT '';

ALTER TABLE IF EXISTS public.system_config
  ADD COLUMN IF NOT EXISTS privacy_content text NOT NULL DEFAULT '';
