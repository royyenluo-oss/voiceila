-- 选点交互：map（地图拖动选点 + 下方列表）| list（仅搜索列表）
-- psql -h 127.0.0.1 -U postgres -d voiceila -f postgres/map-pick-mode-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

ALTER TABLE IF EXISTS public.system_config
  ADD COLUMN IF NOT EXISTS map_pick_mode text NOT NULL DEFAULT 'map';

UPDATE public.system_config
SET map_pick_mode = 'map'
WHERE id = 1 AND (map_pick_mode IS NULL OR map_pick_mode = '');
