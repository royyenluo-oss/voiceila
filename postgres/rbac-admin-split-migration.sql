-- RBAC + admin/merchant split + merchant-owned AI providers
-- psql -d voiceila -f postgres/rbac-admin-split-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

-- Super admin phones registry (also used as merchant when logging in via /login)
CREATE TABLE IF NOT EXISTS public.platform_admin_phones (
  phone text PRIMARY KEY,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.platform_admin_phones (phone) VALUES
  ('13817086508'),
  ('13248369692')
ON CONFLICT (phone) DO NOTHING;

-- Merchant-scoped roles
CREATE TABLE IF NOT EXISTS public.merchant_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants (id) ON DELETE CASCADE,
  name text NOT NULL,
  role_key text,
  permissions text[] NOT NULL DEFAULT '{}',
  is_system boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, name)
);

CREATE INDEX IF NOT EXISTS idx_merchant_roles_merchant ON public.merchant_roles (merchant_id);

CREATE TABLE IF NOT EXISTS public.merchant_user_roles (
  user_id uuid NOT NULL,
  merchant_id uuid NOT NULL REFERENCES public.merchants (id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.merchant_roles (id) ON DELETE CASCADE,
  assigned_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, merchant_id)
);

CREATE INDEX IF NOT EXISTS idx_merchant_user_roles_role ON public.merchant_user_roles (role_id);

-- AI provider owned by merchant (null = platform)
ALTER TABLE public.ai_provider
  ADD COLUMN IF NOT EXISTS merchant_id uuid REFERENCES public.merchants (id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_ai_provider_merchant ON public.ai_provider (merchant_id);

-- Seed owner + staff roles for existing merchants
DO $$
DECLARE
  m RECORD;
  owner_role_id uuid;
  staff_role_id uuid;
BEGIN
  FOR m IN SELECT id, owner_user_id FROM public.merchants LOOP
  IF NOT EXISTS (SELECT 1 FROM public.merchant_roles WHERE merchant_id = m.id AND role_key = 'owner') THEN
    INSERT INTO public.merchant_roles (merchant_id, name, role_key, permissions, is_system)
    VALUES (
      m.id, '商户老板', 'owner',
      ARRAY['dashboard','stores','sales','inbound','inventory','members','orders','analytics','migrate','settings','roles'],
      true
    ) RETURNING id INTO owner_role_id;
  ELSE
    SELECT id INTO owner_role_id FROM public.merchant_roles WHERE merchant_id = m.id AND role_key = 'owner' LIMIT 1;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.merchant_roles WHERE merchant_id = m.id AND role_key = 'staff') THEN
    INSERT INTO public.merchant_roles (merchant_id, name, role_key, permissions, is_system)
    VALUES (
      m.id, '店员', 'staff',
      ARRAY['sales','inbound','inventory','orders'],
      true
    ) RETURNING id INTO staff_role_id;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.merchant_user_roles WHERE user_id = m.owner_user_id AND merchant_id = m.id) THEN
    INSERT INTO public.merchant_user_roles (user_id, merchant_id, role_id)
    VALUES (m.owner_user_id, m.id, owner_role_id);
  END IF;
  END LOOP;
END $$;
