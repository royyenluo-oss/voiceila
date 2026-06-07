-- 语音合成（TTS）引擎：扩展 ai_provider 类型 + 百度短文本在线合成种子
-- psql -d voiceila -f postgres/baidu-tts-migration.sql

\set ON_ERROR_STOP on

ALTER TABLE public.ai_provider DROP CONSTRAINT IF EXISTS ai_provider_provider_type_check;
ALTER TABLE public.ai_provider
  ADD CONSTRAINT ai_provider_provider_type_check
  CHECK (provider_type IN ('ocr', 'llm', 'tts'));

ALTER TABLE public.ai_global_config
  ADD COLUMN IF NOT EXISTS tts_provider_id uuid REFERENCES public.ai_provider (id) ON DELETE SET NULL;

ALTER TABLE public.ai_global_config
  ADD COLUMN IF NOT EXISTS merchant_allowed_tts_ids uuid[] NOT NULL DEFAULT '{}';

ALTER TABLE public.merchant_ai_config
  ADD COLUMN IF NOT EXISTS tts_provider_id uuid REFERENCES public.ai_provider (id) ON DELETE SET NULL;

INSERT INTO public.ai_provider (
  name, provider_type, version_tag, template_key, api_url, api_key, model_name,
  auth_type, temperature, ocr_prompt, struct_prompt, extra_config, is_enabled, is_system, sort_order
)
SELECT
  '百度短文本在线合成',
  'tts',
  '1.0',
  'baidu_tts',
  'https://tsn.baidu.com/text2audio',
  '',
  '0',
  'token',
  0.10,
  '',
  '',
  '{"spd":5,"pit":5,"vol":5,"per":0,"aue":3,"cuid":"voiceila","voice_library":"basic"}'::jsonb,
  true,
  true,
  10
WHERE NOT EXISTS (
  SELECT 1 FROM public.ai_provider WHERE template_key = 'baidu_tts' AND is_system = true
);

UPDATE public.ai_global_config
SET tts_provider_id = (
  SELECT id FROM public.ai_provider WHERE template_key = 'baidu_tts' AND is_system = true LIMIT 1
)
WHERE tts_provider_id IS NULL
  AND EXISTS (SELECT 1 FROM public.ai_provider WHERE template_key = 'baidu_tts' AND is_system = true);
