-- Pending staff invites by phone (applied on first login)
-- psql -d voiceila -f postgres/merchant-staff-invites-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

CREATE TABLE IF NOT EXISTS public.merchant_staff_invites (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES public.merchants (id) ON DELETE CASCADE,
  phone text NOT NULL,
  role_name text NOT NULL,
  permissions text[] NOT NULL DEFAULT '{}',
  role_id uuid REFERENCES public.merchant_roles (id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (merchant_id, phone)
);

CREATE INDEX IF NOT EXISTS idx_merchant_staff_invites_phone ON public.merchant_staff_invites (phone);
