# EarlyEdge X Audit v2: measured, personal, dynamic — design

Status: draft for approval · 2026-12-20 · builder check done

## Intent and why

The audit is EarlyEdge's lead magnet. A crypto/RWA founder enters their X handle and a
competitor's and gets a shareable report. v1 works end to end, but its content comes from a
language model reading X, so the numbers are sampled or unverifiable, and the report reads
like a template.

v2 should make a founder:

1. **understand every real gap** in how their X account performs, shown with their own posts;
2. **feel the cost of not fixing those gaps**, as a credible, measured number;
3. **see where they stand** against similar projects in their category and on their chain;
4. experience a report that feels **personal and dynamic**, not a static template.

The commercial goal behind it: urgency that leads to "Book a call" with EarlyEdge
(`NEXT_PUBLIC_CTA_URL`).

## Goals

- **Measured data** for every number shown: views, likes, replies, reposts and posting rhythm
  from a scraping source (Apify), not from the model.
- **Cost headline: lost reach in views per month**, against the top quarter of the account's
  peer group, with the maths visible.
- **Peer positioning**: rank within chain + category peers (e.g. "4th of 9 Solana lending &
  credit projects for median views per post").
- **Personal sections built from the founder's own posts**:
  - views chart (last 30 days, every own post as a point, theirs vs competitor, best/worst labelled);
  - before/after rewrites of their 3 weakest real posts, next to the competitor/peer post that beat it;
  - topic map: topics each account posts about, and topics the competitor/peers own that they don't.
- **Interactive**:
  - what-if sliders (posts per week, replies per day) that recompute lost reach live;
  - expandable gaps that show the actual posts behind each gap;
  - switch competitor without starting over.
- **Fast first paint**: the report opens with profile, numbers, chart, cost and sliders within
  ~10–15 s; the model's analysis fills in when ready (~1 min).

## Non-goals (this round)

- Re-audit in 14 days with email capture, and score history ("Over time"): wanted later, not now.
- A dollar conversion of lost reach (user chose views only).
- User accounts / login, paid tiers, a public leaderboard page (the peer data makes one possible later).
- Official X API.

## Anti-goals (failure even if it "works")

- **Any number that looks invented.** Every figure must come from measured data, show its
  basis, and name the peer accounts behind a benchmark. If data is missing, hide the section;
  never estimate silently.
- **Model-written facts.** Bios, follower counts, post text and metrics never come from the
  model's memory. The model only interprets measured posts it is given.
- **A report that insults a strong account.** If the founder already leads their peers, say so
  plainly and move the cost to their weakest areas instead of inventing a loss.
- **Long blank waits.** Nothing should sit on a progress screen for minutes.

## Constraints

- Vercel Hobby: serverless functions cap at 300 s (`maxDuration` 300 already set on
  `/api/audit`); scheduled jobs (cron) run at most once a day.
- Database: Turso (libSQL) via Drizzle, behind the repository layer (`src/lib/repositories`).
  Migrations run at runtime from `./drizzle`.
- Budget: Apify **Free plan, $5/month** to start (no card). xquik actor
  `xquik/x-tweet-scraper` costs $0.00015 per delivered row plus small platform usage.
  Test run (2026-12-20): 69 posts for 2 accounts, ~5 s, $0.011. One audit ≈ $0.02; weekly peer
  refresh for ~100 accounts ≈ $2/month. When credit runs out, Apify pauses until next month.
- xAI Grok stays the analysis engine (`XAI_API_KEY`, model `grok-4.7`, low reasoning effort).
- Keep: 24 h cache per handle pair, 5 uncached audits per IP per hour, lead logging,
  `MOCK_AUDIT=true` sample mode with its banner, the 4 weighted categories and score/grade,
  Turnstile option, existing report URL `/audit/[id]`. Old (v1) reports must still render.
- Scraping X is a grey area under X's terms; acceptable for the MVP, noted for later.

## Approaches considered

**A. Numbers first, analysis streams in after — chosen.** Stage 1 fetches measured posts via
Apify, computes metrics, peer rank and lost reach, saves the audit and opens the report.
Stage 2 hands those measured posts to Grok (no live X search) for gaps, rewrites, topic map
and verdicts; the page fills those sections in. Peer list refreshed weekly by cron. Chosen
because it gives a fast first paint, grounds the model in real posts (fixing v1's wrong bios,
skipped searches and timeouts), and adds no vendor beyond Apify.

**B. One long request (as v1) with more in it.** Simpler, but 2+ min of waiting, risks the
300 s limit, nothing shows early.

**C. Separate background-job service (e.g. Inngest/QStash).** Most robust at volume, but adds
a vendor and account; overkill for the MVP.

Peer source: **curated list + automatic fallback** (chosen over curated-only or auto-only).
Cost baseline: **top quarter of peers** (chosen over competitor-only or peer median).
Data source: **Apify xquik** (chosen over official X API, too expensive, and Grok-only,
unreliable numbers).

## Decided parts of the how

### Data from Apify

- Actor `xquik/x-tweet-scraper`, called via Apify API with `APIFY_TOKEN` (new Vercel env var).
  Run synchronously and read dataset items (`run-sync-get-dataset-items`).
- Input for an audit: `twitterHandles: [target, competitor]`, `mode: "profileTweets"`,
  `since: <today − 30 days>`, `queryType: "Latest"`, own posts only (exclude reposts via
  `tweetTypes`, verify the exact shape against the actor's input schema), a per-target cap high
  enough for 30 days (start 150), and the actor's maximum-cost setting as a hard spend cap.
- Replies: fetch the account's replies too (mode `profileReplies` or the profile
  `/with_replies` option), capped (start 100), to measure replies per day and reply views for
  the replies slider.
- Fields used per post: `id`, `url`, `text`, `createdAt`, `viewCount`, `likeCount`,
  `replyCount`, `retweetCount`, `quoteCount`, `bookmarkCount`, reply/quote flags. Profile:
  follower count, bio, display name, avatar (author object or flat `authorFollowers` /
  `authorDescription`; confirm which in a real API response).
- **Reposts never count** toward an account's reach (a repost shows the original's views).
- Verified in the test: `viewCount` matches x.com (7,936 vs 7,937 on the same post).

### Metrics (pure functions, unit-tested)

Per account, over the last 30 days of own posts (not replies):
`posts30d`, `postsPerWeek`, `medianViews`, `p25/p75Views`, best and worst post,
`medianLikes`, engagement per view, `replies30d`, `repliesPerDay`, `medianReplyViews`,
`repostShare` (reposts ÷ all posts, from the unfiltered count if cheaply available).

### Peers

- New table `tracked_accounts`: handle, display name, chain (e.g. solana, ethereum, base,
  multichain), category (e.g. lending-credit, dex, rwa, perps, lst, infra, stablecoin,
  wallet), `curated` flag, active flag.
- New table `account_snapshots`: handle, fetched_at, computed metrics JSON, posts JSON
  (trimmed), source (`audit` | `peer-refresh`). Latest snapshot per handle is reused for 24 h,
  which also makes switching competitor cheap.
- Seed list: ~100 accounts drafted by the builder across the chains/categories EarlyEdge's
  clients are in, as a seed file loaded at launch (user reviews afterwards, not a blocker).
- Weekly refresh: a Vercel cron route (`vercel.json`, weekly schedule) runs one Apify call for
  all active tracked accounts (~30 own posts each) and writes snapshots. Protected by
  `CRON_SECRET`.
- Classifying the audited account (chain + category): if it is on the tracked list, use that;
  otherwise a quick Grok call with no search, given the bio and recent post text from Apify,
  returns chain + category from the fixed list (stage 1, low effort).
- Peer group = **curated, active** tracked accounts with the same chain + category
  (fallback: same category on any chain, labelled as such).
- *(Builder-check call)* Benchmark peers: the top-quarter benchmark needs at least 3 curated
  peers. With 3–4 it is shown with "based on N peers". With fewer than 3, stage 1 uses the
  competitor as a clearly labelled temporary benchmark, and the cost section updates in place
  if stage 2 adds peers.
- *(Builder-check call)* Auto-discovered peers: when there are fewer than 5 curated peers,
  stage 2 asks Grok for up to 5 similar handles and fetches them via Apify. They are stored as
  `curated = false, active = false`: shown in that report's peer table as "suggested peers",
  never used in other founders' benchmarks, and never part of the weekly refresh until the
  user approves them (a simple list in the README/SQL is enough for now). Audited targets and
  competitors get snapshots but are not added as peers.

### Lost reach (the cost headline)

- Benchmark = 75th percentile of peers' `medianViews` (peers = the peer group; competitor
  shown alongside but not part of the percentile unless it is in the group).
- `lostReachPerMonth = max(0, benchmark − target.medianViews) × target.posts30d`.
- Shown with its maths: "Leaders in Solana lending & credit get ~19K views per post (top
  quarter of 9 accounts: @a, @b, …). You get 6.7K. × 29 posts this month ≈ 360K views missing."
- If ≤ 0 ("leading" state): headline says they lead their peers on views per post, and the
  cost section shifts to their weakest areas: the gap between median and best post, reposts
  crowding out own posts, reply volume vs peers.
- *(Builder-check call)* Gaps come from a **fixed list of measurable gap types**, each with a
  computed size, so their ranking is measured, not model-judged:
  - hook quality: median vs their own top-quarter post views;
  - cadence: own posts per week vs peer median;
  - replies: replies per day vs peer median;
  - repost crowding: share of reposts vs own posts;
  - narrative/topic gap: topics peers/competitor own that drive their top posts (sized by the
    views of those peer posts).
  The size of each measurable gap sets high / medium / low. Grok picks which types apply,
  writes the explanation and fix, and cites post IDs from the given set; it may add up to 2
  "observations" outside the list, shown without a severity or loss share.

### What-if sliders (client-side, no new fetch)

- Posts per week: projected monthly reach = postsPerWeek × 4.3 × medianViews (and at the
  benchmark median for the "if you closed the hook gap" line).
- Replies per day: projected extra reach = repliesPerDay × 30 × medianReplyViews.
- Show the delta vs today in views/month. Formulas visible on hover/expand.

### Flow and the waiting experience

*(User handed this to the builder's judgement: "whatever gives the best experience for the
intended objective". Design call below.)*

The founder never sits on a separate progress screen. They land on their report page within
~1–2 s and watch it **build itself from their own data**, so the wait is already the audit.

1. `POST /api/audit` does only the fast checks synchronously: validate handles, cache check
   (pair, 24 h, pipeline version), rate limit, monthly budget check. It creates the audit row
   with `status: "fetching"` and responds `{ id }`. The form redirects to `/audit/[id]`.
2. The rest runs after the response via Next.js `after()` (same function, 300 s cap), writing
   progress to the audit row as each phase finishes:
   - `fetching` → Apify pull (reusing snapshots < 24 h old), profiles saved;
   - `measured` → metrics, chart data, classification, peer rank, lost reach saved;
   - `analyzing` → Grok (no `x_search`) receives the measured posts of both accounts (+ top
     peer posts) and returns category scores + verdicts, gaps (citing post IDs from the given
     set only), rewrites, topic map, quick wins, summary. Validated with zod; unknown post IDs
     dropped;
   - `complete`, or `failed` with a reason.
3. `/audit/[id]` renders whatever exists and polls `GET /api/audit/[id]/status` every ~2–3 s:
   - while `fetching`: profile cards fill in first, then their real posts appear as cards
     ("Reading your last 30 days on X: 29 posts found"), with a short live line naming the
     step in progress;
   - at `measured`: the cost headline, sliders, views chart and peer table appear (target:
     within ~10–15 s of submitting);
   - while `analyzing`: analysis sections show labelled placeholders ("Finding your gaps…"),
     while their best and worst posts are already highlighted to look at;
   - at `complete`: gaps, rewrites, topic map, score and grade appear.
4. Errors surface on the report page: a private/suspended/not-found account shows the clean
   message with a "try another handle" form; `failed` during analysis keeps the measured
   sections up and offers a retry of the analysis only.
5. Stuck rows (still `fetching`/`analyzing` after 5 minutes) are shown as failed with retry.
6. Score and grade appear at `complete` (they depend on category scores).
7. Cache hits redirect straight to the finished report.

### Report page sections (order)

1. Header: handles, summary (when ready), score/grade (when ready), peer rank badge.
2. Cost: lost reach headline + maths + sliders.
3. Views chart: theirs vs competitor, best/worst labelled; peer top-quarter line.
4. Where you stand: peer table (named peers, median views, posts/week), their rank.
5. Gaps (expandable): each opens to the real posts behind it (rendered as post cards with
   text, date, metrics and a "View on X" link).
6. Before/after rewrites of their 3 weakest posts.
7. Topic map.
8. Category breakdown, benchmark vs competitor, 14-day quick wins (existing, fed real data).
9. Switch competitor input; sticky "Book a call" CTA; copy link.

### Switch competitor

On the report page, a handle input starts a new audit for (same target, new competitor):
target snapshot reused, only the new competitor fetched, Grok re-runs. Goes to the new
report URL. Counts toward the rate limit unless that pair is cached.

### Failure and budget behaviour

- *(User decision)* **Stay on the Apify free plan with a monthly audit cap that always keeps
  credit back for the peer refresh.**
  - Track Apify spend per calendar month in the database (new table `apify_usage`: month,
    purpose `audit` | `peer-refresh` | `peer-discovery`, rows, cost USD from the run's reported
    cost, or rows × $0.00015 + platform estimate when absent).
  - Budget (env-configurable): `APIFY_MONTHLY_BUDGET_USD` = 5, `APIFY_REFRESH_RESERVE_USD` = 2.
    Audits and peer discovery may spend up to budget − reserve − actual refresh spend so far;
    the weekly refresh may always use the reserve.
  - Before each Apify call, check the remaining budget for that purpose. Every run sets the
    actor's maximum cost per run as a hard cap.
  - Keep fetches lean: own posts capped at 100 per account, replies at 50, 30-day window.
  - When the audit budget is used up: audits fall back to the Grok-only report below until
    the month resets.
- Apify unavailable or out of credit: fall back to a Grok-only report (v1 behaviour) with
  measured sections hidden and a note that live metrics are temporarily unavailable.
- Account private/suspended/not found (from Apify): the existing clean error.
- Cache key includes a provider/pipeline version so v2 never serves v1 reports.

### Reports and compatibility

- Report schema v2 stored in `report_json` with `schemaVersion: 2`; the page renders v1
  reports with the existing layout.
- Mock mode produces a full v2 sample (with the sample banner) for local dev and the smoke test.

## Left to the builder

- Chart implementation (hand-built SVG vs a small chart library), post-card styling, exact
  slider UI, topic-map visual form (chips/columns vs a simple matrix).
- Exact Apify input shape for excluding reposts and fetching replies, per the actor's schema.
- Peer seed list contents. *(User decision)* The builder drafts ~100 accounts and **loads
  them at launch without waiting for review**; the user corrects later. The builder verifies
  each handle exists and is active (via the first refresh) and drops dead ones.
- Prompt wording for stage 2 and the classifier.
- Test strategy details (unit tests for metrics, lost reach and peer rank; smoke test in mock mode).
