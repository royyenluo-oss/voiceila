-- Platform admins (super + regular), audit logs, API usage logs
\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.tables
    WHERE table_schema = 'public' AND table_name = 'platform_admins'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'platform_admins' AND column_name = 'phone'
  ) THEN
    ALTER TABLE public.platform_admins RENAME TO platform_admins_legacy;
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.platform_admins (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL UNIQUE,
  display_name text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'regular' CHECK (role IN ('super', 'regular')),
  is_active boolean NOT NULL DEFAULT true,
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by_phone text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_platform_admins_role ON public.platform_admins (role);

INSERT INTO public.platform_admins (phone, display_name, role, is_active, activated_at)
VALUES
  ('13817086508', '超级管理员', 'super', true, now()),
  ('13248369692', '超级管理员', 'super', true, now())
ON CONFLICT (phone) DO UPDATE SET
  role = 'super',
  is_active = true,
  activated_at = COALESCE(public.platform_admins.activated_at, now());

CREATE TABLE IF NOT EXISTS public.platform_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  category text NOT NULL,
  action text NOT NULL,
  level text NOT NULL DEFAULT 'info' CHECK (level IN ('info', 'warn', 'error')),
  message text NOT NULL DEFAULT '',
  actor_phone text,
  target_type text,
  target_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_created ON public.platform_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_audit_logs_category ON public.platform_audit_logs (category, created_at DESC);

CREATE TABLE IF NOT EXISTS public.platform_api_usage_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  service_type text NOT NULL,
  provider_name text,
  provider_id uuid,
  merchant_id uuid,
  store_id uuid,
  actor_phone text,
  request_summary text,
  status text NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'error')),
  error_message text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_platform_api_usage_created ON public.platform_api_usage_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_platform_api_usage_service ON public.platform_api_usage_logs (service_type, created_at DESC);

CREATE TABLE IF NOT EXISTS public.platform_admin_sessions (
  token_hash text PRIMARY KEY,
  admin_phone text NOT NULL,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_platform_admin_sessions_phone ON public.platform_admin_sessions (admin_phone);

CREATE TABLE IF NOT EXISTS public.merchant_sessions (
  token_hash text PRIMARY KEY,
  user_id uuid NOT NULL,
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_merchant_sessions_user ON public.merchant_sessions (user_id);
