-- 扩展入库字典：数据类型 image、控件 input/image
ALTER TABLE public.inbound_field_dict DROP CONSTRAINT IF EXISTS inbound_field_dict_data_type_check;
ALTER TABLE public.inbound_field_dict
  ADD CONSTRAINT inbound_field_dict_data_type_check
  CHECK (data_type IN ('text', 'number', 'image'));
