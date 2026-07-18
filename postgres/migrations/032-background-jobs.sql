-- Phase 4 Task P4.1: 后台任务持久化表
-- 任务状态机：queued → running → succeeded | failed | dead

CREATE TABLE IF NOT EXISTS background_jobs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('batch_ocr', 'migration_import', 'full_export', 'analytics_advice', 'custom')),
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'dead')),
  store_id UUID,
  merchant_id UUID,
  payload JSONB NOT NULL DEFAULT '{}',
  result JSONB,
  error TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  next_run_at TIMESTAMPTZ,
  leased_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 索引：Worker 领取任务
CREATE INDEX IF NOT EXISTS idx_jobs_claim
  ON background_jobs (status, next_run_at)
  WHERE status = 'queued';

-- 索引：租约过期检测
CREATE INDEX IF NOT EXISTS idx_jobs_lease
  ON background_jobs (leased_until)
  WHERE status = 'running';

-- 索引：按门店查询
CREATE INDEX IF NOT EXISTS idx_jobs_store ON background_jobs (store_id, created_at DESC);

COMMENT ON TABLE background_jobs IS '后台任务持久化记录：慢任务（OCR/导入/导出/分析）的状态机和重试';
