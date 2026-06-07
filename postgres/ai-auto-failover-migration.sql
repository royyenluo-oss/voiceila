-- 全局 AI：是否允许 OCR/LLM 调用失败时自动切换下一可用引擎
-- psql -d voiceila -f postgres/ai-auto-failover-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

ALTER TABLE public.ai_global_config
  ADD COLUMN IF NOT EXISTS auto_failover_enabled boolean NOT NULL DEFAULT false;
