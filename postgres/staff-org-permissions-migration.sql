-- 员工岗位、上下级、菜单权限
-- psql -h 127.0.0.1 -U postgres -d voiceila -f postgres/staff-org-permissions-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

ALTER TABLE IF EXISTS public.platform_admins
  ADD COLUMN IF NOT EXISTS job_title text,
  ADD COLUMN IF NOT EXISTS superior_id uuid REFERENCES public.platform_admins(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS menu_permissions jsonb NOT NULL DEFAULT '["crm"]'::jsonb;

CREATE INDEX IF NOT EXISTS idx_platform_admins_superior
  ON public.platform_admins (superior_id);

CREATE TABLE IF NOT EXISTS public.staff_subordinate_relations (
  manager_id uuid NOT NULL REFERENCES public.platform_admins(id) ON DELETE CASCADE,
  subordinate_id uuid NOT NULL REFERENCES public.platform_admins(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (manager_id, subordinate_id),
  CONSTRAINT staff_subordinate_no_self CHECK (manager_id <> subordinate_id)
);

CREATE INDEX IF NOT EXISTS idx_staff_subordinate_manager
  ON public.staff_subordinate_relations (manager_id);

CREATE INDEX IF NOT EXISTS idx_staff_subordinate_sub
  ON public.staff_subordinate_relations (subordinate_id);

UPDATE public.platform_admins
SET menu_permissions = '["crm","merchants","ai","employees","legal","sms","map","payment","logs","api-usage"]'::jsonb
WHERE role = 'super' AND (menu_permissions IS NULL OR menu_permissions = '["crm"]'::jsonb);
