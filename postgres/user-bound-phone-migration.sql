-- Verified phone binding for WeChat / mini-program users
-- psql -d voiceila -f postgres/user-bound-phone-migration.sql

\set ON_ERROR_STOP on

ALTER TABLE IF EXISTS public.wechat_users
  ADD COLUMN IF NOT EXISTS bound_phone varchar(11);

CREATE INDEX IF NOT EXISTS idx_wechat_users_bound_phone
  ON public.wechat_users (bound_phone)
  WHERE bound_phone IS NOT NULL AND bound_phone <> '';
