-- 为各门店补全 11 项入库字典默认字段（已有 field_key 不覆盖）
INSERT INTO public.inbound_field_dict (store_id, sort_order, field_key, field_label, control_type, default_value, option_pool, data_type)
SELECT s.id, d.sort_order, d.field_key, d.field_label, d.control_type, d.default_value, d.option_pool, d.data_type
FROM public.stores s
CROSS JOIN (
  VALUES
    (1, 'image', '图片', 'image', '', '', 'image'),
    (2, 'barcode', '条码', 'input', '', '', 'text'),
    (3, 'sku', '商品编号SKU', 'input', '', '', 'text'),
    (4, 'name', '商品名称', 'combobox', '', '', 'text'),
    (5, 'style', '款式', 'combobox', '', '', 'text'),
    (6, 'color', '颜色', 'combobox', '花灰', '花灰,黑色,白色,粉色', 'text'),
    (7, 'category', '商品类型', 'combobox', '套装', '套装,上衣,裤子,连衣裙,外套', 'text'),
    (8, 'size', '尺码', 'combobox', '', '80,90,100,110,120,130', 'text'),
    (9, 'cost_price', '成本价', 'input', '', '', 'number'),
    (10, 'sale_price', '售价', 'input', '', '', 'number'),
    (11, 'member_sale_price', '会员价', 'input', '', '', 'number')
) AS d(sort_order, field_key, field_label, control_type, default_value, option_pool, data_type)
WHERE NOT EXISTS (
  SELECT 1 FROM public.inbound_field_dict f
  WHERE f.store_id = s.id AND f.field_key = d.field_key
);

-- 将旧 sku 数字类型统一为文本（与新版默认一致）
UPDATE public.inbound_field_dict
SET data_type = 'text', control_type = 'input'
WHERE field_key = 'sku' AND data_type = 'number';
