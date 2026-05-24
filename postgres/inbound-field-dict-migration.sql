-- 商品入库字段字典配置（按门店）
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
