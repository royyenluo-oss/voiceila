-- 限流计数器表：替代 Redis，基于 PostgreSQL 原子操作
CREATE TABLE IF NOT EXISTS rate_limit_counters (
    "key"     TEXT    PRIMARY KEY,
    "count"   INTEGER NOT NULL DEFAULT 0,
    reset_at  BIGINT  NOT NULL
);
