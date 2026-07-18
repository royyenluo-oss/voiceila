/**
 * Phase 4 Task P4.3: Worker 入口点
 * 独立进程，从 background_jobs 表领取任务并执行。
 * PM2 管理进程：pm2 start ecosystem.config.cjs --only voiceila-worker
 */
import { getPool } from "@/lib/db/pool";
import { calculateBackoffMs, JOB_LEASE_SECONDS, type JobKind } from "./types";
import { logInfo, logError } from "@/lib/platform/logger";

type JobHandler = (job: {
  id: string;
  kind: JobKind;
  store_id: string | null;
  payload: Record<string, unknown>;
}) => Promise<Record<string, unknown>>;

const handlers = new Map<JobKind, JobHandler>();

export function registerJobHandler(kind: JobKind, handler: JobHandler): void {
  handlers.set(kind, handler);
}

async function claimNextJob() {
  const pool = getPool();
  const r = await pool.query(
    `UPDATE background_jobs
     SET status = 'running', attempts = attempts + 1, leased_until = now() + interval '${JOB_LEASE_SECONDS} seconds', updated_at = now()
     WHERE id = (
       SELECT id FROM background_jobs
       WHERE status = 'queued' AND (next_run_at IS NULL OR next_run_at <= now())
       ORDER BY created_at ASC
       FOR UPDATE SKIP LOCKED
       LIMIT 1
     )
     RETURNING id, kind, store_id, payload, attempts, max_attempts`,
    []
  );
  return r.rows[0] ?? null;
}

async function executeJobLoop(): Promise<void> {
  logInfo("worker started", { pid: process.pid });

  while (true) {
    try {
      const job = await claimNextJob();
      if (!job) {
        await new Promise((r) => setTimeout(r, 2000));
        continue;
      }

      const handler = handlers.get(job.kind as JobKind);
      if (!handler) {
        await markJobFailed(job.id, "无处理器", job.attempts, job.max_attempts);
        continue;
      }

      try {
        const result = await handler({
          id: job.id,
          kind: job.kind,
          store_id: job.store_id,
          payload: job.payload,
        });
        await markJobSucceeded(job.id, result);
        logInfo("job succeeded", { jobId: job.id, kind: job.kind });
      } catch (e) {
        const msg = e instanceof Error ? e.message : "未知错误";
        await markJobFailed(job.id, msg, job.attempts, job.max_attempts);
        logError("job failed", { jobId: job.id, kind: job.kind, error: msg });
      }
    } catch (e) {
      logError("worker loop error", { error: e instanceof Error ? e.message : String(e) });
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}

async function markJobSucceeded(jobId: string, result: Record<string, unknown>): Promise<void> {
  const pool = getPool();
  await pool.query(
    `UPDATE background_jobs SET status = 'succeeded', result = $2, leased_until = NULL, updated_at = now() WHERE id = $1::uuid`,
    [jobId, JSON.stringify(result)]
  );
}

async function markJobFailed(jobId: string, error: string, attempts: number, maxAttempts: number): Promise<void> {
  const pool = getPool();
  if (attempts >= maxAttempts) {
    await pool.query(
      `UPDATE background_jobs SET status = 'dead', error = $2, leased_until = NULL, updated_at = now() WHERE id = $1::uuid`,
      [jobId, error]
    );
  } else {
    const backoffMs = calculateBackoffMs(attempts);
    await pool.query(
      `UPDATE background_jobs SET status = 'queued', error = $2, next_run_at = now() + ($3 || ' milliseconds')::interval, leased_until = NULL, updated_at = now() WHERE id = $1::uuid`,
      [jobId, error, String(backoffMs)]
    );
  }
}

// 入口
if (require.main === module) {
  executeJobLoop().catch((e) => {
    console.error("Worker fatal error:", e);
    process.exit(1);
  });
}
