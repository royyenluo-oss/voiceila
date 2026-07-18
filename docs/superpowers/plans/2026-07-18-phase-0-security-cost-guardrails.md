# Phase 0 Security and Cost Guardrails Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the immediate authentication, SSRF, credential, upload, randomness, public-file, paid-AI abuse, and unbounded-failover risks without changing core business behavior.

**Architecture:** Add focused security primitives for authenticated paid-service access, outbound URL policy, upload policy, distributed cost gates, and total deadlines. Route handlers consume these primitives before buffering input or resolving providers; production requires Redis for paid-service gates while local tests use an explicit memory adapter.

**Tech Stack:** Next.js 16.2.4 Route Handlers, TypeScript, Node.js crypto/dns, PostgreSQL, Redis client, Vitest, Nginx, PM2.

## Global Constraints

- Read installed Next.js Route Handler, request body, middleware/proxy, instrumentation, and self-hosting docs before changing code.
- Never contact a real AI, OCR, ASR, TTS, payment, SMS, WeChat, map, Redis, or object-storage endpoint in tests.
- Production must fail closed for insecure session secrets, unavailable paid-AI rate limiting, unsafe outbound URLs, and invalid uploads.
- Local/test memory fallbacks require `APP_DATA_ENV=local|test` and must not activate silently in production.
- Preserve current response shapes where doing so does not preserve a vulnerability; new failures return stable JSON error messages and HTTP status codes.
- Apply TDD for every task and commit only files owned by that task.
- Update `map/system-function-map.xml` and run `npm run map:snapshot` before phase completion.

---

### Task 0: Version-Specific Documentation and Baseline

**Files:**
- Read: `node_modules/next/dist/docs/`
- Read: `AGENTS.md`
- Read: `package.json`
- Verify: existing tests and current lint output

**Interfaces:**
- Consumes: installed Next.js 16.2.4 documentation and current repository state.
- Produces: recorded guide paths and baseline commands used by every later task.

- [ ] **Step 1: Locate exact installed guides**

Run:

```powershell
rg -n "Route Handler|request body|middleware|proxy|instrumentation|self-host" node_modules/next/dist/docs -g '*.md' -g '*.mdx'
```

Expected: matches under the installed Next.js docs, not web documentation for another version.

- [ ] **Step 2: Read the selected guides completely**

Read the exact files covering Route Handlers, request bodies/FormData, middleware/proxy, instrumentation, and self-hosting. Record their paths in the execution notes at the bottom of this plan.

- [ ] **Step 3: Capture fresh baseline**

Run:

```powershell
npm run test:unit
npm run test:api
npm run lint
```

Expected: unit/API status recorded; lint is expected to reproduce the pre-existing 117 errors and 58 warnings until Phase 5, but new Phase 0 files may not add violations.

### Task 1: Paid Route Authentication Regression

**Files:**
- Create: `tests/api/paid-ai-auth.test.ts`
- Modify: `app/api/ocr-tag/route.ts:24-27`
- Modify: `app/api/ocr-tag/parse/route.ts:16-19`
- Modify: `app/api/migrate/ocr-text/route.ts:10-13`
- Modify: `app/api/migrate/ocr-parse/route.ts:15-18`

**Interfaces:**
- Consumes: `getSessionUserId(req): Promise<string | null>`.
- Produces: all four handlers return HTTP 401 before database/provider resolution when no signed merchant cookie exists.

- [ ] **Step 1: Write the failing handler tests**

Create a Vitest test that imports all four `POST` handlers, builds unauthenticated `NextRequest` objects with the minimum valid body/FormData, and mocks `@/lib/db/pool` so any call throws `provider resolution must not run`. Assert every response is 401.

```ts
vi.mock("@/lib/db/pool", () => ({
  getPool: () => {
    throw new Error("provider resolution must not run");
  },
}));

expect((await ocrTagPost(ocrRequest)).status).toBe(401);
expect((await ocrParsePost(textRequest)).status).toBe(401);
expect((await migrateTextPost(multiFileRequest)).status).toBe(401);
expect((await migrateParsePost(parseRequest)).status).toBe(401);
```

- [ ] **Step 2: Run the test and observe failure**

Run: `npx vitest run --config vitest.api.config.mts tests/api/paid-ai-auth.test.ts`

Expected: FAIL because the current `if (!isLoggedIn(req))` checks a truthy Promise and reaches mocked provider resolution.

- [ ] **Step 3: Replace promise-truthiness checks with one authenticated user lookup**

Each handler must begin with:

```ts
const userId = await getSessionUserId(req);
if (!userId) {
  return NextResponse.json({ ok: false, error: "未登录" }, { status: 401 });
}
```

Reuse this `userId` later in the handler and remove `isLoggedIn` imports and duplicate lookups.

- [ ] **Step 4: Run focused and auth regression tests**

Run:

```powershell
npx vitest run --config vitest.api.config.mts tests/api/paid-ai-auth.test.ts tests/api/privilege-escalation.test.ts
```

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add app/api/ocr-tag/route.ts app/api/ocr-tag/parse/route.ts app/api/migrate/ocr-text/route.ts app/api/migrate/ocr-parse/route.ts tests/api/paid-ai-auth.test.ts
git commit -m "fix: enforce paid AI route authentication"
```

### Task 2: Production Session Secret Fail-Closed Startup

**Files:**
- Modify: `lib/auth/session-secret.ts`
- Modify: `instrumentation.ts`
- Modify: `scripts/smoke-test.mjs`
- Test: `lib/__tests__/session-secret.test.ts`

**Interfaces:**
- Produces: `assertProductionSecurityConfiguration(): void` throws one redacted error containing all production configuration issue labels.
- Consumes: `NODE_ENV`, `APP_DATA_ENV`, `VOICEILA_SESSION_SECRET`, and existing security issue collection.

- [ ] **Step 1: Write failing tests for production and non-production behavior**

```ts
it("throws when production uses no explicit session secret", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_DATA_ENV", "production");
  vi.stubEnv("VOICEILA_SESSION_SECRET", "");
  expect(() => assertProductionSecurityConfiguration()).toThrow(/VOICEILA_SESSION_SECRET/);
});

it("allows an explicit 32+ character production secret", () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("APP_DATA_ENV", "production");
  vi.stubEnv("VOICEILA_SESSION_SECRET", "x".repeat(48));
  expect(() => assertProductionSecurityConfiguration()).not.toThrow();
});
```

- [ ] **Step 2: Run the focused test and observe the missing export failure**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/session-secret.test.ts`

Expected: FAIL because `assertProductionSecurityConfiguration` does not exist.

- [ ] **Step 3: Implement the assertion and invoke it during Node instrumentation**

```ts
export function assertProductionSecurityConfiguration(): void {
  const issues = collectProductionSecurityIssues();
  if (issues.length > 0) {
    throw new Error(`Production security configuration invalid: ${issues.join("; ")}`);
  }
}
```

`instrumentation.ts` must call the assertion for the Node runtime and allow the exception to abort startup. The smoke test must explicitly verify production configuration before HTTP checks.

- [ ] **Step 4: Run tests and a safe configuration probe**

Run:

```powershell
npx vitest run --config vitest.config.mts lib/__tests__/session-secret.test.ts lib/__tests__/merchant-session-token.test.ts lib/__tests__/admin-session-token.test.ts
node scripts/verify-admin-session-token.mjs
```

Expected: PASS without printing secret material.

- [ ] **Step 5: Commit**

```powershell
git add lib/auth/session-secret.ts instrumentation.ts scripts/smoke-test.mjs lib/__tests__/session-secret.test.ts
git commit -m "fix: fail closed on insecure production session config"
```

### Task 3: Outbound URL Security Policy

**Files:**
- Create: `lib/security/outbound-url.ts`
- Modify: `lib/ai/unified-client.ts`
- Modify: `lib/ai/tts-client.ts`
- Modify: `lib/paddle-local-ocr.ts`
- Modify: `lib/alipay/client.ts`
- Test: `lib/__tests__/outbound-url.test.ts`

**Interfaces:**
- Produces: `assertAllowedOutboundUrl(rawUrl, policy): Promise<URL>`.
- Produces: `safeOutboundFetch(rawUrl, init, policy): Promise<Response>` with `redirect: "error"`.
- Policy: `{ service: string; allowedHosts: readonly string[]; allowPrivate?: boolean }`.

- [ ] **Step 1: Write failing policy tests**

Cover HTTPS allowlisted hosts, `file:`/`gopher:`, credentials in URLs, localhost, IPv4 private/link-local ranges, IPv6 loopback/ULA/link-local, decimal/hex IP spellings accepted by `URL`, DNS results containing private addresses, non-allowlisted domains, and redirects.

```ts
await expect(assertAllowedOutboundUrl("http://169.254.169.254/latest", policy))
  .rejects.toThrow(/private|metadata/i);
await expect(assertAllowedOutboundUrl("https://dashscope.aliyuncs.com/v1", policy))
  .resolves.toMatchObject({ protocol: "https:" });
```

Inject a resolver function in tests so no network lookup occurs.

- [ ] **Step 2: Run and observe missing-module failure**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/outbound-url.test.ts`

Expected: FAIL because the policy module does not exist.

- [ ] **Step 3: Implement URL normalization, allowlist, IP classification, DNS validation, and redirect denial**

Use `node:dns/promises.lookup(host, { all: true, verbatim: true })` through an injectable resolver. Reject URL credentials, fragments when not required, non-HTTPS protocols, metadata hosts, and any resolved private/link-local address. Private HTTP is permitted only for the explicit Paddle policy when `VOICEILA_ALLOW_PRIVATE_AI_URL=1` and production documentation names the risk.

- [ ] **Step 4: Route every configurable server-side destination through the policy**

Known provider host allowlists come from code defaults plus `VOICEILA_AI_ALLOWED_HOSTS`; payment gateway hosts come from fixed official defaults plus a separate admin-only environment allowlist. All wrapped fetches use `redirect: "error"`.

- [ ] **Step 5: Run policy and AI unit tests**

Run:

```powershell
npx vitest run --config vitest.config.mts lib/__tests__/outbound-url.test.ts lib/__tests__/inbound-ocr.test.ts
```

Expected: PASS with zero real network requests.

- [ ] **Step 6: Commit**

```powershell
git add lib/security/outbound-url.ts lib/ai/unified-client.ts lib/ai/tts-client.ts lib/paddle-local-ocr.ts lib/alipay/client.ts lib/__tests__/outbound-url.test.ts
git commit -m "feat: enforce outbound service URL policy"
```

### Task 4: Provider-Specific Credential Resolution

**Files:**
- Create: `lib/ai/provider-credentials.ts`
- Modify: `lib/ai/unified-client.ts`
- Modify: `lib/ai/tts-client.ts`
- Test: `lib/__tests__/provider-credentials.test.ts`

**Interfaces:**
- Produces: `resolveProviderApiKey(provider): string` and `resolveProviderSecretKey(provider): string`.
- Only the provider template's documented environment variable may be used as fallback.

- [ ] **Step 1: Write table-driven failing tests**

```ts
it.each([
  ["doubao_ocr", "ARK_API_KEY"],
  ["qianfan_llm", "QIANFAN_API_KEY"],
  ["deepseek_llm", "DEEPSEEK_API_KEY"],
  ["baidu_tts", "BAIDU_API_KEY"],
])("uses only %s credential source", (templateKey, allowedEnv) => {
  // set allowed and unrelated env values; assert only allowedEnv is returned
});
```

Add a test proving an unknown/custom provider does not inherit `ALI_DASHSCOPE_API_KEY` or another global key.

- [ ] **Step 2: Run and observe failure**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/provider-credentials.test.ts`

Expected: FAIL because current code applies broad fallback hints.

- [ ] **Step 3: Implement an explicit template-to-env mapping**

Unknown/custom providers must require `provider.api_key`; no generic fallback is permitted. Secret keys use explicit `extra_config` fields or a matching provider environment variable only.

- [ ] **Step 4: Replace inline credential fallback logic and run tests**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/provider-credentials.test.ts lib/__tests__/inbound-ocr.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add lib/ai/provider-credentials.ts lib/ai/unified-client.ts lib/ai/tts-client.ts lib/__tests__/provider-credentials.test.ts
git commit -m "fix: scope environment credentials by provider"
```

### Task 5: Cryptographic Business Identifiers

**Files:**
- Modify: `lib/platform/staff-registry.ts`
- Modify: `lib/wechat-pay/auth-code.ts`
- Create: `lib/__tests__/security-random.test.ts`

**Interfaces:**
- `generateInviteCode(): string` remains an eight-character code excluding ambiguous characters.
- `buildOutTradeNo(prefix?: string): string` remains at most 32 uppercase ASCII characters.

- [ ] **Step 1: Write deterministic tests with mocked `node:crypto`**

Assert output alphabet/length and that implementations call cryptographic randomness rather than `Math.random`. Generate 10,000 real values and assert uniqueness as a smoke property, not as a proof of entropy.

- [ ] **Step 2: Run tests and verify the crypto-call assertion fails**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/security-random.test.ts`

Expected: FAIL against the current `Math.random()` implementations.

- [ ] **Step 3: Implement using `randomInt` and `randomBytes`**

```ts
import { randomBytes, randomInt } from "node:crypto";

out += chars[randomInt(0, chars.length)];
const rnd = randomBytes(6).toString("hex").toUpperCase();
```

- [ ] **Step 4: Run tests**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/security-random.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add lib/platform/staff-registry.ts lib/wechat-pay/auth-code.ts lib/__tests__/security-random.test.ts
git commit -m "fix: use cryptographic business identifiers"
```

### Task 6: Upload Resource Policy

**Files:**
- Create: `lib/uploads/policy.ts`
- Modify: `app/api/product-images/route.ts`
- Modify: `app/api/ocr-tag/route.ts`
- Modify: `app/api/migrate/ocr-text/route.ts`
- Modify: `app/api/staff/employees/[id]/photo/route.ts`
- Test: `lib/__tests__/upload-policy.test.ts`
- Test: `tests/api/upload-guards.test.ts`

**Interfaces:**
- Produces: `assertImageUpload(file, limits): Promise<DetectedImageFormat>`.
- Limits: product image 8 MiB, staff photo 5 MiB, interactive OCR 10 MiB, migration OCR maximum four files and 20 MiB total.
- Validation reads only the leading bytes before provider/file buffering.

- [ ] **Step 1: Write failing unit and route tests**

Cover empty file, over-limit size, unsupported magic bytes despite image MIME, valid JPEG/PNG/WebP, too many migration files, and aggregate-size overflow. Route tests must assert 413 for size/count and 415 for unsupported content.

- [ ] **Step 2: Run tests and observe missing guards**

Run:

```powershell
npx vitest run --config vitest.config.mts lib/__tests__/upload-policy.test.ts
npx vitest run --config vitest.api.config.mts tests/api/upload-guards.test.ts
```

Expected: FAIL.

- [ ] **Step 3: Implement header-only magic-byte validation and typed errors**

```ts
const head = Buffer.from(await file.slice(0, 32).arrayBuffer());
const detected = detectImageFormat(head, file.type);
if (!detected) throw new UploadPolicyError("UNSUPPORTED_IMAGE", 415);
```

Check `file.size` before any full `arrayBuffer()` call.

- [ ] **Step 4: Apply guards before DB/provider/storage work**

Every route catches `UploadPolicyError` and returns its status. Migration OCR validates every file and aggregate limits before entering the provider loop.

- [ ] **Step 5: Run tests and regressions**

Run:

```powershell
npx vitest run --config vitest.config.mts lib/__tests__/upload-policy.test.ts
npx vitest run --config vitest.api.config.mts tests/api/upload-guards.test.ts tests/api/product-images.test.ts
```

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add lib/uploads/policy.ts app/api/product-images/route.ts app/api/ocr-tag/route.ts app/api/migrate/ocr-text/route.ts app/api/staff/employees/[id]/photo/route.ts lib/__tests__/upload-policy.test.ts tests/api/upload-guards.test.ts
git commit -m "feat: enforce upload resource policy"
```

### Task 7: Private Upload Delivery

**Files:**
- Modify: `deploy/nginx/voiceila.conf`
- Modify: `DEPLOY-PRODUCTION.md`
- Modify: `docs/运维指导手册.md`
- Test: `tests/api/product-images.test.ts`

**Interfaces:**
- Product images are delivered only through `/api/product-images/raw/{storeId}/{filename}` until Phase 3 signed/object URLs exist.

- [ ] **Step 1: Add a configuration regression assertion**

Add a test/helper that reads the production Nginx template and asserts it contains no `location /uploads/` public alias while the authenticated raw-image route remains covered by API tests.

- [ ] **Step 2: Run and observe failure**

Run: `npx vitest run --config vitest.api.config.mts tests/api/product-images.test.ts`

Expected: FAIL because the alias exists.

- [ ] **Step 3: Remove the alias and document the authenticated path**

Delete only the `/uploads/` Nginx location. Update backup/restore notes to retain local files until Phase 3 migration completes.

- [ ] **Step 4: Run tests and Nginx syntax validation where available**

Run:

```powershell
npx vitest run --config vitest.api.config.mts tests/api/product-images.test.ts
```

On Linux/pre-production also run `sudo nginx -t`; record as environment-blocked locally when Nginx is unavailable.

- [ ] **Step 5: Commit**

```powershell
git add deploy/nginx/voiceila.conf DEPLOY-PRODUCTION.md docs/运维指导手册.md tests/api/product-images.test.ts
git commit -m "fix: require authenticated upload delivery"
```

### Task 8: Redis-Backed Paid-Service Cost Gates

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `lib/platform/redis/client.ts`
- Create: `lib/platform/rate-limit/types.ts`
- Create: `lib/platform/rate-limit/memory.ts`
- Create: `lib/platform/rate-limit/redis.ts`
- Create: `lib/ai/cost-gate.ts`
- Modify: paid AI/OCR/ASR/TTS route handlers
- Test: `lib/__tests__/distributed-rate-limit.test.ts`
- Test: `tests/api/paid-ai-rate-limit.test.ts`

**Interfaces:**
- Produces: `RateLimiter.consume(key, limit, windowMs): Promise<{ allowed: boolean; remaining: number; retryAfterMs: number }>`.
- Produces: `enforcePaidServiceGate({ req, userId, merchantId, service }): Promise<Response | null>`.
- Production requires `REDIS_URL`; test/local explicitly use `MemoryRateLimiter`.

- [ ] **Step 1: Add the official Redis client dependency**

Run: `npm install redis@latest --save-exact`

Expected: `package.json` and lockfile contain an exact Redis client version and no unrelated dependency update.

- [ ] **Step 2: Write contract tests for memory and fake-Redis adapters**

Use a fake Redis evaluator; do not connect to a real server. Assert atomic first-use expiry, exact limit boundary, TTL/retry calculation, namespace separation, and concurrent `Promise.all` consumption.

- [ ] **Step 3: Run and observe missing-adapter failure**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/distributed-rate-limit.test.ts`

Expected: FAIL.

- [ ] **Step 4: Implement the contract and atomic Redis Lua operation**

The Lua script increments one key, sets expiry only on first increment, and returns count plus PTTL in one server operation. Keys include version, environment, service, scope type, and hashed scope value.

- [ ] **Step 5: Implement production selection and fail-closed policy**

`APP_DATA_ENV=production` without usable `REDIS_URL` must reject paid-service requests with 503. It must not silently create process-local limits. Local/test environments may opt into memory limits.

- [ ] **Step 6: Add layered gates to paid routes**

Apply user and merchant minute limits plus an IP abuse limit to OCR, parse, migration AI, assistant chat, voice intent, ASR, and TTS before provider resolution. Return 429 and `Retry-After` without exposing key material.

- [ ] **Step 7: Run focused tests**

Run:

```powershell
npx vitest run --config vitest.config.mts lib/__tests__/distributed-rate-limit.test.ts
npx vitest run --config vitest.api.config.mts tests/api/paid-ai-rate-limit.test.ts tests/api/paid-ai-auth.test.ts
```

Expected: PASS.

- [ ] **Step 8: Commit**

```powershell
git add package.json package-lock.json lib/platform/redis lib/platform/rate-limit lib/ai/cost-gate.ts app/api tests/api/paid-ai-rate-limit.test.ts lib/__tests__/distributed-rate-limit.test.ts
git commit -m "feat: add distributed paid service cost gates"
```

### Task 9: Shared Deadlines and Bounded Failover

**Files:**
- Create: `lib/platform/deadline.ts`
- Modify: `lib/ai/engine-failover.ts`
- Modify: `app/api/ocr-tag/route.ts`
- Modify: `app/api/ocr-tag/parse/route.ts`
- Modify: `app/api/migrate/ocr-text/route.ts`
- Modify: `app/api/migrate/ocr-parse/route.ts`
- Modify: `app/api/ai/assistant/chat/route.ts`
- Modify: `app/api/voice/parse-intent/route.ts`
- Test: `lib/__tests__/deadline.test.ts`
- Test: `lib/__tests__/engine-failover.test.ts`

**Interfaces:**
- Produces: `Deadline.after(ms)`, `deadline.remainingMs()`, `deadline.signal()`, and `deadline.throwIfExpired()`.
- `invokeOcrWithFailover` and `invokeLlmWithFailover` consume one `Deadline`, not a per-provider timeout reset.

- [ ] **Step 1: Write fake-timer deadline/failover tests**

Assert later providers receive only remaining time, no provider starts after expiry, abort reaches fetch, and failure messages expose provider category but not raw response or credentials.

- [ ] **Step 2: Run and observe current timeout multiplication**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/deadline.test.ts lib/__tests__/engine-failover.test.ts`

Expected: FAIL.

- [ ] **Step 3: Implement the deadline primitive and update provider clients to accept AbortSignal**

Use one `AbortController` timer and always clear it on completion. Per-attempt time is `Math.min(providerCapMs, deadline.remainingMs())`.

- [ ] **Step 4: Apply route budgets below Nginx timeout**

- Interactive tag OCR pipeline total: 150 seconds.
- OCR text parse/migration total: 100 seconds.
- Assistant chat total: 45 seconds.
- Voice intent total: 12 seconds.
- ASR/TTS total: 45 seconds.

Return 504 for deadline expiry and stop scheduling fallback providers.

- [ ] **Step 5: Run tests**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/deadline.test.ts lib/__tests__/engine-failover.test.ts`

Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add lib/platform/deadline.ts lib/ai/engine-failover.ts app/api/ocr-tag app/api/migrate app/api/ai/assistant/chat/route.ts app/api/voice/parse-intent/route.ts lib/__tests__/deadline.test.ts lib/__tests__/engine-failover.test.ts
git commit -m "feat: bound AI failover with shared deadlines"
```

### Task 10: Barcode Print Injection Removal

**Files:**
- Modify: `lib/barcode-print.ts`
- Create: `lib/__tests__/barcode-print.test.ts`

**Interfaces:**
- Produces: `buildBarcodePrintHtml(items, storeName): string` for deterministic testing.
- Product/store text is data only; it can never terminate a script element or create markup/event handlers.

- [ ] **Step 1: Write hostile-input regression tests**

Cover `</script><img src=x onerror=...>`, quotes, ampersands, Unicode, and a value that makes `JsBarcode` throw. Assert the generated document contains no raw hostile markup and the runtime error path uses `textContent`, not `outerHTML`/`innerHTML`.

- [ ] **Step 2: Run and observe the current injection failure**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/barcode-print.test.ts`

Expected: FAIL because the current script embeds raw JSON and concatenates `code` into `outerHTML`.

- [ ] **Step 3: Encode script data and render errors as text**

Escape `<`, `>`, `&`, U+2028, and U+2029 in serialized script data. Replace the failed SVG with a created paragraph whose `textContent` contains the code. Keep the current printable layout and public function behavior.

- [ ] **Step 4: Run focused tests**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/barcode-print.test.ts`

Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add lib/barcode-print.ts lib/__tests__/barcode-print.test.ts
git commit -m "fix: remove barcode print injection"
```

### Task 11: Edge Resource and Abuse Controls

**Files:**
- Modify: `deploy/nginx/voiceila.conf`
- Modify: `DEPLOY-PRODUCTION.md`
- Modify: `docs/运维指导手册.md`
- Create: `lib/__tests__/deployment-security.test.ts`

**Interfaces:**
- Default request bodies stay small; upload/voice/OCR routes receive explicit bounded overrides.
- Paid and authentication routes use named per-IP request-rate zones and a connection-concurrency zone.

- [ ] **Step 1: Write Nginx-template regression tests**

Read the checked-in template and assert named `limit_req_zone`/`limit_conn_zone` definitions, a small server default, explicit upload-route body limits, and paid/auth route limits.

- [ ] **Step 2: Run and observe missing controls**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/deployment-security.test.ts`

Expected: FAIL because the current template has one 20 MiB global body limit and no route-specific rate/concurrency zones.

- [ ] **Step 3: Add route-specific Nginx policy and operator documentation**

Set a conservative global body limit, override only the routes that require larger inputs, add burst/no-delay policy for authentication and paid services, and document expected 413/429 verification plus rollback/reload commands.

- [ ] **Step 4: Run tests and syntax validation where available**

Run the focused test. On Linux/pre-production run `sudo nginx -t`; record it as environment-blocked on Windows when the binary is unavailable.

- [ ] **Step 5: Commit**

```powershell
git add deploy/nginx/voiceila.conf DEPLOY-PRODUCTION.md docs/运维指导手册.md lib/__tests__/deployment-security.test.ts
git commit -m "feat: add edge resource controls"
```

### Task 12: Development PostgREST Containment

**Files:**
- Modify: `postgres/docker-compose.yml`
- Modify: `postgres/env.postgrest.example`
- Modify: `postgres/local-env.sample`
- Modify: `docs/运维指导手册.md`
- Test: `lib/__tests__/deployment-security.test.ts`

**Interfaces:**
- The development gateway binds to `127.0.0.1` only.
- CORS is an explicit local origin list and the anonymous role is a dedicated non-superuser role.

- [ ] **Step 1: Extend the failing deployment test**

Assert loopback-only port binding, no wildcard CORS, and no `PGRST_DB_ANON_ROLE: postgres` in the compose file.

- [ ] **Step 2: Run and observe all three failures**

Run: `npx vitest run --config vitest.config.mts lib/__tests__/deployment-security.test.ts`

- [ ] **Step 3: Constrain the local gateway**

Use `127.0.0.1:4000:80`, require an explicit allowed-origin value with a localhost default, and document/create the least-privileged development role rather than using `postgres` anonymously.

- [ ] **Step 4: Validate configuration and focused tests**

Run the test and, when Docker is available, `docker compose -f postgres/docker-compose.yml --env-file postgres/.env.postgrest config`.

- [ ] **Step 5: Commit**

```powershell
git add postgres/docker-compose.yml postgres/env.postgrest.example postgres/local-env.sample docs/运维指导手册.md lib/__tests__/deployment-security.test.ts
git commit -m "fix: contain local PostgREST gateway"
```

### Task 13: Dependency Integrity Baseline

**Files:**
- Modify: `package.json`
- Modify: `package-lock.json`
- Create: `docs/dependency-security-baseline.md`

**Interfaces:**
- Every direct runtime/development dependency is exact-pinned in `package.json` and resolved through the official configured registry in the lockfile.
- The baseline records production audit results, direct-package lifecycle scripts, and any exception with an owner and follow-up phase.

- [ ] **Step 1: Capture official registry and audit evidence**

Run `npm config get registry`, `npm audit --omit=dev --json`, and inspect direct package metadata/lockfile `resolved` values. Network-backed evidence must come from the official npm registry.

- [ ] **Step 2: Pin the currently resolved direct versions without broad upgrades**

Replace version ranges with the exact versions already represented by `package-lock.json`; install Redis in Task 8 using an exact version. Regenerate only the lockfile metadata required by those pins.

- [ ] **Step 3: Review lifecycle scripts and exceptions**

Use `npm query ':attr(scripts, [postinstall])'` or lockfile/package inspection to identify install hooks. Document why each direct dependency is needed and whether production install scripts are accepted.

- [ ] **Step 4: Verify clean deterministic install metadata**

Run `npm ci --ignore-scripts` in the current workspace only if it will not overwrite unrelated user dependency work; otherwise run `npm install --package-lock-only --ignore-scripts` plus `npm ls --depth=0`. Run unit tests after the metadata update.

- [ ] **Step 5: Commit**

```powershell
git add package.json package-lock.json docs/dependency-security-baseline.md
git commit -m "chore: pin and audit direct dependencies"
```

### Task 14: Phase Documentation, Function Map, and Verification

**Files:**
- Modify: `.env` examples/documented environment files
- Modify: `DEPLOY-PRODUCTION.md`
- Modify: `docs/运维指导手册.md`
- Modify: `map/system-function-map.xml`
- Create: next-version `map/snapshots/Vx-system-function-map.xml`
- Update: this plan's execution notes and checkboxes

**Interfaces:**
- Documents: `REDIS_URL`, allowed-host envs, upload limits, private upload path, AI limits, and deadline behavior.
- Function map: version +1, appended change log, updated function tree/explanations/API/env/deploy entries, matching snapshot.

- [ ] **Step 1: Update environment and operations documentation**

Document secure production defaults, local/test fallback behavior, Redis failure policy, Nginx reload, rollback, and how to verify private upload delivery.

- [ ] **Step 2: Update the system function map exactly once for Phase 0**

Increment the current minor version, set `updateTime=2026-07-18`, append without deleting history, update relevant tree/explanations and extend API/router/env/deploy nodes.

- [ ] **Step 3: Generate and inspect the snapshot**

Run: `npm run map:snapshot`

Expected: one snapshot matching the new map version and `<extend><deploy><snapshot>`.

- [ ] **Step 4: Run fresh focused and full verification**

Run:

```powershell
npm run lint
npm run test:unit
npm run test:api
npm run build
git diff --check
```

Expected: all tests and build pass; lint has zero Phase 0 regressions. Because the approved final program requires a fully green lint gate, any remaining legacy lint failures stay open under Phase 5 and must be listed with exact counts.

- [ ] **Step 5: Run security/config probes**

Run the paid-route unauthenticated probe, unsafe-URL unit tests, upload boundary tests, production-secret negative startup probe, and Redis-unavailable production gate test. No probe may contact a production or real third-party service.

- [ ] **Step 6: Commit**

```powershell
git add DEPLOY-PRODUCTION.md docs/运维指导手册.md map/system-function-map.xml map/snapshots docs/superpowers/plans/2026-07-18-phase-0-security-cost-guardrails.md
git commit -m "docs: complete phase zero security guardrails"
```

## Execution Notes

- Installed Next.js guide paths read: record during Task 0.
- Baseline unit/API/lint results: record during Task 0.
- Environment-blocked verification: record exact command, reason, and substitute evidence; do not mark the item passed.
- Phase completion commit(s): record hashes after verification.
