#!/usr/bin/env node
/**
 * End-to-end smoke test. Run against a server started with MOCK_AUDIT=true:
 *   MOCK_AUDIT=true MOCK_AUDIT_DELAY_MS=0 npm run build && npm start
 *   BASE_URL=http://localhost:3000 SMOKE_RATE_LIMIT=1 npm run smoke
 */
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
check("GET / → 200", home.status === 200, `got ${home.status}`);
check("landing has inputs and suggestion chips", homeHtml.includes("targetHandle") && homeHtml.includes("@pendle_fi"));

const bad = await audit("not a handle!!", "orca_so");
check("invalid handle → 400 INVALID_INPUT", bad.status === 400 && bad.body?.error?.code === "INVALID_INPUT", JSON.stringify(bad));

const same = await audit("@Same_Acct", "same_acct");
check("same handles → 400 SAME_HANDLE", same.status === 400 && same.body?.error?.code === "SAME_HANDLE", JSON.stringify(same));

const target = `  @Smoke_${run} `;
const first = await audit(target, "@OndoFinance");
check("fresh audit → 200 with id", first.status === 200 && typeof first.body?.id === "string" && first.body.cached === false, JSON.stringify(first));

const second = await audit(`smoke_${run}`, "ondofinance");
check("repeat (normalised) → cached, same id", second.status === 200 && second.body?.cached === true && second.body?.id === first.body?.id, JSON.stringify(second));

if (first.body?.id) {
  const page = await fetch(`${BASE}/audit/${first.body.id}`);
  const html = await page.text();
  check("GET /audit/[id] → 200", page.status === 200, `got ${page.status}`);
  check("report shows handles", html.includes(`@Smoke_${run}`) && html.includes("@OndoFinance"));
  for (const s of ["Where your points went", "What&#x27;s hurting you", "You vs @OndoFinance", "14-day quick wins", "Book a call", "Copy link", "View post on X"]) {
    check(`report contains "${s}"`, html.includes(s));
  }
}

const missing = await fetch(`${BASE}/audit/doesnotexist1`);
check("unknown audit → 404", missing.status === 404, `got ${missing.status}`);

const susp = await audit("suspended_test", `rival_${run}`);
check("suspended account → 422 ACCOUNT_UNAVAILABLE", susp.status === 422 && susp.body?.error?.code === "ACCOUNT_UNAVAILABLE", JSON.stringify(susp));

if (process.env.SMOKE_RATE_LIMIT === "1") {
  const rlIp = `172.16.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await audit(`rl_${run}_${i}`, "solana", rlIp)).status);
  check("rate limit: 5 uncached OK then 429", statuses.slice(0, 5).every((s) => s === 200) && statuses[5] === 429, statuses.join(","));
  const cachedAfter = await audit(`rl_${run}_0`, "solana", rlIp);
  check("rate limit: cache hits still served", cachedAfter.status === 200 && cachedAfter.body?.cached === true, JSON.stringify(cachedAfter));
}

console.log(failures ? `\n${failures} check(s) failed` : "\nAll smoke checks passed");
process.exit(failures ? 1 : 0);
