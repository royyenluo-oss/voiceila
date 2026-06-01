-- 合并 13817086508 重复账号：保留微信原商户与库存，删除短信误注册的空商户
BEGIN;

UPDATE wechat_users
SET user_id = '8a28d823-6a22-4397-9344-862e0811a6d8'::uuid,
    bound_phone = '13817086508',
    last_login_at = now()
WHERE user_id = '73e6ec78-843c-4b7d-aaf8-030cddf88722'::uuid;

UPDATE stores
SET owner_user_id = '8a28d823-6a22-4397-9344-862e0811a6d8'::uuid
WHERE owner_user_id = '73e6ec78-843c-4b7d-aaf8-030cddf88722'::uuid;

UPDATE business_profiles
SET owner_user_id = '8a28d823-6a22-4397-9344-862e0811a6d8'::uuid
WHERE owner_user_id = '73e6ec78-843c-4b7d-aaf8-030cddf88722'::uuid
  AND NOT EXISTS (
    SELECT 1 FROM business_profiles bp
    WHERE bp.owner_user_id = '8a28d823-6a22-4397-9344-862e0811a6d8'::uuid
  );

-- 先删短信误注册的空商户（避免 owner_user_id 唯一冲突）
DELETE FROM merchant_user_roles
WHERE merchant_id = '0e38e7c1-ed23-491a-a38c-d6d294871839'::uuid;

DELETE FROM merchant_roles
WHERE merchant_id = '0e38e7c1-ed23-491a-a38c-d6d294871839'::uuid;

DELETE FROM stores WHERE id = 'cbb2ed98-7e62-4835-bda6-130696ab49c9'::uuid;

DELETE FROM merchants WHERE id = '0e38e7c1-ed23-491a-a38c-d6d294871839'::uuid;

UPDATE merchants
SET
  owner_user_id = '8a28d823-6a22-4397-9344-862e0811a6d8'::uuid,
  wechat_openid = COALESCE(wechat_openid, 'oRo9j2TqHfJePfpf4p6VbmB69Kbc'),
  contact_phone = '13817086508',
  updated_at = now()
WHERE id = 'd79e5570-da55-4717-a9a1-85380bbe0741'::uuid;

UPDATE merchant_user_roles
SET user_id = '8a28d823-6a22-4397-9344-862e0811a6d8'::uuid
WHERE user_id = '73e6ec78-843c-4b7d-aaf8-030cddf88722'::uuid;

COMMIT;
