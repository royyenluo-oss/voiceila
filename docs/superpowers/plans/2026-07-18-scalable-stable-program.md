# Voiceila Scalable Stable System Program Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver the approved hybrid architecture in independently releasable phases until Voiceila is stateless, transactionally correct, observable, recoverable, and verified at the 1,000-concurrent / 100,000-user baseline.

**Architecture:** Keep a modular Next.js monolith for synchronous business APIs, move critical writes into PostgreSQL transactions, use Redis for ephemeral distributed state and queues, use S3-compatible private object storage for files, and execute slow work in independent Workers. Put PgBouncer in front of PostgreSQL and make every application instance stateless.

**Tech Stack:** Next.js 16.2.4, React 19.2.4, TypeScript 5, PostgreSQL, `pg`, Redis, S3-compatible storage, Vitest, Playwright, k6, PM2/Nginx, OpenTelemetry-compatible telemetry.

## Global Constraints

- Production target: 1,000 concurrent online users and 100,000 registered users; this is a verification baseline, not a hard-coded product limit.
- Production topology is hybrid: Redis, private object storage, PgBouncer, and later an independently scalable/managed PostgreSQL deployment.
- PostgreSQL remains the source of truth for orders, inventory, balances, payments, idempotency records, and durable job state.
- Redis may hold only expiring or reconstructible state; local development may use explicit in-memory adapters.
- Critical writes must be authenticated, tenant-scoped, idempotent, and executed in one PostgreSQL transaction.
- AI/OCR/ASR/TTS endpoints must be quota-controlled and use a total deadline, circuit breaker, and provider bulkhead.
- Tests must use disposable local/test infrastructure and must never contact real payment, SMS, WeChat, map, OCR, ASR, TTS, or LLM providers.
- Before modifying Next.js behavior, read the matching guides under `node_modules/next/dist/docs/` as required by `AGENTS.md`.
- Preserve unrelated user changes and untracked audit artifacts.
- Every functional, route, API, security, deployment, or architecture phase updates `map/system-function-map.xml` and runs `npm run map:snapshot`.
- Every code task follows TDD: failing test, observed failure, minimal implementation, passing focused test, relevant regression suite, then commit.

---

## Program Checklist and Phase Dependencies

### Phase 0 — Security and Cost Guardrails

Detailed plan: `docs/superpowers/plans/2026-07-18-phase-0-security-cost-guardrails.md`

- [ ] P0.1 Fix asynchronous authentication bypass on four OCR/LLM routes.
- [ ] P0.2 Fail production startup when the session secret is absent or insecure.
- [ ] P0.3 Add outbound URL allowlisting, private-network blocking, redirect blocking, and provider-specific credential resolution.
- [ ] P0.4 Replace security-sensitive `Math.random()` identifiers with cryptographic randomness.
- [ ] P0.5 Enforce upload count, size, type, and magic-byte checks before buffering.
- [ ] P0.6 Remove the public Nginx `/uploads/` alias and retain authenticated/signed access only.
- [ ] P0.7 Add Redis-backed paid-AI user/merchant/IP limits with explicit non-production memory fallback.
- [ ] P0.8 Apply one deadline across provider failover and redact provider/internal errors.
- [ ] P0.9 Remove barcode-print script/HTML injection and test hostile product codes/titles.
- [ ] P0.10 Add route-specific Nginx body, request-rate, and connection-concurrency limits.
- [ ] P0.11 Bind development PostgREST to loopback, remove wildcard CORS, and prohibit a superuser anonymous role.
- [ ] P0.12 Pin direct dependency versions, run the official production audit, and review lifecycle scripts/resolved registries.
- [ ] P0.13 Add regression/API/config tests, update deployment docs and the V1.x function map snapshot.

Exit evidence:

- Unauthenticated paid-AI requests return 401 without resolving providers.
- Unsafe URLs and files are rejected by deterministic tests.
- Paid-AI requests are limited consistently across two application instances using the same Redis.
- Unit/API tests, build, and the phase security probe pass; lint contains no new Phase 0 findings and any legacy findings remain explicitly open for Phase 5.

### Phase 1 — Transactional Domain Commands and Idempotency

Create detailed plan: `docs/superpowers/plans/2026-07-18-phase-1-transactional-domain-commands.md`

- [ ] P1.1 Add `api_idempotency_records` migration and `lib/platform/idempotency` service.
- [ ] P1.2 Add stable command/error response contracts and request/trace IDs.
- [ ] P1.3 Replace member balance and points client read-modify-write with one server transaction and immutable ledger entries.
- [ ] P1.4 Replace manual inventory adjustment client workflow with atomic delta update plus adjustment row.
- [ ] P1.5 Replace inbound persistence with server-side atomic upsert, FIFO batch write, and SKU uniqueness constraints.
- [ ] P1.6 Replace stocktake creation/completion loops with transaction-backed commands and optimistic version checks.
- [ ] P1.7 Convert migration/import work into durable, resumable batches with savepoints and row-level results.
- [ ] P1.8 Recalculate checkout amounts and prices server-side; reject tampered discounts, totals, and payments.
- [ ] P1.9 Re-verify checkout, refund, void, coupon, payment binding, and inventory rollback under concurrent real-PostgreSQL tests.
- [ ] P1.10 Deny critical-table writes through `/api/db/execute` after each client migration.
- [ ] P1.11 Enforce one Origin/CSRF policy for cookie-authenticated writes and signature plus replay protection for external callbacks.
- [ ] P1.12 Add payment/refund/void/role/config idempotency and anti-replay checks.
- [ ] P1.13 Reduce the application database role and evaluate RLS/restricted procedures as a tenant-isolation backstop.
- [ ] P1.14 Update clients, E2E flows, migration docs, and function map snapshot.

Exit evidence:

- Concurrent command tests prove no lost updates, negative inventory, duplicated commands, or ledger drift.
- Forced mid-transaction failures leave every related table unchanged.
- Browser clients no longer orchestrate multi-table critical writes.

### Phase 2 — Query, Database, and Capacity Governance

Create detailed plan: `docs/superpowers/plans/2026-07-18-phase-2-query-database-capacity.md`

- [ ] P2.1 Force a default and maximum SELECT limit in the generic database gateway.
- [ ] P2.2 Standardize cursor pagination for inventory, members, orders, logs, and operational lists.
- [ ] P2.3 Replace synchronous full-table exports with durable background exports to object storage.
- [ ] P2.4 Consolidate analytics scans, add bounded caching/single-flight, and separate AI advice refresh.
- [ ] P2.5 Generate deterministic 100k-user / million-row test data and capture query plans.
- [ ] P2.6 Add only evidence-backed composite/partial indexes and schema constraints.
- [ ] P2.7 Configure `statement_timeout`, idle-in-transaction timeout, slow-query logging, and pool-wait instrumentation.
- [ ] P2.8 Add PgBouncer config, connection-budget calculator, health/readiness checks, and operator documentation.
- [ ] P2.9 Replace the unbounded tenant-context Map with TTL/capacity-bounded distributed cache.
- [ ] P2.10 Add mixed-workload k6 scenarios and verify p95/error targets.
- [ ] P2.11 Add explicit budgets for JSON/body decoding, object decoding, and spreadsheet parsing.
- [ ] P2.12 Remove absolute-path/internal-error leakage from database and parsing responses.
- [ ] P2.13 Update the function map and snapshot.

Exit evidence:

- No user-controlled read returns an unbounded row set.
- Analytics cannot monopolize the eight-connection application pool.
- Query plans and business workload results meet the approved p95 targets at the approved dataset scale.

### Phase 3 — Distributed State, Object Storage, and Secrets

Create detailed plan: `docs/superpowers/plans/2026-07-18-phase-3-distributed-state-storage.md`

- [ ] P3.1 Finalize Redis contract, namespaced keys, TTL rules, metrics, and fail-open/fail-closed policy per feature.
- [ ] P3.2 Migrate SMS codes, send cooldown, and verification lockout to Redis.
- [ ] P3.3 Migrate WeChat login state and mini-program location-pick state to Redis.
- [ ] P3.4 Migrate every process-local rate limiter to atomic Redis operations.
- [ ] P3.5 Add storage adapter contract with local-test and S3/COS implementations.
- [ ] P3.6 Add private object keys, authenticated/signed downloads, compensating deletes, and content metadata.
- [ ] P3.7 Add dual-read migration and a resumable historical-file migration command.
- [ ] P3.8 Move payment certificates/private keys out of application-instance disk.
- [ ] P3.9 Add envelope encryption and key-version rotation for API keys and high-sensitivity PII.
- [ ] P3.10 Verify cross-instance state/file behavior and old/new version coexistence.
- [ ] P3.11 Update deployment, migration, rollback, backup, and function map documentation.

Exit evidence:

- Any request may hit any application instance without sticky sessions.
- New uploads never require application-local disk.
- Redis loss does not corrupt durable business data; private files remain inaccessible without authorization.

### Phase 4 — Durable Jobs and External-Provider Resilience

Create detailed plan: `docs/superpowers/plans/2026-07-18-phase-4-jobs-provider-resilience.md`

- [ ] P4.1 Add durable `background_jobs` and optional outbox schema with explicit state transitions.
- [ ] P4.2 Add Redis queue dispatch, leases, heartbeats, retries, exponential backoff, dead letters, and replay authorization.
- [ ] P4.3 Add independent Worker entrypoint, graceful shutdown, concurrency budgets, and PM2/container config.
- [ ] P4.4 Move batch OCR, migration import, full export, and scheduled analytics advice to Workers.
- [ ] P4.5 Add per-provider concurrency bulkheads, shared deadlines, circuit breakers, and cost counters.
- [ ] P4.6 Treat prompt/OCR/database text as untrusted data and validate all model output before business use.
- [ ] P4.7 Remove or redact prompt, OCR, ASR, supplier-response, and credential-bearing logs.
- [ ] P4.8 Add dependency-failure, Worker-crash, lease-expiry, and dead-letter integration tests.
- [ ] P4.9 Define explicit degraded behavior for Redis, object storage, AI, map, and queue failures.
- [ ] P4.10 Update operations UI/API, third-party AI privacy/data-retention docs, function map, and snapshot.

Exit evidence:

- Slow jobs survive Worker restarts and Redis reconstruction without duplicate durable effects.
- Provider outages cannot consume all HTTP or Worker concurrency.
- Core order/inventory operations remain usable when AI providers are unavailable.

### Phase 5 — Multi-Instance Operations, Observability, and Release Gates

Create detailed plan: `docs/superpowers/plans/2026-07-18-phase-5-multi-instance-observability.md`

- [ ] P5.1 Add structured redacted logging, request IDs, trace propagation, and metrics abstraction.
- [ ] P5.2 Instrument HTTP latency/errors, event-loop lag, memory/GC, pool waits, SQL, Redis, jobs, providers, and cost.
- [ ] P5.3 Split liveness/readiness and add dependency-specific degraded status.
- [ ] P5.4 Run at least two application instances and two Worker processes with graceful drain and rolling reload.
- [ ] P5.5 Add dashboards and alerts for p95/p99, errors, saturation, queue age, dead letters, provider failures, and spend.
- [ ] P5.6 Replace health-only performance tests with approved mixed business workloads and spike/soak scenarios.
- [ ] P5.7 Add failure drills for one app instance, one Worker, Redis restart, provider timeout, database saturation, and object-storage errors.
- [ ] P5.8 Automate PostgreSQL/object backup verification and execute RPO <=15m / RTO <=60m restore drill.
- [ ] P5.9 Resolve all ESLint errors/warnings and make lint/test/build/integration/E2E/performance gates mandatory.
- [ ] P5.10 Finalize production deployment, capacity runbook, rollback runbook, function map, and snapshot.

Exit evidence:

- The 1,000-concurrent mixed workload meets non-AI p95 <500ms, analytics p95 <2s, and error rate <1% on the documented environment.
- Rolling deploy and single-component failure drills preserve service within the documented degradation policy.
- Restore drill proves the RPO/RTO objective with recorded timestamps and checksums.

## Final Completion Audit

- [ ] Re-read `docs/superpowers/specs/2026-07-18-scalable-stable-architecture-design.md` line by line and map every requirement to phase evidence.
- [ ] Re-scan every backend route, process-global Map, local file write, external fetch, database query, and critical multi-table workflow.
- [ ] Confirm no critical business write remains client-orchestrated or available through the generic database gateway.
- [ ] Confirm a two-instance application and Worker topology works without sticky sessions.
- [ ] Run fresh lint, unit, API, PostgreSQL integration, Redis/storage integration, E2E, build, security probes, mixed k6 load, failure drills, and restore drill.
- [ ] Verify all migrations are in `postgres/migrations.manifest.json` and apply to a fresh database plus an upgraded representative database.
- [ ] Verify deployment, environment, backup, recovery, data-retention, and rollback documents match code.
- [ ] Verify the latest `map/system-function-map.xml` version, change log, tree, explanations, API/router/env/deploy entries, and snapshot.
- [ ] Inspect `git status`, staged changes, and commit history; preserve unrelated user artifacts.
- [ ] Mark the persistent goal complete only when every checklist item has direct current-state evidence.
