-- 移除 DeepSeek OCR（官方 API 不支持视觉 OCR），改为 DeepSeek LLM 系统模板
-- psql -d voiceila -f postgres/deepseek-llm-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

DO $$
DECLARE
  ocr_prompt text := '精准识别进销存单据图片内所有文字、数字、规格、价格、数量相关内容，完整保留原始排版与数据，不遗漏任何单据信息';
  struct_prompt text := '根据识别出的单据文本，标准化提取进销存核心字段，包含商品名称、规格型号、计量单位、采购数量、单品单价、合计总价、往来商户信息，字段规整输出结构化格式';
  deepseek_ocr_id uuid;
  deepseek_llm_id uuid;
  fallback_ocr_id uuid;
  migrated_key text := '';
BEGIN
  SELECT id, api_key INTO deepseek_ocr_id, migrated_key
  FROM public.ai_provider
  WHERE template_key = 'deepseek_ocr' AND is_system = true
  LIMIT 1;

  IF NOT EXISTS (SELECT 1 FROM public.ai_provider WHERE template_key = 'deepseek_llm' AND is_system = true) THEN
    INSERT INTO public.ai_provider (
      name, provider_type, version_tag, template_key, api_url, api_key, model_name,
      auth_type, temperature, ocr_prompt, struct_prompt, extra_config, is_enabled, is_system, sort_order
    ) VALUES (
      'DeepSeek LLM', 'llm', 'deepseek-chat', 'deepseek_llm',
      'https://api.deepseek.com/chat/completions', COALESCE(migrated_key, ''), 'deepseek-chat', 'bearer', 0.10,
      ocr_prompt, struct_prompt, '{}'::jsonb, true, true, 16
    ) RETURNING id INTO deepseek_llm_id;
  ELSE
    SELECT id INTO deepseek_llm_id
    FROM public.ai_provider
    WHERE template_key = 'deepseek_llm' AND is_system = true
    LIMIT 1;

    IF migrated_key <> '' THEN
      UPDATE public.ai_provider
      SET api_key = migrated_key, updated_at = now()
      WHERE id = deepseek_llm_id AND api_key = '';
    END IF;
  END IF;

  SELECT id INTO fallback_ocr_id
  FROM public.ai_provider
  WHERE template_key = 'paddle_offline' AND is_system = true
  LIMIT 1;

  IF deepseek_ocr_id IS NOT NULL THEN
    UPDATE public.ai_global_config
    SET
      ocr_provider_id = CASE
        WHEN ocr_provider_id = deepseek_ocr_id THEN COALESCE(fallback_ocr_id, ocr_provider_id)
        ELSE ocr_provider_id
      END,
      merchant_allowed_ocr_ids = array_remove(merchant_allowed_ocr_ids, deepseek_ocr_id),
      merchant_allowed_llm_ids = (
        SELECT ARRAY(
          SELECT DISTINCT unnest(
            merchant_allowed_llm_ids || CASE WHEN deepseek_llm_id IS NULL THEN ARRAY[]::uuid[] ELSE ARRAY[deepseek_llm_id] END
          )
        )
      ),
      updated_at = now()
    WHERE id = 1;

    UPDATE public.merchant_ai_config
    SET ocr_provider_id = fallback_ocr_id, updated_at = now()
    WHERE ocr_provider_id = deepseek_ocr_id;

    DELETE FROM public.ai_provider WHERE id = deepseek_ocr_id;
  ELSIF deepseek_llm_id IS NOT NULL THEN
    UPDATE public.ai_global_config
    SET
      merchant_allowed_llm_ids = (
        SELECT ARRAY(
          SELECT DISTINCT unnest(merchant_allowed_llm_ids || ARRAY[deepseek_llm_id]::uuid[])
        )
      ),
      updated_at = now()
    WHERE id = 1
      AND NOT (deepseek_llm_id = ANY (merchant_allowed_llm_ids));
  END IF;
END $$;
