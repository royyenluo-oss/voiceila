-- Voiceila 平台套餐订阅（SaaS）
-- 运行：psql "$DATABASE_URL" -f postgres/billing-subscription-migration.sql

CREATE TABLE IF NOT EXISTS billing_plans (
  id text PRIMARY KEY,
  name text NOT NULL,
  price_month_fen int NOT NULL DEFAULT 0,
  price_year_fen int NOT NULL DEFAULT 0,
  quota_inbound_photo int,
  quota_sales_photo int,
  quota_ai int,
  soft_cap_photo int,
  is_active boolean NOT NULL DEFAULT true,
  sort_order int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO billing_plans (
  id, name, price_month_fen, price_year_fen,
  quota_inbound_photo, quota_sales_photo, quota_ai, soft_cap_photo, sort_order
) VALUES
  ('free', '免费版', 0, 0, 20, 50, 20, NULL, 0),
  ('wealth', '财富版', 1990, 18800, 150, 400, 50, NULL, 1),
  ('ai_pro', 'AI智盈版', 5900, 59900, NULL, NULL, 500, 1500, 2)
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  price_month_fen = EXCLUDED.price_month_fen,
  price_year_fen = EXCLUDED.price_year_fen,
  quota_inbound_photo = EXCLUDED.quota_inbound_photo,
  quota_sales_photo = EXCLUDED.quota_sales_photo,
  quota_ai = EXCLUDED.quota_ai,
  soft_cap_photo = EXCLUDED.soft_cap_photo,
  sort_order = EXCLUDED.sort_order,
  updated_at = now();

CREATE TABLE IF NOT EXISTS subscription_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_no text NOT NULL UNIQUE,
  merchant_id uuid NOT NULL REFERENCES merchants(id),
  plan_id text NOT NULL REFERENCES billing_plans(id),
  billing_cycle text NOT NULL CHECK (billing_cycle IN ('month', 'year')),
  amount_fen int NOT NULL,
  status text NOT NULL DEFAULT 'unpaid'
    CHECK (status IN ('draft', 'unpaid', 'failed', 'paid', 'refunded', 'partial_refunded')),
  pay_channel text CHECK (pay_channel IS NULL OR pay_channel IN ('wechat', 'alipay')),
  out_trade_no text,
  transaction_id text,
  service_label text,
  starts_at timestamptz,
  ends_at timestamptz,
  referred_staff_id uuid REFERENCES platform_admins(id),
  commission_fen int,
  commission_status text,
  paid_at timestamptz,
  refunded_fen int NOT NULL DEFAULT 0,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_subscription_orders_merchant ON subscription_orders (merchant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscription_orders_status ON subscription_orders (status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_subscription_orders_out_trade ON subscription_orders (out_trade_no);

CREATE TABLE IF NOT EXISTS merchant_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id uuid NOT NULL REFERENCES merchants(id),
  plan_id text NOT NULL REFERENCES billing_plans(id),
  billing_cycle text NOT NULL CHECK (billing_cycle IN ('month', 'year')),
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expired', 'cancelled', 'refunded')),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  source_order_id uuid REFERENCES subscription_orders(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_merchant_subscriptions_merchant
  ON merchant_subscriptions (merchant_id, status, ends_at DESC);

CREATE TABLE IF NOT EXISTS subscription_refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES subscription_orders(id),
  mode text NOT NULL CHECK (mode IN ('full', 'prorated')),
  amount_fen int NOT NULL,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'success', 'failed')),
  out_refund_no text,
  channel_refund_id text,
  error_message text,
  created_by_staff_id uuid REFERENCES platform_admins(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS merchant_usage_counters (
  merchant_id uuid NOT NULL REFERENCES merchants(id),
  period_ym char(7) NOT NULL,
  inbound_photo int NOT NULL DEFAULT 0,
  sales_photo int NOT NULL DEFAULT 0,
  ai_calls int NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (merchant_id, period_ym)
);
