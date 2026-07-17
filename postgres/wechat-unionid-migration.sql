-- 微信 unionid：跨开放平台 / 公众号 / 小程序识别同一用户
-- psql -d voiceila -f postgres/wechat-unionid-migration.sql

\set ON_ERROR_STOP on

ALTER TABLE IF EXISTS public.wechat_users
  ADD COLUMN IF NOT EXISTS unionid varchar(128);

CREATE UNIQUE INDEX IF NOT EXISTS idx_wechat_users_unionid
  ON public.wechat_users (unionid)
  WHERE unionid IS NOT NULL AND unionid <> '';
