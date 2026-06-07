-- 门店数据统计 AI 经营建议缓存（每日上海时区 8 点刷新，首次进入页面也会生成）
CREATE TABLE IF NOT EXISTS public.store_analytics_advice (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  range_days smallint NOT NULL DEFAULT 30,
  period_date date NOT NULL,
  advice_text text NOT NULL,
  generated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (store_id, range_days, period_date)
);

CREATE INDEX IF NOT EXISTS idx_store_analytics_advice_store_period
  ON public.store_analytics_advice (store_id, period_date DESC);
