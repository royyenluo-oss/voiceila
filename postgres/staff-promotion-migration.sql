-- 智弘选员工推广：员工档案、邀请码、商户归属员工
-- psql -h 127.0.0.1 -U postgres -d voiceila -f postgres/staff-promotion-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

ALTER TABLE IF EXISTS public.platform_admins
  ADD COLUMN IF NOT EXISTS employee_no text,
  ADD COLUMN IF NOT EXISTS last_login_at timestamptz,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS birthday date,
  ADD COLUMN IF NOT EXISTS home_address text,
  ADD COLUMN IF NOT EXISTS id_number text,
  ADD COLUMN IF NOT EXISTS email text,
  ADD COLUMN IF NOT EXISTS photo_url text,
  ADD COLUMN IF NOT EXISTS invite_code text;

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_admins_invite_code
  ON public.platform_admins (invite_code)
  WHERE invite_code IS NOT NULL AND invite_code <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_platform_admins_employee_no
  ON public.platform_admins (employee_no)
  WHERE employee_no IS NOT NULL AND employee_no <> '';

ALTER TABLE IF EXISTS public.merchants
  ADD COLUMN IF NOT EXISTS referred_staff_id uuid REFERENCES public.platform_admins(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_merchants_referred_staff
  ON public.merchants (referred_staff_id);

CREATE TABLE IF NOT EXISTS public.staff_referral_leads (
  phone text PRIMARY KEY,
  staff_id uuid NOT NULL REFERENCES public.platform_admins(id) ON DELETE CASCADE,
  invite_code text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_referral_leads_staff
  ON public.staff_referral_leads (staff_id);

-- 为已有员工生成员工号与邀请码
DO $$
DECLARE
  r RECORD;
  seq int := 0;
  code text;
BEGIN
  FOR r IN SELECT id FROM public.platform_admins ORDER BY created_at ASC LOOP
    seq := seq + 1;
    IF NOT EXISTS (SELECT 1 FROM public.platform_admins WHERE id = r.id AND employee_no IS NOT NULL AND employee_no <> '') THEN
      UPDATE public.platform_admins
      SET employee_no = 'ZH' || lpad(seq::text, 5, '0')
      WHERE id = r.id;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM public.platform_admins WHERE id = r.id AND invite_code IS NOT NULL AND invite_code <> '') THEN
      LOOP
        code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
        EXIT WHEN NOT EXISTS (SELECT 1 FROM public.platform_admins WHERE invite_code = code);
      END LOOP;
      UPDATE public.platform_admins SET invite_code = code WHERE id = r.id;
    END IF;
  END LOOP;
END $$;
