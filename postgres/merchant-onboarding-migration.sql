-- 商户入驻：行业、门牌、选点坐标、完成标记
-- psql -d voiceila -f postgres/merchant-onboarding-migration.sql

\set ON_ERROR_STOP on

ALTER TABLE IF EXISTS public.merchants
  ADD COLUMN IF NOT EXISTS industry text,
  ADD COLUMN IF NOT EXISTS door_number text,
  ADD COLUMN IF NOT EXISTS onboarding_completed boolean NOT NULL DEFAULT false;

ALTER TABLE IF EXISTS public.stores
  ADD COLUMN IF NOT EXISTS poi_name text,
  ADD COLUMN IF NOT EXISTS door_number text,
  ADD COLUMN IF NOT EXISTS latitude double precision,
  ADD COLUMN IF NOT EXISTS longitude double precision;

-- 历史已补全资料的商户视为已完成入驻
UPDATE public.merchants
SET onboarding_completed = true
WHERE onboarding_completed = false
  AND trim(coalesce(shop_name, '')) <> ''
  AND trim(coalesce(contact_name, '')) <> ''
  AND trim(coalesce(contact_phone, '')) <> ''
  AND trim(coalesce(address, '')) <> '';

CREATE INDEX IF NOT EXISTS idx_merchants_onboarding
  ON public.merchants (onboarding_completed)
  WHERE onboarding_completed = false;
