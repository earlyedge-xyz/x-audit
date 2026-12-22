#!/usr/bin/env node
/**
 * End-to-end smoke test. Run against a server started with MOCK_AUDIT=true:
 *   MOCK_AUDIT=true MOCK_AUDIT_DELAY_MS=0 npm run build && npm start
 *   BASE_URL=http://localhost:3000 SMOKE_RATE_LIMIT=1 npm run smoke
 */
import { readFileSync } from "node:fs";

const BASE = (process.env.BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const run = Math.random().toString(36).slice(2, 8);
const ip = `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
let failures = 0;

function check(name, cond, detail = "") {
  console.log(`${cond ? "✓" : "✗"} ${name}${!cond && detail ? `\n    ${detail}` : ""}`);
  if (!cond) failures++;
}

async function audit(target, competitor, fwdIp = ip) {
  const res = await fetch(`${BASE}/api/audit`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Forwarded-For": fwdIp },
    body: JSON.stringify({ targetHandle: target, competitorHandle: competitor }),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

const home = await fetch(`${BASE}/`);
const homeHtml = await home.text();
const { cohorts } = JSON.parse(readFileSync(new URL("../data/audit-intelligence/cohorts.json", import.meta.url), "utf8"));
const featured = cohorts.flatMap((c) => c.peers).filter((p) => p.featured).map((p) => p.handle);
check("GET / → 200", home.status === 200, `got ${home.status}`);
check("landing has inputs and suggestion chips", homeHtml.includes("targetHandle") && featured.some((h) => homeHtml.includes(h)));

const bad = await audit("not a handle!!", "orca_so");
check("invalid handle → 400 INVALID_INPUT", bad.status === 400 && bad.body?.error?.code === "INVALID_INPUT", JSON.stringify(bad));

const same = await audit("@Same_Acct", "same_acct");
check("same handles → 400 SAME_HANDLE", same.status === 400 && same.body?.error?.code === "SAME_HANDLE", JSON.stringify(same));

async function waitFor(id, statuses, timeoutMs = 60_000) {
  const until = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < until) {
    const res = await fetch(`${BASE}/api/audit/${id}/status`);
    last = await res.json().catch(() => null);
    if (last && statuses.includes(last.status)) return last;
    await new Promise((r) => setTimeout(r, 500));
  }
  return last;
}

const target = `  @Smoke_${run} `;
const t0 = Date.now();
const first = await audit(target, "@OndoFinance");
check("fresh audit → 200 with id in under 3 s", first.status === 200 && typeof first.body?.id === "string" && first.body.cached === false && Date.now() - t0 < 3000, JSON.stringify(first));

const dup = await audit(`smoke_${run}`, "ondofinance");
check("double submit while running → same id", dup.status === 200 && dup.body?.id === first.body?.id, JSON.stringify(dup));

if (first.body?.id) {
  const id = first.body.id;
  const final = await waitFor(id, ["complete", "failed"]);
  check("status reaches complete", final?.status === "complete", JSON.stringify(final)?.slice(0, 300));
  const r = final?.report ?? {};
  check("measured lost reach present", r.measured && r.measured.lostReach != null, JSON.stringify(r.measured?.lostReach));
  check("analysis has ≥ 3 gaps", (r.analysis?.gaps?.length ?? 0) >= 3);
  check("overall score present", typeof r.overallScore === "number");
  check("5-pillar scores for both accounts", r.measured?.scores?.target?.pillars?.length === 5 && r.measured?.scores?.competitor?.pillars?.length === 5);
  check("score is the measured rubric", r.overallScore === r.measured?.scores?.target?.total, `${r.overallScore} vs ${r.measured?.scores?.target?.total}`);
  check("measured findings present", (r.measured?.findings?.length ?? 0) >= 1);
  check("no self-referential 'best quarter' finding", !JSON.stringify(r).includes("best quarter of posts"));

  const page = await fetch(`${BASE}/audit/${id}`);
  const html = await page.text();
  check("GET /audit/[id] → 200", page.status === 200, `got ${page.status}`);
  check("report shows handles", html.includes(`@Smoke_${run}`) && html.includes("@OndoFinance"));
  check('report shows "views missing" or "You lead"', html.includes("views missing") || html.includes("You lead"));
  for (const s of ["Reach Efficiency", "Affiliates &amp; Ecosystem", "Reply game breakdown", "Affiliated accounts", "Which formats earn views", "Spike dependency", "recommended target", "Where you stand", "Main issues", "numbers that stand out", "DefiLlama", "Your product is ahead of your posts", "Before", "Book a call", "Sample report", "Copy link", "View on X"]) {
    check(`report contains "${s}"`, html.includes(s));
  }

  // A finished report renders complete from the database: no loading placeholders, no duplicate bullet lists.
  for (const s of ["Reading your posts", "Rewriting your weakest posts", "Mapping topics", "Pulling both accounts"]) check(`reloaded report has no "${s}" placeholder`, !html.includes(s));
  check("no bullet-list duplicates of findings", !html.includes("• ") && !html.includes("Where you still leave reach on the table"));
  check('heading reads "@a vs @b" with spaces', /<\/a> <span[^>]*>vs<\/span> <a/.test(html));

  const second = await audit(`smoke_${run}`, "ondofinance");
  check("repeat (normalised) → cached, same id", second.status === 200 && second.body?.cached === true && second.body?.id === id, JSON.stringify(second));
}

const missing = await fetch(`${BASE}/audit/doesnotexist1`);
check("unknown audit → 404", missing.status === 404, `got ${missing.status}`);

const susp = await audit("suspended_test", `rival_${run}`);
const suspFinal = susp.body?.id ? await waitFor(susp.body.id, ["complete", "failed"]) : null;
check("suspended account → failed with a message", suspFinal?.status === "failed" && /suspended/.test(suspFinal?.stageError ?? ""), JSON.stringify(suspFinal)?.slice(0, 300));
const suspPage = susp.body?.id ? await (await fetch(`${BASE}/audit/${susp.body.id}`)).text() : "";
check("failed report page offers another handle", suspPage.includes("Try another handle"));

const summary = (auth) => fetch(`${BASE}/api/internal/audit-summary`, { headers: auth ? { Authorization: auth } : {} });
const token = process.env.INTERNAL_BENCHMARK_TOKEN; // set to the server's value to check the full response
if (token) {
  check("audit summary without a token → 401", (await summary()).status === 401);
  const res = await summary(`Bearer ${token}`);
  const body = await res.json().catch(() => null);
  check("audit summary lists this run's audit", res.status === 200 && body?.windowDays === 7 && body.recentPairs?.some((p) => p.targetHandle === `smoke_${run}`), JSON.stringify(body)?.slice(0, 300));
} else {
  check("audit summary is closed without a token", [401, 503].includes((await summary()).status));
}

if (process.env.SMOKE_RATE_LIMIT === "1") {
  const rlIp = `172.16.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const statuses = [];
  const ids = [];
  for (let i = 0; i < 6; i++) {
    const res = await audit(`rl_${run}_${i}`, "solana", rlIp);
    statuses.push(res.status);
    ids.push(res.body?.id);
  }
  if (ids[0]) await waitFor(ids[0], ["complete", "failed"]);
  check("rate limit: 5 uncached OK then 429", statuses.slice(0, 5).every((s) => s === 200) && statuses[5] === 429, statuses.join(","));
  const cachedAfter = await audit(`rl_${run}_0`, "solana", rlIp);
  check("rate limit: cache hits still served", cachedAfter.status === 200 && cachedAfter.body?.cached === true, JSON.stringify(cachedAfter));
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke checks passed");
process.exit(failures ? 1 : 0);
