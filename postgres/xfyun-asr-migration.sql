-- 语音识别（ASR）引擎：百度录后识别 + 讯飞听写/转写
-- psql -d voiceila -f postgres/xfyun-asr-migration.sql

\set ON_ERROR_STOP on

ALTER TABLE public.ai_provider DROP CONSTRAINT IF EXISTS ai_provider_provider_type_check;
ALTER TABLE public.ai_provider
  ADD CONSTRAINT ai_provider_provider_type_check
  CHECK (provider_type IN ('ocr', 'llm', 'tts', 'asr'));

ALTER TABLE public.ai_global_config
  ADD COLUMN IF NOT EXISTS asr_provider_id uuid REFERENCES public.ai_provider (id) ON DELETE SET NULL;

ALTER TABLE public.ai_global_config
  ADD COLUMN IF NOT EXISTS merchant_allowed_asr_ids uuid[] NOT NULL DEFAULT '{}';

ALTER TABLE public.merchant_ai_config
  ADD COLUMN IF NOT EXISTS asr_provider_id uuid REFERENCES public.ai_provider (id) ON DELETE SET NULL;

INSERT INTO public.ai_provider (
  name, provider_type, version_tag, template_key, api_url, api_key, model_name,
  auth_type, temperature, ocr_prompt, struct_prompt, extra_config, is_enabled, is_system, sort_order
)
SELECT
  '百度语音识别（录后识别）',
  'asr',
  '1.0',
  'baidu_asr',
  'https://vop.baidu.com/pro_api',
  '',
  '1537',
  'token',
  0.10,
  '',
  '',
  '{"interaction_mode":"batch","cuid":"voiceila-h5"}'::jsonb,
  true,
  true,
  20
WHERE NOT EXISTS (
  SELECT 1 FROM public.ai_provider WHERE template_key = 'baidu_asr' AND is_system = true
);

INSERT INTO public.ai_provider (
  name, provider_type, version_tag, template_key, api_url, api_key, model_name,
  auth_type, temperature, ocr_prompt, struct_prompt, extra_config, is_enabled, is_system, sort_order
)
SELECT
  '讯飞语音听写（实时出字）',
  'asr',
  '1.0',
  'xfyun_iat_realtime',
  'wss://iat-api.xfyun.cn/v2/iat',
  '',
  'zh_cn',
  'api-key',
  0.10,
  '',
  '',
  '{"interaction_mode":"realtime","app_id":"","language":"zh_cn","accent":"mandarin"}'::jsonb,
  true,
  true,
  21
WHERE NOT EXISTS (
  SELECT 1 FROM public.ai_provider WHERE template_key = 'xfyun_iat_realtime' AND is_system = true
);

INSERT INTO public.ai_provider (
  name, provider_type, version_tag, template_key, api_url, model_name,
  auth_type, temperature, ocr_prompt, struct_prompt, extra_config, is_enabled, is_system, sort_order, api_key
)
SELECT
  '讯飞语音转写（录后识别）',
  'asr',
  '1.0',
  'xfyun_asr_batch',
  'https://raasr.xfyun.cn/v2/api',
  'zh_cn',
  'api-key',
  0.10,
  '',
  '',
  '{"interaction_mode":"batch","app_id":"","language":"zh_cn"}'::jsonb,
  true,
  true,
  22,
  ''
WHERE NOT EXISTS (
  SELECT 1 FROM public.ai_provider WHERE template_key = 'xfyun_asr_batch' AND is_system = true
);

UPDATE public.ai_global_config
SET asr_provider_id = (
  SELECT id FROM public.ai_provider WHERE template_key = 'baidu_asr' AND is_system = true LIMIT 1
)
WHERE asr_provider_id IS NULL
  AND EXISTS (SELECT 1 FROM public.ai_provider WHERE template_key = 'baidu_asr' AND is_system = true);
