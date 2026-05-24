-- -----------------------------------------------------------------------------
-- 腾讯云 / 已有 voiceila 库增量升级（可重复执行）
-- 用法: psql -h 127.0.0.1 -U postgres -d voiceila -f postgres/tencent-cloud-upgrade.sql
-- -----------------------------------------------------------------------------

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1) 手机号登录
CREATE TABLE IF NOT EXISTS public.phone_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_phone_accounts_phone ON public.phone_accounts (phone);

-- 2) 入库字段字典（设置页「字典配置」）
CREATE TABLE IF NOT EXISTS public.inbound_field_dict (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  sort_order int NOT NULL DEFAULT 0,
  field_key text NOT NULL,
  field_label text NOT NULL,
  control_type text NOT NULL DEFAULT 'combobox',
  default_value text NOT NULL DEFAULT '',
  option_pool text NOT NULL DEFAULT '',
  data_type text NOT NULL DEFAULT 'text' CHECK (data_type IN ('text', 'number')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, field_key)
);
CREATE INDEX IF NOT EXISTS idx_inbound_field_dict_store ON public.inbound_field_dict (store_id, sort_order);

-- 3) 搬家 / OCR 导入日志
CREATE TABLE IF NOT EXISTS public.import_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  source text NOT NULL CHECK (source IN ('ocr', 'excel')),
  data_type text NOT NULL CHECK (data_type IN ('inventory', 'order', 'member')),
  conflict_mode text NOT NULL DEFAULT 'skip' CHECK (conflict_mode IN ('skip', 'overwrite', 'new')),
  success_count integer NOT NULL DEFAULT 0,
  fail_count integer NOT NULL DEFAULT 0,
  summary text,
  detail jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_import_logs_store_created ON public.import_logs (store_id, created_at DESC);

-- 4) 会员扩展 + 标签
ALTER TABLE IF EXISTS public.members ADD COLUMN IF NOT EXISTS birthday date;
ALTER TABLE IF EXISTS public.members ADD COLUMN IF NOT EXISTS last_purchase_at timestamptz;

CREATE TABLE IF NOT EXISTS public.member_tags (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  name text NOT NULL,
  color text NOT NULL DEFAULT '#6366f1',
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, name)
);
CREATE INDEX IF NOT EXISTS idx_member_tags_store ON public.member_tags (store_id);

CREATE TABLE IF NOT EXISTS public.member_tag_assignments (
  member_id uuid NOT NULL REFERENCES public.members (id) ON DELETE CASCADE,
  tag_id uuid NOT NULL REFERENCES public.member_tags (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, tag_id)
);
CREATE INDEX IF NOT EXISTS idx_member_tag_assign_tag ON public.member_tag_assignments (tag_id);

-- 5) 库存 FIFO 批次
ALTER TABLE IF EXISTS public.inventory_items ADD COLUMN IF NOT EXISTS last_sale_at timestamptz;

CREATE TABLE IF NOT EXISTS public.inventory_batches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  inventory_item_id uuid NOT NULL REFERENCES public.inventory_items (id) ON DELETE CASCADE,
  qty_initial integer NOT NULL CHECK (qty_initial >= 0),
  qty_remaining integer NOT NULL CHECK (qty_remaining >= 0),
  unit_cost numeric(12, 2) NOT NULL DEFAULT 0,
  received_at timestamptz NOT NULL DEFAULT now(),
  note text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_inv_batches_item_received ON public.inventory_batches (inventory_item_id, received_at ASC);
CREATE INDEX IF NOT EXISTS idx_inv_batches_store ON public.inventory_batches (store_id);

-- 为有库存但尚无批次的 SKU 生成期初批次（可重复执行，不会重复插入）
INSERT INTO public.inventory_batches (store_id, inventory_item_id, qty_initial, qty_remaining, unit_cost, received_at, note)
SELECT i.store_id, i.id, i.current_stock, i.current_stock, COALESCE(i.cost_price, 0),
       COALESCE(i.last_inbound_at, i.updated_at, now()), '期初回填'
FROM public.inventory_items i
WHERE i.current_stock > 0
  AND NOT EXISTS (
    SELECT 1 FROM public.inventory_batches b WHERE b.inventory_item_id = i.id
  );

-- 6) 微信扫码登录（wechat_users 老库一般已有；缺列时补上）
CREATE TABLE IF NOT EXISTS public.wechat_users (
  user_id uuid PRIMARY KEY,
  nickname text,
  login_type text,
  last_login_at timestamptz,
  default_store_id uuid REFERENCES public.stores (id) ON DELETE SET NULL
);

ALTER TABLE IF EXISTS public.wechat_users ADD COLUMN IF NOT EXISTS login_type text;
ALTER TABLE IF EXISTS public.wechat_users ADD COLUMN IF NOT EXISTS last_login_at timestamptz;
ALTER TABLE IF EXISTS public.wechat_users ADD COLUMN IF NOT EXISTS default_store_id uuid;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'wechat_users_default_store_id_fkey'
  ) THEN
    ALTER TABLE public.wechat_users
      ADD CONSTRAINT wechat_users_default_store_id_fkey
      FOREIGN KEY (default_store_id) REFERENCES public.stores (id) ON DELETE SET NULL;
  END IF;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;
