-- 地图服务商：tencent | amap（Key 仍配置在 .env.local）
-- psql -d voiceila -f postgres/map-provider-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

ALTER TABLE IF EXISTS public.system_config
  ADD COLUMN IF NOT EXISTS map_provider text NOT NULL DEFAULT 'tencent';

UPDATE public.system_config
SET map_provider = 'tencent'
WHERE id = 1 AND (map_provider IS NULL OR map_provider = '');
