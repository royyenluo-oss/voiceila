-- Merchant system + AI provider configuration
-- psql -d voiceila -f postgres/merchant-ai-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

-- Merchants (one per owner user)
CREATE TABLE IF NOT EXISTS public.merchants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL UNIQUE,
  shop_name text NOT NULL DEFAULT '',
  contact_name text NOT NULL DEFAULT '',
  contact_phone text NOT NULL DEFAULT '',
  address text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'disabled')),
  login_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_merchants_status ON public.merchants (status);
CREATE INDEX IF NOT EXISTS idx_merchants_created ON public.merchants (created_at DESC);

-- Platform admin accounts (phone -> user id mapping optional; primary admin via env)
CREATE TABLE IF NOT EXISTS public.platform_admins (
  user_id uuid PRIMARY KEY,
  username text NOT NULL DEFAULT 'admin',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- AI providers (platform-managed templates + configs)
CREATE TABLE IF NOT EXISTS public.ai_provider (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  provider_type text NOT NULL CHECK (provider_type IN ('ocr', 'llm')),
  version_tag text NOT NULL DEFAULT '',
  template_key text NOT NULL DEFAULT 'custom',
  api_url text NOT NULL DEFAULT '',
  api_key text NOT NULL DEFAULT '',
  model_name text NOT NULL DEFAULT '',
  auth_type text NOT NULL DEFAULT 'bearer' CHECK (auth_type IN ('bearer', 'api-key', 'token', 'none')),
  temperature numeric(4, 2) NOT NULL DEFAULT 0.10,
  ocr_prompt text NOT NULL DEFAULT '',
  struct_prompt text NOT NULL DEFAULT '',
  extra_config jsonb NOT NULL DEFAULT '{}'::jsonb,
  is_enabled boolean NOT NULL DEFAULT true,
  is_system boolean NOT NULL DEFAULT false,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_provider_type_enabled ON public.ai_provider (provider_type, is_enabled);

-- Global AI settings (singleton)
CREATE TABLE IF NOT EXISTS public.ai_global_config (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  ocr_provider_id uuid REFERENCES public.ai_provider (id) ON DELETE SET NULL,
  llm_provider_id uuid REFERENCES public.ai_provider (id) ON DELETE SET NULL,
  config_mode text NOT NULL DEFAULT 'platform' CHECK (config_mode IN ('platform', 'merchant')),
  merchant_allowed_ocr_ids uuid[] NOT NULL DEFAULT '{}',
  merchant_allowed_llm_ids uuid[] NOT NULL DEFAULT '{}',
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Per-merchant engine selection (when config_mode = merchant)
CREATE TABLE IF NOT EXISTS public.merchant_ai_config (
  merchant_id uuid PRIMARY KEY REFERENCES public.merchants (id) ON DELETE CASCADE,
  ocr_provider_id uuid REFERENCES public.ai_provider (id) ON DELETE SET NULL,
  llm_provider_id uuid REFERENCES public.ai_provider (id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.ai_global_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Default prompts
DO $$
DECLARE
  ocr_prompt text := '精准识别进销存单据图片内所有文字、数字、规格、价格、数量相关内容，完整保留原始排版与数据，不遗漏任何单据信息';
  struct_prompt text := '根据识别出的单据文本，标准化提取进销存核心字段，包含商品名称、规格型号、计量单位、采购数量、单品单价、合计总价、往来商户信息，字段规整输出结构化格式';
  paddle_id uuid;
  qwen_id uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.ai_provider WHERE template_key = 'paddle_offline' AND is_system = true) THEN
    INSERT INTO public.ai_provider (
      name, provider_type, version_tag, template_key, api_url, api_key, model_name,
      auth_type, temperature, ocr_prompt, struct_prompt, extra_config, is_enabled, is_system, sort_order
    ) VALUES (
      'PaddleOCR 离线版', 'ocr', 'v2.7-offline', 'paddle_offline',
      'http://127.0.0.1:8000/api/ocr', '', '', 'none', 0.10,
      ocr_prompt, struct_prompt, '{}'::jsonb, true, true, 1
    ) RETURNING id INTO paddle_id;
  ELSE
    SELECT id INTO paddle_id FROM public.ai_provider WHERE template_key = 'paddle_offline' AND is_system = true LIMIT 1;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.ai_provider WHERE template_key = 'qwen_llm' AND is_system = true) THEN
    INSERT INTO public.ai_provider (
      name, provider_type, version_tag, template_key, api_url, api_key, model_name,
      auth_type, temperature, ocr_prompt, struct_prompt, extra_config, is_enabled, is_system, sort_order
    ) VALUES (
      '通义千问 Qwen 在线版', 'llm', 'qwen-turbo', 'qwen_llm',
      'https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions', '', 'qwen-turbo', 'bearer', 0.10,
      ocr_prompt, struct_prompt, '{}'::jsonb, true, true, 2
    ) RETURNING id INTO qwen_id;
  ELSE
    SELECT id INTO qwen_id FROM public.ai_provider WHERE template_key = 'qwen_llm' AND is_system = true LIMIT 1;
  END IF;

  UPDATE public.ai_global_config
  SET ocr_provider_id = COALESCE(ocr_provider_id, paddle_id),
      llm_provider_id = COALESCE(llm_provider_id, qwen_id),
      merchant_allowed_ocr_ids = CASE WHEN merchant_allowed_ocr_ids = '{}' THEN ARRAY[paddle_id] ELSE merchant_allowed_ocr_ids END,
      merchant_allowed_llm_ids = CASE WHEN merchant_allowed_llm_ids = '{}' THEN ARRAY[qwen_id] ELSE merchant_allowed_llm_ids END,
      updated_at = now()
  WHERE id = 1;
END $$;

-- Backfill merchants from existing owners
INSERT INTO public.merchants (owner_user_id, shop_name, contact_name, contact_phone, address)
SELECT DISTINCT s.owner_user_id,
  COALESCE(bp.shop_name, s.name, '未命名店铺'),
  COALESCE(s.contact, ''),
  COALESCE(bp.contact_phone, ''),
  COALESCE(bp.address, s.address, '')
FROM public.stores s
LEFT JOIN public.business_profiles bp ON bp.owner_user_id = s.owner_user_id
WHERE NOT EXISTS (
  SELECT 1 FROM public.merchants m WHERE m.owner_user_id = s.owner_user_id
)
ON CONFLICT (owner_user_id) DO NOTHING;

-- Platform admin (demo owner)
INSERT INTO public.platform_admins (user_id, username)
VALUES ('00000000-0000-4000-8000-000000000001'::uuid, 'admin')
ON CONFLICT (user_id) DO NOTHING;
