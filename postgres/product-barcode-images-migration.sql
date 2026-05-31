-- Product barcode, images, OCR recognition logs
-- psql -d voiceila -f postgres/product-barcode-images-migration.sql

\set ON_ERROR_STOP on
SET client_encoding = 'UTF8';

ALTER TABLE IF EXISTS public.inventory_items
  ADD COLUMN IF NOT EXISTS barcode text NOT NULL DEFAULT '';

ALTER TABLE IF EXISTS public.inventory_items
  ADD COLUMN IF NOT EXISTS barcodes text[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS idx_inventory_items_barcode
  ON public.inventory_items (store_id, barcode)
  WHERE barcode IS NOT NULL AND barcode <> '';

CREATE INDEX IF NOT EXISTS idx_inventory_items_product_code_store
  ON public.inventory_items (store_id, product_code);

CREATE TABLE IF NOT EXISTS public.product_images (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid NOT NULL REFERENCES public.stores (id) ON DELETE CASCADE,
  product_code text NOT NULL DEFAULT '',
  barcode text NOT NULL DEFAULT '',
  image_path text NOT NULL,
  image_index smallint NOT NULL DEFAULT 0,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_product_images_store_product
  ON public.product_images (store_id, product_code, image_index);

CREATE TABLE IF NOT EXISTS public.ocr_recognition_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id uuid REFERENCES public.stores (id) ON DELETE SET NULL,
  user_id uuid,
  product_code text NOT NULL DEFAULT '',
  inventory_item_id uuid REFERENCES public.inventory_items (id) ON DELETE SET NULL,
  barcode text NOT NULL DEFAULT '',
  ocr_text text NOT NULL DEFAULT '',
  structured_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  image_path text NOT NULL DEFAULT '',
  source text NOT NULL DEFAULT 'inbound' CHECK (source IN ('inbound', 'sales', 'inventory')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ocr_logs_store_created
  ON public.ocr_recognition_logs (store_id, created_at DESC);
