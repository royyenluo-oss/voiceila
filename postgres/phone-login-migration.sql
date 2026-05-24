-- Run once on existing DBs: psql -d voiceila -f postgres/phone-login-migration.sql

CREATE TABLE IF NOT EXISTS public.phone_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_phone_accounts_phone ON public.phone_accounts (phone);
