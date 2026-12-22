# EarlyEdge X Audit

A free, ungated lead magnet for [EarlyEdge](https://earlyedge.xyz). A founder enters their X handle and a competitor's, and gets a shareable audit that builds itself live from their own posts: measured views per post, lost reach against the top quarter of similar projects, a peer ranking, a views chart, what-if sliders (starting at a recommended target), measured failure modes plus the gaps behind them, a reply-game breakdown, affiliated accounts, format ROI and spike dependency, before/after rewrites, a topic map, a 0–100 score for both accounts and 14-day quick wins.

**Stack:** Next.js 15.5 (App Router) · TypeScript · Tailwind CSS v4 · SQLite via libSQL + Drizzle ORM · zod · Vitest · Apify (`xquik/x-tweet-scraper`) for measured post data · xAI Grok Responses API for analysis.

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
npm run validate:intelligence
npm run typecheck
npm run lint
npm test
npm run build
# end-to-end (mock) against a running server:
MOCK_AUDIT=true MOCK_AUDIT_DELAY_MS=0 npm start &
BASE_URL=http://localhost:3000 SMOKE_RATE_LIMIT=1 npm run smoke
```

GitHub Actions (`.github/workflows/ci.yml`) runs all of these on every push.

---

## Environment variables

| Variable | Required | Description |
|---|---|---|
| `XAI_API_KEY` | yes (unless mock) | xAI API key from console.x.ai |
| `XAI_MODEL` | no | Defaults to `grok-4.7` |
| `XAI_BASE_URL` | no | Defaults to `https://api.x.ai/v1` |
| `AUDIT_LOOKBACK_DAYS` | no | Days of posts to review (default 30) |
| `MOCK_AUDIT` | no | `true` returns a realistic sample report and makes no xAI calls |
| `MOCK_AUDIT_DELAY_MS` | no | Fake latency per phase in mock mode (default 1500) |
| `DATABASE_URL` | prod: yes | `file:./data/earlyedge.db` locally; `libsql://…turso.io` in production |
| `DATABASE_AUTH_TOKEN` | with Turso | Turso database token |
| `TURSO_DATABASE_URL` / `TURSO_AUTH_TOKEN` | alt. | Set automatically by the Vercel Turso integration; used if `DATABASE_*` are absent |
| `RATE_LIMIT_PER_HOUR` | no | Uncached audits per IP per hour (default 5) |
| `IP_HASH_SALT` | prod: yes | Salt for hashing IPs before storage |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` / `TURNSTILE_SECRET_KEY` | no | Turnstile turns on only when **both** are set |
| `NEXT_PUBLIC_CTA_URL` | no | "Book a call" link (default `https://earlyedge.xyz`) |
| `NEXT_PUBLIC_SITE_URL` | no | Absolute URL, used for metadata |
| `APIFY_TOKEN` | yes (unless mock) | Apify API token (Apify Console → Settings → API & Integrations). Without it, audits fall back to the Grok-only report. |
| `CRON_SECRET` | yes | Protects `/api/cron/refresh-peers`. Vercel sends it automatically to cron jobs. |
| `INTERNAL_BENCHMARK_TOKEN` | for the bot | Protects `GET /api/internal/audit-summary` (off, 503, when unset) |
| `APIFY_MONTHLY_BUDGET_USD` | no | Monthly Apify spend cap (default 5, the free plan) |
| `APIFY_REFRESH_RESERVE_USD` | no | Part of the budget kept back for the peer refresh (default 2) |
| `APIFY_REPLIES_MODE` | no | Actor mode used to fetch replies (default `profileReplies`) |
| `APIFY_ACTOR_ID` | no | Defaults to `xquik~x-tweet-scraper` |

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

## Architecture (v2: measured pipeline)

```
src/
  app/
    page.tsx                          landing page
    audit/[id]/page.tsx               report: v1 layout for old reports, LiveReport for v2
    api/audit/route.ts                POST: fast checks, create row, run pipeline in after()
    api/audit/[id]/status/route.ts    GET: polled by the live page
    api/audit/[id]/retry/route.ts     POST: re-run only the analysis of a failed audit
    api/cron/refresh-peers/route.ts   daily cron: DefiLlama (weekly) + peer refresh (vercel.json)
  components/v2/                      live report sections (chart, sliders, gaps, rewrites, topic map…)
  lib/
    intelligence/                     schemas + loader for data/audit-intelligence (peers, affiliates, hooks, calibration)
    metrics/                          pure maths: per-account metrics, benchmark, lost reach, rank, gap sizes, projections
    apify/                            Apify client, item normaliser, monthly budget
    peers/                            taxonomy, peer list sync, classifier, peer selection, refresh
    audit/v2/                         report schema, measure, analyse (Grok, no search), pipeline, sample data
    providers/                        v1 Grok x_search provider (used as the fallback) + v1 mock
    repositories/                     AuditRepository interface + Drizzle implementation
```

**Flow:**
1. `POST /api/audit` validates handles, checks the 24 h cache (complete v2 reports only), returns the id of a matching audit already running (double submits), applies the rate limit (5 uncached per IP per hour), creates the row with `status: fetching` and responds in about a second. The form redirects straight to the report.
2. In `after()`: Apify pulls 30 days of own posts (max 100) and replies (max 50) for both accounts, reusing audit snapshots under 24 h old. Reposts are counted, never used for reach. Metrics, classification (chain + category), peer group, benchmark, lost reach, rank and gap sizes are computed and saved (`measured`). In parallel, up to 3 affiliated accounts (`affiliates.json`, then the X affiliate label, then @handles in the bio) are fetched in one small Apify run to see whether they repost or quote the account. Both accounts are scored out of 100 and measured findings are computed (see Scoring).
3. Grok receives only those measured posts (no X search), plus the score and findings, and returns the gaps the numbers can't show (hooks, topics, rhythm), rewrites, topics and quick wins. It doesn't score. Post ids it cites that weren't in the data are dropped. The finished report is saved, so reopening it renders straight from the database. Status becomes `complete`.

### Scoring

`src/lib/score/pillars.ts` does the maths; every weight, cutoff and tier is in `data/audit-intelligence/calibration.json` (the numbers below are its initial values). 5 pillars of 20 points, every measure follower-normalised. Tiers: 0–39 Weak, 40–59 Developing, 60–74 Competitive, 75–89 Strong, 90–100 Elite.

- **Reach Efficiency:** median views ÷ followers (14) and spike dependency, the share of 30-day views from the top 2 posts (6; full at ≤25%, 0 at ≥65%).
- **Engagement & Conviction:** (likes + replies + reposts) ÷ views (12) and replies per 1K views (8).
- **Content & Format Mix:** originals vs reposts (8; penalised past 25% reposts), hook pass rate (6) and format ROI, the best format's median views vs the overall median (6).
- **Reply Game:** replies per day (8), median reply views vs median post views (6) and the share of replies in other accounts' conversations (6).
- **Affiliates & Ecosystem:** active affiliates (6), affiliates that reposted or quoted the account (10) and their combined followers vs the account's (4). None found or not checked: 4/20 and the flag "No active affiliate/founder amplification detected".

Findings (`src/lib/score/findings.ts`) are measured failure modes: repost bloat (>25%), spike dependency (>45%), low reach per follower (below the peer median), weak reply discovery and underused winning formats. When the competitor posted fewer than 5 times in 30 days, the 3 headline comparisons use the peer top quarter instead (the competitor's numbers are still shown).
4. The report page polls `/api/audit/[id]/status` every 2.5 s and fills in sections as they arrive. Rows stuck for 5 minutes show as failed. A failed analysis keeps the measured sections and offers a retry.
5. If Apify is unavailable or the monthly audit budget is used up, the v1 Grok `x_search` report is produced instead and labelled.

**Lost reach** = max(0, benchmark − your median views per post) × your posts in the last 30 days. Benchmark = 75th percentile of curated peers' median views (needs 3 peers; with 3–4 it says "based on N peers"; with fewer, the competitor stands in and is labelled).

**Apify budget:** spend is logged per month in `apify_usage`. Audits and peer discovery stop at budget − refresh reserve; the peer refresh may use the whole budget. Every run sets `maxTotalChargeUsd`.

### Peers

The peer list (`data/audit-intelligence/cohorts.json`, ~100 projects by chain and category, kept fresh by weekly bot PRs) is synced to `tracked_accounts` by every cron run: new peers are added, chain/category/name follow the file, and peers removed from it are retired. The cron runs daily and refreshes accounts whose data is over 6 days old, 8 per Apify run and 3 runs at once (the scraper takes ~7 s per account and a run is cut off at ~85 s). An account is deactivated only if Apify says it is missing or it returns nothing when fetched on its own; the result is logged as `[cron/refresh-peers]` in Vercel logs (`deactivated` lists them, usually renamed handles). Review the list:

```sql
SELECT handle, chain, category, curated, active, source FROM tracked_accounts ORDER BY chain, category, handle;
```

Fix a tag or drop an account in `cohorts.json` (tags edited in SQL are overwritten by the next cron run). To switch one off right away: `UPDATE tracked_accounts SET active = 0 WHERE handle = '...';` (the sync never turns it back on).

Peers suggested by Grok (when a group has fewer than 5) are stored as `source = 'discovered', curated = 0, active = 0`. They appear only in that founder's report. To approve one so it counts for everyone and joins the peer refresh, add it to `cohorts.json`, or use SQL:

```sql
SELECT handle, chain, category, datetime(added_at/1000,'unixepoch') FROM tracked_accounts WHERE source = 'discovered' AND curated = 0;
UPDATE tracked_accounts SET curated = 1, active = 1 WHERE handle = 'somehandle';
```

Run the refresh by hand (e.g. right after deploying):

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://x-audit-phi.vercel.app/api/cron/refresh-peers
```

Apify spend this month: `SELECT purpose, SUM(cost_usd), SUM(rows) FROM apify_usage WHERE month = strftime('%Y-%m','now') GROUP BY purpose;`

### DefiLlama data (used with permission)

Reports compare a project's TVL rank with its X reach rank ("fundamentals vs attention"), and projects we don't track are put in a peer group by their DefiLlama category. DefiLlama agreed to this use on these terms, which the code must keep:

- **Credit every use.** Anything derived from DefiLlama (TVL, ranks, categories) is rendered by the components in `src/components/v2/DefiLlama.tsx`, which always show "Data: DefiLlama" with a link, and the report footer names DefiLlama whenever a report used its data. Tests in `DefiLlama.test.tsx` and the smoke test fail if the credit is missing. Don't pass DefiLlama numbers to the AI analysis: its text is shown without a credit.
- **Fetch about once a week.** Only the cron calls DefiLlama (`src/lib/defillama/refresh.ts`, skipped if the last fetch is under 6 days old). Audits read the cached copy in `defillama_projects`, never the API.
- **No DefiLlama data in this repo.** Tests use made-up fixtures.

Linking an X account to a DefiLlama project: peer-list accounts use the website-checked `defillamaId` in `cohorts.json` (DefiLlama's own handle field is sometimes stale, e.g. Kamino). Other accounts need an exact handle match, agreeing names, a DeFi category and TVL ≥ $100K; otherwise the report shows no DefiLlama data. When adding a DeFi project to `cohorts.json`, add its `defillamaId` (the `parent#…` id or protocol id from `api.llama.fi/protocols`), checked against its website.

```sql
SELECT COUNT(*), datetime(MAX(fetched_at)/1000,'unixepoch') FROM defillama_projects;
```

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
