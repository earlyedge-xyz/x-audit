import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Fundamentals } from "@/lib/audit/v2/schema";
import { attentionLags, DefiLlamaCredit, formatUsd, FundamentalsCard, FundamentalsTable, ReportSources } from "./DefiLlama";

const f: Fundamentals = {
  source: "defillama",
  fetchedAt: "2026-12-21T06:00:00.000Z",
  matchedBy: "peer-list",
  project: { name: "Kamino", slug: "kamino-finance" },
  tvl: 907_800_000,
  tvlRank: { rank: 2, of: 6 },
  viewsRank: { rank: 5, of: 6 },
  rows: [
    { handle: "a", project: "A", slug: "a", tvl: 1e9, medianViews: 20000, you: false },
    { handle: "KaminoFinance", project: "Kamino", slug: "kamino-finance", tvl: 907_800_000, medianViews: 3000, you: true },
  ],
};
const creditLink = /href="https:\/\/defillama\.com[^"]*"[^>]*>DefiLlama/;

describe("DefiLlama attribution", () => {
  it("the credit links to DefiLlama (or the project page)", () => {
    expect(renderToStaticMarkup(<DefiLlamaCredit />)).toMatch(/Data: <a href="https:\/\/defillama\.com"/);
    expect(renderToStaticMarkup(<DefiLlamaCredit slug="kamino-finance" />)).toContain('href="https://defillama.com/protocol/kamino-finance"');
  });
  it("every component that shows DefiLlama numbers carries the credit", () => {
    for (const html of [
      renderToStaticMarkup(<FundamentalsCard f={f} target="KaminoFinance" scopeLabel="Solana lending & credit projects" />),
      renderToStaticMarkup(<FundamentalsTable f={f} />),
    ]) {
      expect(html).toMatch(creditLink);
      expect(html).toContain("DefiLlama");
    }
  });
  it("the footer names DefiLlama whenever the report used its data", () => {
    expect(renderToStaticMarkup(<ReportSources m={{ fundamentals: f, classification: { chain: "solana", category: "lending-credit", source: "tracked" } }} />)).toMatch(
      /TVL and protocol categories from <a href="https:\/\/defillama\.com".*fetched Dec 21/,
    );
    expect(renderToStaticMarkup(<ReportSources m={{ fundamentals: null, classification: { chain: "base", category: "dex", source: "defillama" } }} />)).toContain("Protocol category from");
    expect(renderToStaticMarkup(<ReportSources m={{ fundamentals: null, classification: { chain: "base", category: "dex", source: "model" } }} />)).not.toContain("DefiLlama");
  });
  it("says how the account was matched when it wasn't from the checked peer list", () => {
    expect(renderToStaticMarkup(<FundamentalsCard f={{ ...f, matchedBy: "handle" }} target="x" scopeLabel="y" />)).toContain("by X handle");
  });
});

describe("helpers", () => {
  it("formats dollars", () => {
    expect(formatUsd(907_800_000)).toBe("$908M");
    expect(formatUsd(1_760_000_000)).toBe("$1.8B");
    expect(formatUsd(48_700_000)).toBe("$48.7M");
    expect(formatUsd(420_000)).toBe("$420K");
  });
  it("flags attention lagging fundamentals by 2+ places", () => {
    expect(attentionLags(f)).toBe(true);
    expect(attentionLags({ ...f, viewsRank: { rank: 3, of: 6 } })).toBe(false);
  });
});

describe("sample mode", () => {
  it("never links sample numbers to a real project page", () => {
    const html = renderToStaticMarkup(<FundamentalsTable f={f} sample />) + renderToStaticMarkup(<DefiLlamaCredit slug="kamino-finance" sample />);
    expect(html).not.toContain("/protocol/");
    expect(html).toContain("Sample numbers. Live reports use data from");
  });
  it("the sample footer doesn't claim the numbers came from DefiLlama", () => {
    const html = renderToStaticMarkup(<ReportSources m={{ fundamentals: f, classification: { chain: "solana", category: "lending-credit", source: "tracked" } }} sample />);
    expect(html).toContain("the TVL figures are made up");
    expect(html).not.toContain("fetched");
  });
});

describe("peer group from DefiLlama", () => {
  it("credits DefiLlama only when the peer group came from its category", async () => {
    const { PeerGroupCredit } = await import("./DefiLlama");
    expect(renderToStaticMarkup(<PeerGroupCredit m={{ classification: { chain: "base", category: "dex", source: "defillama" } }} />)).toMatch(creditLink);
    expect(renderToStaticMarkup(<PeerGroupCredit m={{ classification: { chain: "base", category: "dex", source: "tracked" } }} />)).toBe("");
  });
  it("the AI prompt never names a DefiLlama-derived peer group", async () => {
    const { buildAnalysisPrompt } = await import("@/lib/audit/v2/prompt");
    const { mockMeasure } = await import("@/lib/audit/v2/mock");
    const m = mockMeasure("you", "them");
    m.classification = { ...m.classification, source: "defillama" };
    const prompt = buildAnalysisPrompt(m);
    expect(prompt).not.toContain(m.scopeLabel);
    expect(prompt).toContain("Peer group: similar projects");
    expect(prompt).not.toMatch(/TVL|DefiLlama/);
  });
});
