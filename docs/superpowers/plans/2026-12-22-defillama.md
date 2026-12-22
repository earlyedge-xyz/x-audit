# DefiLlama fundamentals in audits

Permission: DefiLlama agreed (via the founder) to this use. Terms we offered and must keep:
credit "Data: DefiLlama" with a link on every report that uses their data; fetch about once
a week, never per page view; cache in our database.

## Goal

1. Show "fundamentals vs attention": among a project's peers that DefiLlama tracks, its rank
   by TVL against its rank by median X views per post. Shown as a main issue when attention
   lags fundamentals by 2+ places.
2. Classify audited projects we don't track from their DefiLlama category before asking Grok.
3. TVL column in the peer table.

## Rules

- Attribution: every DefiLlama-derived value renders inside a component that also renders
  the credit; reports record `source: "defillama"` and `fetchedAt`; footer lists the source.
  Tests render each component and assert the credit; smoke asserts it on the page.
- Identity: DefiLlama's X handle field is sometimes stale (e.g. Kamino → "Kamino").
  Link a handle to a project only via (a) a checked id in peers.seed.json (`defillamaId`,
  verified by website), or (b) exact handle match on the project AND the names agree.
  No match → no DefiLlama data in the report.
- Only DeFi categories (lending, DEX, perps, staking, stablecoin, yield, RWA) and TVL ≥ $100K.
- No DefiLlama data in the repo: tests use made-up fixtures.
- Fetch: GET api.llama.fi/protocols and /lite/protocols2 once a week from the cron, skipped
  if the last fetch is < 6 days old. Failure never breaks the peer refresh.

## Steps (test first)

1. categories.ts: DefiLlama category → ours; chain TVLs → our chain.
2. aggregate.ts: protocols + parents → projects (TVL summed per parent, category of the
   biggest child, per-chain TVL), keeping curated child ids.
3. match.ts: name agreement + curated id lookup.
4. DB table `defillama_projects` + repository methods (+ memory repo).
5. refresh.ts + client.ts, wired into /api/cron/refresh-peers.
6. resolve.ts + fundamentals.ts; measure computes `measured.fundamentals`.
7. classify.ts uses DefiLlama before the model (source "defillama").
8. UI: DefiLlamaCredit, FundamentalsCard (main issues), TVL column, footer sources.
9. Mock sample data, smoke check, README.
