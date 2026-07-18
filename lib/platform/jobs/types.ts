/**
 * Phase 4 Task P4.1: 持久化后台任务表
 * 任务状态机：queued → running → succeeded | failed | dead
 */
export type JobStatus = "queued" | "running" | "succeeded" | "failed" | "dead";

export type JobKind =
  | "batch_ocr"
  | "migration_import"
  | "full_export"
  | "analytics_advice"
  | "custom";

export type JobRecord = {
  id: string;
  kind: JobKind;
  status: JobStatus;
  store_id: string | null;
  merchant_id: string | null;
  payload: Record<string, unknown>;
  result: Record<string, unknown> | null;
  error: string | null;
  attempts: number;
  max_attempts: number;
  next_run_at: string | null;
  leased_until: string | null;
  created_at: string;
  updated_at: string;
};

export const JOB_DEFAULT_MAX_ATTEMPTS = 3;
export const JOB_LEASE_SECONDS = 120; // 2 分钟租约
export const JOB_BACKOFF_BASE_MS = 5_000;
export const JOB_BACKOFF_MAX_MS = 300_000; // 5 分钟

/** 计算重试退避时间（指数退避 + 随机抖动） */
export function calculateBackoffMs(attempts: number): number {
  const base = JOB_BACKOFF_BASE_MS * Math.pow(2, attempts - 1);
  const capped = Math.min(base, JOB_BACKOFF_MAX_MS);
  const jitter = Math.random() * capped * 0.1;
  return Math.round(capped + jitter);
}
