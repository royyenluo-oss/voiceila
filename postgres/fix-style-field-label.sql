-- 字典/模板：英文字段 style 的展示名统一为「款式」
UPDATE public.inbound_field_dict
SET field_label = '款式'
WHERE field_key = 'style'
  AND (field_label IS NULL OR btrim(field_label) = '' OR lower(btrim(field_label)) = 'style');
