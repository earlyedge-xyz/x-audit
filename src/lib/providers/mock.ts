import { accountUnavailableError } from "@/lib/audit/errors";
import { ProviderAuditSchema, type ProviderAudit } from "@/lib/audit/schema";
import type { AuditDataProvider, AuditRequestInput, ProviderResult } from "./types";

/** Deterministic small hash so the same pair always yields the same mock scores. */
function seed(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/** Handles that simulate unavailable accounts in mock mode (for testing error UX). */
const MOCK_UNAVAILABLE: Record<string, "private" | "suspended" | "not_found"> = {
  private_test: "private",
  suspended_test: "suspended",
  notfound_test: "not_found",
};

export function buildMockAudit(target: string, competitor: string): ProviderAudit {
  const s = seed(`${target.toLowerCase()}|${competitor.toLowerCase()}`);
  const jitter = (base: number, i: number) => Math.max(20, Math.min(92, base + (((s >> (i * 3)) % 15) - 7)));
  const post = (n: number) => `https://x.com/${target}/status/18${String(s).padStart(10, "0").slice(0, 10)}${n}`;

  const audit: ProviderAudit = {
    target: {
      handle: target,
      displayName: target.replace(/_/g, " "),
      bio: "Building the future of onchain finance 🚀 | Backed by top VCs | DMs open",
      status: MOCK_UNAVAILABLE[target.toLowerCase()] ?? "active",
      followersApprox: "~18K",
      postingPattern: "~1 post/day, bursts around launches, few replies",
    },
    competitor: {
      handle: competitor,
      displayName: competitor.replace(/_/g, " "),
      bio: "The fastest way to earn yield on tokenized treasuries. $1.2B TVL. Audited by OtterSec.",
      status: MOCK_UNAVAILABLE[competitor.toLowerCase()] ?? "active",
      followersApprox: "~240K",
      postingPattern: "3–5 posts/day, daily threads, heavy reply-guy engagement with ecosystem accounts",
    },
    summary: `@${target} sounds like every other protocol; @${competitor} sells a specific outcome with proof. Close that gap and your hooks will start working.`,
    categories: [
      {
        key: "positioning",
        score: jitter(52, 1),
        verdict: "Bio says 'building the future of onchain finance' — it names no product, user or outcome. Pinned post is a 4-month-old launch graphic.",
      },
      {
        key: "hooks",
        score: jitter(58, 2),
        verdict: "First lines lead with 'Excited to announce' or 'GM'. The data-led posts that do work are buried below the fold.",
      },
      {
        key: "narrativeGap",
        score: jitter(44, 3),
        verdict: `@${competitor} owns 'real yield from real assets' with weekly TVL and yield receipts. You have no recurring narrative.`,
      },
      {
        key: "cadence",
        score: jitter(63, 4),
        verdict: "Posting is steady but almost entirely broadcast — under 10% replies, and almost no quote-posts of partners or KOLs.",
      },
    ],
    issues: [
      {
        title: "Your bio could belong to any of 500 protocols",
        evidence: `Bio reads "Building the future of onchain finance 🚀". Compare @${competitor}: "The fastest way to earn yield on tokenized treasuries. $1.2B TVL." A visitor can't tell what you do in 3 seconds.`,
        postUrl: null,
        fix: "Rewrite as [what] for [who] + one proof point. e.g. 'Permissionless credit vaults for DAOs. $40M originated, 0 defaults.' Pin a 5-post thread that explains the product.",
        severity: "high",
      },
      {
        title: "Announcements open with throat-clearing, not the hook",
        evidence: `Recent post: "We're excited to announce our partnership with…" — the actual news (a new chain integration with $5M incentives) only appears in line 3.`,
        postUrl: post(1),
        fix: "Lead with the outcome and number: '$5M in incentives just went live on Base. Here's how to claim yours 🧵'. Ban 'excited to announce' from your drafts.",
        severity: "high",
      },
      {
        title: "Best-performing format (data threads) is used once a month",
        evidence: "Your single protocol-metrics thread last month got several times the engagement of your average post, yet the next 20 posts were memes and GMs.",
        postUrl: post(2),
        fix: "Make a weekly 'Numbers Thursday' thread: TVL, users, yield, one chart. Repeatable formats build habit and give KOLs something to quote.",
        severity: "medium",
      },
      {
        title: `You're absent from the conversations @${competitor} dominates`,
        evidence: `When the RWA yield debate trended this month, @${competitor} posted 6 replies and 2 quote-posts in the top threads. You posted nothing on the topic.`,
        postUrl: post(3),
        fix: "Assign one person 30 minutes a day to reply substantively (not 'great point!') to the top 10 accounts in your niche. Track replies-per-day as a KPI.",
        severity: "medium",
      },
    ],
    benchmark: [
      { dimension: "Bio clarity", you: "Vague mission statement", competitor: "Specific product + TVL proof", winner: "competitor" },
      { dimension: "Posting cadence", you: "~1/day", competitor: "3–5/day", winner: "competitor" },
      { dimension: "Hook strength", you: "Opens with 'Excited to…'", competitor: "Opens with numbers & outcomes", winner: "competitor" },
      { dimension: "Recurring formats", you: "None", competitor: "Weekly yield report thread", winner: "competitor" },
      { dimension: "Reply / conversation share", you: "<10% replies", competitor: "~35% replies & quotes", winner: "competitor" },
      { dimension: "Visual identity", you: "Consistent branded graphics", competitor: "Mixed, mostly screenshots", winner: "you" },
      { dimension: "Founder voice", you: "Founder posts weekly with takes", competitor: "Brand account only", winner: "you" },
    ],
    quickWins: [
      { title: "Rewrite bio + pin an explainer thread", detail: "One-line 'what + who + proof' bio, and a pinned 5-post thread covering problem, product, traction, how to start.", timing: "Days 1–2" },
      { title: "Kill 'excited to announce'", detail: "Rewrite the next 10 drafts so line one contains the number or outcome. Review hooks before anything ships.", timing: "Days 1–14" },
      { title: "Launch a weekly data thread", detail: "Every Thursday: TVL, users, yield, one chart, one insight. Tag partners who contributed to the numbers.", timing: "Days 4 & 11" },
      { title: "30-minute daily reply block", detail: `Reply substantively in 10 threads a day from top ecosystem accounts, prioritising topics @${competitor} currently owns.`, timing: "Days 1–14" },
      { title: "Founder narrative post", detail: "Founder posts a contrarian take on where RWA yield is headed, linking back to the product thread.", timing: "Days 6–8" },
    ],
  };
  return ProviderAuditSchema.parse(audit);
}

export class MockAuditProvider implements AuditDataProvider {
  readonly name = "mock";
  readonly mode = "qualitative" as const;

  constructor(private readonly delayMs = 2500) {}

  async runAudit(input: AuditRequestInput): Promise<ProviderResult> {
    if (this.delayMs > 0) await new Promise((r) => setTimeout(r, this.delayMs));
    const audit = buildMockAudit(input.targetHandle, input.competitorHandle);
    if (audit.target.status !== "active") throw accountUnavailableError(input.targetHandle, audit.target.status, "targetHandle");
    if (audit.competitor.status !== "active") {
      throw accountUnavailableError(input.competitorHandle, audit.competitor.status, "competitorHandle");
    }
    return { audit, exactMetrics: null, sources: [], model: "mock" };
  }
}
