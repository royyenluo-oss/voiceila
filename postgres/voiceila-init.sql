-- -----------------------------------------------------------------------------
-- Voiceila inventory - PostgreSQL init (ASCII only for Windows psql + GBK console)
-- Database: voiceila (create empty DB first, UTF8 encoding recommended)
--
-- Example:
--   createdb -h localhost -p 5432 -U postgres -E UTF8 voiceila
--   psql -h localhost -p 5432 -U postgres -d voiceila -f postgres/voiceila-init.sql
--
-- If you still see encoding errors, run before psql:  chcp 65001
--   or:  set PGCLIENTENCODING=UTF8
-- -----------------------------------------------------------------------------

\set ON_ERROR_STOP on

SET client_encoding = 'UTF8';

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- Section 1: stores and wechat_users
CREATE TABLE IF NOT EXISTS public.stores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id uuid NOT NULL,
  name text NOT NULL,
  address text,
  contact text,
  created_at timestamptz NOT NULL DEFAULT now(),
  is_active boolean NOT NULL DEFAULT true
);

CREATE INDEX IF NOT EXISTS idx_stores_owner_user_id ON public.stores (owner_user_id);

CREATE TABLE IF NOT EXISTS public.wechat_users (
  user_id uuid PRIMARY KEY,
  nickname text,
  login_type text,
  last_login_at timestamptz,
  default_store_id uuid REFERENCES public.stores (id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS public.business_profiles (
  owner_user_id uuid PRIMARY KEY,
  shop_name text NOT NULL DEFAULT 'Voiceila',
  contact_phone text,
  address text,
  logo_url text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Section 2: product types and inventory
CREATE TABLE IF NOT EXISTS public.product_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  name text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_types_store_id ON public.product_types (store_id);

CREATE TABLE IF NOT EXISTS public.inventory_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  product_code text NOT NULL,
  style text NOT NULL,
  product_type_id uuid REFERENCES public.product_types (id) ON DELETE SET NULL,
  color text NOT NULL,
  size text NOT NULL,
  current_stock integer NOT NULL DEFAULT 0,
  safe_stock integer NOT NULL DEFAULT 0,
  cost_price numeric(12, 2) NOT NULL DEFAULT 0,
  sale_price numeric(12, 2) NOT NULL DEFAULT 0,
  member_sale_price numeric(12, 2),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  last_inbound_at timestamptz,
  last_sale_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_inventory_items_store_product ON public.inventory_items (store_id, product_code, color, size);
CREATE INDEX IF NOT EXISTS idx_inventory_store_product_code ON public.inventory_items (store_id, product_code);
CREATE INDEX IF NOT EXISTS idx_inventory_items_store_id ON public.inventory_items (store_id);

-- Section 3: inbound and dashboard placeholder tables
CREATE TABLE IF NOT EXISTS public.inbound_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  product_code text NOT NULL,
  style text NOT NULL,
  product_type_id uuid REFERENCES public.product_types (id) ON DELETE SET NULL,
  color text NOT NULL DEFAULT '',
  size text NOT NULL DEFAULT '',
  quantity integer NOT NULL CHECK (quantity > 0),
  cost_price numeric(12, 2) NOT NULL DEFAULT 0,
  sale_price numeric(12, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  member_sale_price numeric(12, 2),
  inventory_item_id uuid REFERENCES public.inventory_items (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_inbound_items_store_id ON public.inbound_items (store_id);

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

CREATE TABLE IF NOT EXISTS public.inbound_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid REFERENCES public.stores (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.stocktake_tasks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid REFERENCES public.stores (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.stocktake_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'completed',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Section 4: members and coupons
CREATE TABLE IF NOT EXISTS public.members (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  member_no text NOT NULL,
  name text,
  phone text,
  points_balance integer NOT NULL DEFAULT 0,
  balance numeric(12, 2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  level text DEFAULT 'normal',
  registration_source text NOT NULL DEFAULT 'manual' CHECK (registration_source IN ('manual', 'self', 'invite')),
  inviter_member_id uuid REFERENCES public.members (id) ON DELETE SET NULL,
  invite_code text,
  clerk_id uuid,
  activity_meta jsonb,
  invite_chain jsonb,
  is_active boolean NOT NULL DEFAULT true,
  birthday date,
  last_purchase_at timestamptz,
  gender text,
  UNIQUE (store_id, member_no)
);

CREATE INDEX IF NOT EXISTS idx_members_store_no ON public.members (store_id, member_no);
CREATE INDEX IF NOT EXISTS idx_members_store_id ON public.members (store_id);
CREATE INDEX IF NOT EXISTS idx_members_store_phone ON public.members (store_id, phone);

CREATE TABLE IF NOT EXISTS public.coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  code text NOT NULL,
  name text,
  discount_type text NOT NULL DEFAULT 'fixed' CHECK (discount_type IN ('percent', 'fixed')),
  discount_value numeric(12, 2) NOT NULL DEFAULT 0,
  max_uses integer,
  used_count integer NOT NULL DEFAULT 0,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, code)
);

-- Section 5: sales
CREATE TABLE IF NOT EXISTS public.sales_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  order_no text NOT NULL,
  customer_type text NOT NULL DEFAULT 'walk_in' CHECK (customer_type IN ('walk_in', 'member')),
  member_id uuid REFERENCES public.members (id) ON DELETE SET NULL,
  sales_mode text NOT NULL DEFAULT 'retail' CHECK (sales_mode IN ('retail', 'wholesale')),
  sales_staff text,
  subtotal numeric(12, 2) NOT NULL DEFAULT 0,
  points_used integer NOT NULL DEFAULT 0,
  points_deduct_amount numeric(12, 2) NOT NULL DEFAULT 0,
  coupon_id uuid REFERENCES public.coupons (id) ON DELETE SET NULL,
  coupon_discount numeric(12, 2) NOT NULL DEFAULT 0,
  total_amount numeric(12, 2) NOT NULL DEFAULT 0,
  paid_cash numeric(12, 2) NOT NULL DEFAULT 0,
  paid_alipay numeric(12, 2) NOT NULL DEFAULT 0,
  paid_wechat numeric(12, 2) NOT NULL DEFAULT 0,
  paid_card numeric(12, 2) NOT NULL DEFAULT 0,
  order_kind text NOT NULL DEFAULT 'sale' CHECK (order_kind IN ('sale', 'refund')),
  ref_order_id uuid REFERENCES public.sales_orders (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'completed',
  created_at timestamptz NOT NULL DEFAULT now(),
  lifecycle_status text NOT NULL DEFAULT 'active' CHECK (lifecycle_status IN ('active', 'voided', 'fully_refunded', 'partially_refunded')),
  balance_deduct_amount numeric(12, 2) NOT NULL DEFAULT 0,
  rounding_delta numeric(12, 2) NOT NULL DEFAULT 0,
  receivable_raw numeric(12, 2),
  UNIQUE (store_id, order_no)
);

CREATE INDEX IF NOT EXISTS idx_sales_orders_store_created ON public.sales_orders (store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sales_orders_ref ON public.sales_orders (ref_order_id);
CREATE INDEX IF NOT EXISTS idx_sales_orders_store_id ON public.sales_orders (store_id);

CREATE TABLE IF NOT EXISTS public.sales_order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  order_id uuid NOT NULL REFERENCES public.sales_orders (id) ON DELETE CASCADE,
  inventory_item_id uuid REFERENCES public.inventory_items (id) ON DELETE SET NULL,
  product_code text,
  style text,
  color text,
  size text,
  quantity integer NOT NULL,
  unit_price numeric(12, 2) NOT NULL,
  discount_percent numeric(6, 2) NOT NULL DEFAULT 0,
  line_total numeric(12, 2) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_order_items_order ON public.sales_order_items (order_id);
CREATE INDEX IF NOT EXISTS idx_sales_order_items_store ON public.sales_order_items (store_id);

-- Section 6: settings, adjustments, member extras
CREATE TABLE IF NOT EXISTS public.store_settings (
  store_id uuid PRIMARY KEY REFERENCES public.stores (id) ON DELETE CASCADE,
  pay_cash_enabled boolean NOT NULL DEFAULT true,
  pay_wechat_enabled boolean NOT NULL DEFAULT true,
  pay_alipay_enabled boolean NOT NULL DEFAULT true,
  pay_card_enabled boolean NOT NULL DEFAULT true,
  points_per_yuan numeric(12, 4) NOT NULL DEFAULT 1,
  coupon_stack_allowed boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.stock_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  inventory_item_id uuid NOT NULL REFERENCES public.inventory_items (id) ON DELETE CASCADE,
  delta_qty integer NOT NULL,
  reason text,
  adj_type text NOT NULL DEFAULT 'manual' CHECK (adj_type IN ('manual', 'stocktake', 'sale_void', 'system')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_stock_adj_store ON public.stock_adjustments (store_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.member_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.members (id) ON DELETE CASCADE,
  txn_type text NOT NULL CHECK (
    txn_type IN (
      'points_add',
      'points_sub',
      'balance_add',
      'balance_sub',
      'stored_value',
      'coupon_issue',
      'adjust',
      'consume',
      'refund'
    )
  ),
  points_delta integer NOT NULL DEFAULT 0,
  amount_delta numeric(12, 2) NOT NULL DEFAULT 0,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  related_order_id uuid REFERENCES public.sales_orders (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_member_txn_member ON public.member_transactions (member_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.store_invite_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  code text NOT NULL,
  inviter_member_id uuid REFERENCES public.members (id) ON DELETE SET NULL,
  max_uses integer DEFAULT 9999,
  used_count integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, code)
);

CREATE TABLE IF NOT EXISTS public.member_coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.members (id) ON DELETE CASCADE,
  coupon_id uuid REFERENCES public.coupons (id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'used', 'expired')),
  issued_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_member_coupons_member ON public.member_coupons (member_id);

CREATE TABLE IF NOT EXISTS public.member_activity_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  member_id uuid NOT NULL REFERENCES public.members (id) ON DELETE CASCADE,
  event_type text NOT NULL,
  payload jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_member_activity_member ON public.member_activity_logs (member_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.product_color_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, name)
);

CREATE TABLE IF NOT EXISTS public.product_size_options (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  name text NOT NULL,
  sort_order integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, name)
);

CREATE TABLE IF NOT EXISTS public.sales_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  draft_name text NOT NULL DEFAULT 'draft',
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sales_drafts_store ON public.sales_drafts (store_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS public.stock_take_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  title text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'cancelled')),
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_stock_take_orders_store ON public.stock_take_orders (store_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.stock_take_lines (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  take_order_id uuid NOT NULL REFERENCES public.stock_take_orders (id) ON DELETE CASCADE,
  inventory_item_id uuid NOT NULL REFERENCES public.inventory_items (id) ON DELETE CASCADE,
  system_qty integer NOT NULL,
  counted_qty integer,
  product_code text,
  style text,
  color text,
  size text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (take_order_id, inventory_item_id)
);

CREATE INDEX IF NOT EXISTS idx_stock_take_lines_take ON public.stock_take_lines (take_order_id);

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

-- Phone login accounts (mobile + SMS / magic dev login)
CREATE TABLE IF NOT EXISTS public.phone_accounts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  phone text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_login_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_phone_accounts_phone ON public.phone_accounts (phone);

-- Section 7: seed (DEMO_OWNER_USER_ID in lib/owner-session.ts)
INSERT INTO public.stores (id, owner_user_id, name, address, contact, is_active)
SELECT '11111111-1111-1111-1111-111111111111', '00000000-0000-4000-8000-000000000001', 'Main Store', '', '', true
WHERE NOT EXISTS (SELECT 1 FROM public.stores s WHERE s.id = '11111111-1111-1111-1111-111111111111');

INSERT INTO public.business_profiles (owner_user_id, shop_name, contact_phone, address, updated_at)
SELECT '00000000-0000-4000-8000-000000000001', 'Voiceila', NULL, NULL, now()
WHERE NOT EXISTS (
  SELECT 1 FROM public.business_profiles b WHERE b.owner_user_id = '00000000-0000-4000-8000-000000000001'
);

INSERT INTO public.store_settings (store_id, updated_at)
SELECT '11111111-1111-1111-1111-111111111111', now()
WHERE NOT EXISTS (SELECT 1 FROM public.store_settings ss WHERE ss.store_id = '11111111-1111-1111-1111-111111111111');

INSERT INTO public.product_types (id, store_id, name, created_at)
SELECT '22222222-2222-2222-2222-222222222222', '11111111-1111-1111-1111-111111111111', 'Default', now()
WHERE NOT EXISTS (SELECT 1 FROM public.product_types t WHERE t.id = '22222222-2222-2222-2222-222222222222');

-- Section 8: opening batch rows for SKUs with stock
INSERT INTO public.inventory_batches (store_id, inventory_item_id, qty_initial, qty_remaining, unit_cost, received_at, note)
SELECT
  i.store_id,
  i.id,
  i.current_stock,
  i.current_stock,
  coalesce(i.cost_price, 0),
  coalesce(i.last_inbound_at, i.updated_at, now()),
  'opening'
FROM public.inventory_items i
WHERE i.current_stock > 0
  AND NOT EXISTS (
    SELECT 1 FROM public.inventory_batches b WHERE b.inventory_item_id = i.id
  );

-- END OF SCRIPT
