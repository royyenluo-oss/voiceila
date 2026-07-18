-- Phase 1 Task P1.1: 幂等记录表
-- 用于保证相同 idempotencyKey 的重复请求只产生一次业务结果

CREATE TABLE IF NOT EXISTS api_idempotency_records (
  key TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed')),
  result JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ,
  CONSTRAINT chk_completed_has_result CHECK (
    (status = 'completed' AND result IS NOT NULL) OR status = 'pending'
  )
);

-- 自动清理 7 天前的已完成记录
CREATE INDEX IF NOT EXISTS idx_idempotency_created_at ON api_idempotency_records (created_at);

COMMENT ON TABLE api_idempotency_records IS 'API 幂等记录：防止重复请求产生多次业务效果';
