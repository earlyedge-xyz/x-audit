# EarlyEdge X Audit

A free, ungated lead magnet for [EarlyEdge](https://earlyedge.xyz). A founder enters their X handle and a competitor's, and gets a sharp, shareable audit: a 0–100 score, a weighted category breakdown, "what's hurting you" with evidence from real posts, a competitor benchmark, and 14-day quick wins.

**Stack:** Next.js 15.5 (App Router) · TypeScript · Tailwind CSS v4 · SQLite via libSQL + Drizzle ORM · zod · xAI Grok Responses API with live `x_search`.

---

## Quick start (local, no API credits)

Requires Node.js 20.9+.

```bash
npm install
cp .env.example .env.local      # MOCK_AUDIT=true is already set
npm run dev                     # http://localhost:3000
```

The SQLite database is created at `./data/earlyedge.db`, and migrations run automatically on the first request.

In mock mode you can test the error UX with these handles: `suspended_test`, `private_test`, `notfound_test`.

### Verification

```bash
npm run typecheck
npm run lint
npm run build
# end-to-end (mock) against a running server:
MOCK_AUDIT=true MOCK_AUDIT_DELAY_MS=0 npm start &
BASE_URL=http://localhost:3000 SMOKE_RATE_LIMIT=1 npm run smoke
```

GitHub Actions (`.github/workflows/ci.yml`) runs all four steps on every push.

---

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `XAI_API_KEY` | yes (unless mock) | xAI API key from console.x.ai |
| `XAI_MODEL` | no | Defaults to `grok-4.7` |
| `XAI_BASE_URL` | no | Defaults to `https://api.x.ai/v1` |
| `AUDIT_LOOKBACK_DAYS` | no | Days of posts to review (default 30) |
| `MOCK_AUDIT` | no | `true` returns a realistic sample report and makes no xAI calls |
| `MOCK_AUDIT_DELAY_MS` | no | Fake latency in mock mode (default 2500) |
| `AUDIT_PROVIDER` | no | `grok` (default) or `apify` (Phase 2 stub) |
| `DATABASE_URL` | prod: yes | `file:./data/earlyedge.db` locally; `libsql://…turso.io` in production |
| `DATABASE_AUTH_TOKEN` | with Turso | Turso database token |
| `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | alt. | Set automatically by the Vercel Turso integration; used if `DATABASE_*` are absent |
| `RATE_LIMIT_PER_HOUR` | no | Uncached audits per IP per hour (default 5) |
| `IP_HASH_SALT` | prod: yes | Salt for hashing IPs before storage |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | no | Turnstile turns on only when **both** are set |
| `NEXT_PUBLIC_CTA_URL` | no | "Book a call" link (default `https://earlyedge.xyz`) |
| `NEXT_PUBLIC_SITE_URL` | no | Absolute URL, used for metadata |
| `APIFY_TOKEN` | Phase 2 | Apify API token |

`NEXT_PUBLIC_*` values and the Turnstile toggle are read at build time, so redeploy after changing them.

---

## Deploying

The site needs a database that persists between requests. Serverless filesystems are wiped, so production uses **[Turso](https://turso.tech)**: hosted libSQL, which is SQLite-compatible and has a free tier. The app code and Drizzle schema don't change at all; only `DATABASE_URL` does.

```bash
turso db create earlyedge-x-audit
turso db show earlyedge-x-audit --url        # → DATABASE_URL
turso db tokens create earlyedge-x-audit     # → DATABASE_AUTH_TOKEN
```

The app applies migrations on cold start. You can also apply them ahead of time with `DATABASE_URL=… DATABASE_AUTH_TOKEN=… npm run db:migrate`.

### Option A: Vercel (recommended)

1. Push this folder to a GitHub repo.
2. In Vercel, go to **Add New → Project**, import the repo, and keep the framework preset (Next.js).
3. Add env vars: `XAI_API_KEY`, `DATABASE_URL`, `DATABASE_AUTH_TOKEN`, `IP_HASH_SALT`, `NEXT_PUBLIC_CTA_URL`, `NEXT_PUBLIC_SITE_URL` (your Vercel URL), and optionally the Turnstile keys. To demo without credits, set `MOCK_AUDIT=true`.
4. Deploy. `/api/audit` sets `maxDuration = 300`, because live audits can take 30–90 seconds. Fluid compute (on by default) allows up to 300 seconds on Hobby.

If `DATABASE_URL` is not set on Vercel, the app falls back to an **ephemeral** `/tmp` SQLite file. That's fine for a quick demo, but reports and leads disappear when the instance recycles.

### Option B: Google Cloud Run

```bash
gcloud run deploy earlyedge-x-audit --source . --region us-central1 --allow-unauthenticated \
  --timeout 300 \
  --set-env-vars XAI_API_KEY=...,DATABASE_URL=libsql://...,DATABASE_AUTH_TOKEN=...,IP_HASH_SALT=...
```

This uses the included `Dockerfile`, which builds with `NEXT_OUTPUT=standalone`.

---

## Architecture

```
src/
  app/
    page.tsx                  landing page (form, chips, Turnstile, progress UI)
    audit/[id]/page.tsx       shareable report (server-rendered)
    api/audit/route.ts        POST /api/audit
  lib/
    audit/
      schema.ts               zod schemas: ProviderAudit (strict JSON to Grok) + AuditReport (stored)
      scoring.ts              weighted points, overall score, grade, post-URL sanitising
      service.ts              pipeline: validate → 24h cache → rate limit → provider → persist → log
      handles.ts, errors.ts
    providers/
      types.ts                AuditDataProvider interface (mode: "qualitative" | "exact")
      grok.ts                 GrokXSearchProvider: Responses API + x_search + json_schema
      mock.ts                 MockAuditProvider (MOCK_AUDIT=true)
      apify.ts                ApifyDataProvider stub + computeExactMetrics()
    repositories/             AuditRepository interface + Drizzle implementation
    db/                       Drizzle schema + libSQL client (auto-migrates)
    security/                 IP hashing, DB-backed rate limit, Turnstile
drizzle/                      SQL migrations
```

**Request flow (`POST /api/audit`):**
1. Verify Turnstile, if enabled.
2. Normalise handles: strip `@` and x.com URLs, trim, validate, lowercase for the cache key.
3. Check the **24-hour cache** for the same `(target, competitor)` pair. On a hit, return that report id immediately. Cache hits are logged and don't count toward the rate limit.
4. Apply the **rate limit**: 5 uncached audits per IP-hash per hour, counted in the database so it works across serverless instances. Failed provider calls count too, because they cost credits.
5. Call the provider. Grok's output is parsed and validated with zod, and malformed output gets **one retry**. Private, suspended or not-found accounts return a 422 with a clear message.
6. Compute the overall score and grade on the server from the four category scores, so the model's arithmetic is never trusted. Drop any post URL that isn't a real `x.com/<handle>/status/<id>` link.
7. Save the report and log the request (`audit_requests`: handles, score, cached flag, status, IP hash, timestamp).

**Scoring:** Grok scores each category 0–100. Points equal score × weight, with weights of 25 / 30 / 25 / 20, and the overall score is the sum of the points.

### Seeing who's auditing themselves

```sql
SELECT target_handle, competitor_handle, overall_score, cached, status, datetime(created_at/1000,'unixepoch')
FROM audit_requests ORDER BY created_at DESC LIMIT 100;
```

Run it with `npm run db:studio` locally, or in the Turso shell (`turso db shell earlyedge-x-audit`).

### Swapping to Supabase/Postgres

All storage goes through `AuditRepository` (`src/lib/repositories/types.ts`). To switch:
1. Add a `SupabaseAuditRepository` (or a Drizzle `pg-core` schema with the same columns).
2. Return it from `getAuditRepository()`.

The UI, API and providers stay the same.

---

## Phase 2: exact metrics with `ApifyDataProvider`

Phase 1 is **qualitative**: Grok reads live X data through `x_search` and judges the content. Phase 2 adds **exact** tweet metrics with no UI or schema migration:

1. Implement `ApifyDataProvider.runAudit()` in `src/lib/providers/apify.ts`:
   - Run an Apify X scraper actor for both handles to get the profile and last N tweets, then map the results to `ScrapedProfile` / `ScrapedTweet`.
   - Throw `accountUnavailableError(...)` if an account is protected, suspended or missing.
   - Use `computeExactMetrics()` to get followers, posts per week, average likes, reposts, replies and views, engagement rate, and reply share.
   - Send the scraped tweets to Grok, without `x_search`, to write the qualitative sections, so the evidence cites real post URLs and the benchmark uses exact numbers.
   - Return `{ audit, exactMetrics, sources, model }`. The provider has `mode = "exact"`.
2. Set `AUDIT_PROVIDER=apify` and `APIFY_TOKEN`.

The stored `AuditReport` already has `metricsMode` and a nullable `exactMetrics` field. The report page renders `ExactMetricsPanel` only when `metricsMode === "exact"`, so Phase 1 reports keep rendering unchanged.
