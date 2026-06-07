-- DeepSeek OCR 系统模板（可选引擎）
-- psql -d voiceila -f postgres/deepseek-ocr-provider-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

DO $$
DECLARE
  ocr_prompt text := '请将这张图片中的文字内容完整地提取出来，保留原始排版与数字。';
  struct_prompt text := '根据识别出的单据文本，标准化提取进销存核心字段，包含商品名称、规格型号、计量单位、采购数量、单品单价、合计总价、往来商户信息，字段规整输出结构化格式';
  deepseek_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ai_provider WHERE template_key = 'deepseek_ocr' AND is_system = true) THEN
    INSERT INTO public.ai_provider (
      name, provider_type, version_tag, template_key, api_url, api_key, model_name,
      auth_type, temperature, ocr_prompt, struct_prompt, extra_config, is_enabled, is_system, sort_order
    ) VALUES (
      'DeepSeek OCR', 'ocr', 'deepseek-ocr', 'deepseek_ocr',
      'https://api.siliconflow.cn/v1', '', 'deepseek-ai/DeepSeek-OCR', 'bearer', 0.10,
      ocr_prompt, struct_prompt, '{}'::jsonb, true, true, 15
    ) RETURNING id INTO deepseek_id;
  ELSE
    SELECT id INTO deepseek_id FROM public.ai_provider WHERE template_key = 'deepseek_ocr' AND is_system = true LIMIT 1;
  END IF;

  UPDATE public.ai_global_config
  SET merchant_allowed_ocr_ids = (
    SELECT ARRAY(
      SELECT DISTINCT unnest(merchant_allowed_ocr_ids || ARRAY[deepseek_id]::uuid[])
    )
  ),
  updated_at = now()
  WHERE id = 1
    AND deepseek_id IS NOT NULL
    AND NOT (deepseek_id = ANY (merchant_allowed_ocr_ids));
END $$;
