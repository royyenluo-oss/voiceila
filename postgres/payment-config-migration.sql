-- 平台/门店微信支付配置 + 支付流水
-- psql -d voiceila -f postgres/payment-config-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

CREATE TABLE IF NOT EXISTS public.platform_payment_config (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  wechat_enabled boolean NOT NULL DEFAULT false,
  wechat_mch_id text NOT NULL DEFAULT '',
  wechat_app_id text NOT NULL DEFAULT '',
  wechat_apiv3_key text NOT NULL DEFAULT '',
  wechat_cert_serial_no text NOT NULL DEFAULT '',
  wechat_key_path text NOT NULL DEFAULT 'certs/wechat/platform/apiclient_key.pem',
  wechat_cert_path text NOT NULL DEFAULT 'certs/wechat/platform/apiclient_cert.pem',
  wechat_notify_url text NOT NULL DEFAULT '',
  alipay_enabled boolean NOT NULL DEFAULT false,
  alipay_app_id text NOT NULL DEFAULT '',
  alipay_private_key text NOT NULL DEFAULT '',
  alipay_public_key text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.platform_payment_config (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.store_payment_config (
  store_id uuid PRIMARY KEY REFERENCES public.stores (id) ON DELETE CASCADE,
  wechat_micropay_enabled boolean NOT NULL DEFAULT false,
  wechat_mch_id text NOT NULL DEFAULT '',
  wechat_app_id text NOT NULL DEFAULT '',
  wechat_apiv3_key text NOT NULL DEFAULT '',
  wechat_cert_serial_no text NOT NULL DEFAULT '',
  wechat_key_path text NOT NULL DEFAULT 'certs/wechat/store/apiclient_key.pem',
  wechat_cert_path text NOT NULL DEFAULT 'certs/wechat/store/apiclient_cert.pem',
  wechat_notify_url text NOT NULL DEFAULT '',
  alipay_enabled boolean NOT NULL DEFAULT false,
  alipay_app_id text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  channel text NOT NULL,
  out_trade_no varchar(32) NOT NULL UNIQUE,
  transaction_id text,
  amount_fen integer NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  trade_state text,
  auth_code_tail varchar(8),
  sales_order_id uuid REFERENCES public.sales_orders (id),
  sales_order_no text,
  description text,
  error_message text,
  raw_last_response jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_store_created
  ON public.payment_transactions (store_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_status
  ON public.payment_transactions (status)
  WHERE status IN ('pending', 'paying');
