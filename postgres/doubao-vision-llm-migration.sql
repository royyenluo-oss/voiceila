-- 豆包 Vision LLM（Doubao-1.5-vision-pro 等，火山方舟）
-- psql -d voiceila -f postgres/doubao-vision-llm-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

DO $$
DECLARE
  ocr_prompt text := '精准识别进销存单据图片内所有文字、数字、规格、价格、数量相关内容，完整保留原始排版与数据，不遗漏任何单据信息';
  struct_prompt text := '根据识别出的单据文本，标准化提取进销存核心字段，包含商品名称、规格型号、计量单位、采购数量、单品单价、合计总价、往来商户信息，字段规整输出结构化格式';
  doubao_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ai_provider WHERE template_key = 'doubao_vision_llm' AND is_system = true) THEN
    INSERT INTO public.ai_provider (
      name, provider_type, version_tag, template_key, api_url, api_key, model_name,
      auth_type, temperature, ocr_prompt, struct_prompt, extra_config, is_enabled, is_system, sort_order
    ) VALUES (
      '豆包-Doubao-1.5-Vision-Pro', 'llm', 'doubao-1-5-vision-pro-32k-250115', 'doubao_vision_llm',
      'https://ark.cn-beijing.volces.com/api/v3/chat/completions', '', 'doubao-1-5-vision-pro-32k-250115', 'bearer', 0.10,
      ocr_prompt, struct_prompt, '{}'::jsonb, true, true, 18
    ) RETURNING id INTO doubao_id;
  ELSE
    SELECT id INTO doubao_id FROM public.ai_provider WHERE template_key = 'doubao_vision_llm' AND is_system = true LIMIT 1;
  END IF;

  UPDATE public.ai_global_config
  SET
    merchant_allowed_llm_ids = (
      SELECT ARRAY(
        SELECT DISTINCT unnest(merchant_allowed_llm_ids || ARRAY[doubao_id]::uuid[])
      )
    ),
    updated_at = now()
  WHERE id = 1
    AND doubao_id IS NOT NULL
    AND NOT (doubao_id = ANY (merchant_allowed_llm_ids));
END $$;
