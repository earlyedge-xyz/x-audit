import { afterEach, describe, expect, it, vi } from "vitest";
import sample from "./fixtures/xquik-sample.json";
import type { AuditRepository } from "@/lib/repositories/types";
import { AccountNotFoundError, ApifyUnavailableError, buildInput, fetchAccounts } from "./client";

const NOW = new Date("2026-12-20T12:00:00Z");
function fakeRepo() {
  const usage: unknown[] = [];
  return { usage, repo: { recordApifyUsage: async (e: unknown) => void usage.push(e) } as unknown as AuditRepository };
}
const opts = (repo: AuditRepository) => ({ repo, purpose: "audit" as const, postsPerAccount: 100, repliesPerAccount: 50, maxChargeUsd: 0.25, now: NOW, includeReposts: true });

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.APIFY_TOKEN;
});

describe("buildInput", () => {
  it("asks for 30 days of the accounts' own timelines", () => {
    expect(buildInput(["Kamino"], "posts", 100, NOW, true)).toEqual({
      twitterHandles: ["Kamino"], mode: "profileTweets", since: "2026-11-20", queryType: "Latest", maxItemsPerTarget: 100, fieldStyle: "camelCase",
      tweetTypes: { excludeReplies: true }, "include:nativeretweets": true,
    });
    expect(buildInput(["Kamino"], "posts", 30, NOW)).not.toHaveProperty("include:nativeretweets");
    expect(buildInput(["Kamino"], "replies", 50, NOW)).toMatchObject({ mode: "profileReplies", tweetTypes: { replies: true } });
  });
});

describe("fetchAccounts", () => {
  it("throws ApifyUnavailableError without a token", async () => {
    await expect(fetchAccounts(["a"], opts(fakeRepo().repo))).rejects.toBeInstanceOf(ApifyUnavailableError);
  });

  it("fetches, normalises and records spend", async () => {
    process.env.APIFY_TOKEN = "t";
    const calls: { url: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      calls.push({ url, body });
      expect((init.headers as Record<string, string>).Authorization).toBe("Bearer t");
      const items = body.mode === "profileTweets" ? sample.filter((i) => !i.isReply) : sample.filter((i) => i.isReply);
      return new Response(JSON.stringify(items), { status: 201 });
    });
    const { repo, usage } = fakeRepo();
    const out = await fetchAccounts(["KaminoFinance", "orca_so"], opts(repo));
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain("xquik~x-tweet-scraper/run-sync-get-dataset-items");
    expect(calls[0].url).toContain("maxTotalChargeUsd=0.25");
    expect(calls[0].url).not.toContain("token=");
    const k = out.get("kaminofinance")!;
    expect(k.posts).toHaveLength(4);
    expect(k.replies).toHaveLength(1);
    expect(k.repostCount).toBe(1);
    expect(k.repliesFetched).toBe(true);
    expect(k.profile.followers).toBe(160300);
    expect(usage).toHaveLength(2);
    expect(usage[0]).toMatchObject({ month: "2026-12", purpose: "audit" });
  });

  it("keeps posts when only the replies call fails", async () => {
    process.env.APIFY_TOKEN = "t";
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body));
      return body.mode === "profileTweets" ? new Response(JSON.stringify(sample), { status: 201 }) : new Response("bad input", { status: 400 });
    });
    const out = await fetchAccounts(["KaminoFinance"], opts(fakeRepo().repo));
    expect(out.get("kaminofinance")!.repliesFetched).toBe(false);
    expect(out.get("kaminofinance")!.posts.length).toBeGreaterThan(0);
  });

  it("flags a capped fetch and the span it covers", async () => {
    process.env.APIFY_TOKEN = "t";
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(sample), { status: 201 }));
    const out = await fetchAccounts(["KaminoFinance", "orca_so"], { ...opts(fakeRepo().repo), postsPerAccount: 4, repliesPerAccount: 0 });
    expect(out.get("kaminofinance")).toMatchObject({ postsCapped: true, postsCoveredFrom: "2026-12-09T10:00:00.000Z" });
    expect(out.get("orca_so")!.postsCapped).toBe(true);
    const roomy = await fetchAccounts(["orca_so"], { ...opts(fakeRepo().repo), postsPerAccount: 100, repliesPerAccount: 0 });
    expect(roomy.get("orca_so")!.postsCapped).toBe(false);
  });

  it("records the run's cap as spent when a run fails after starting", async () => {
    process.env.APIFY_TOKEN = "t";
    vi.stubGlobal("fetch", async () => new Response("upstream", { status: 502 }));
    const { repo, usage } = fakeRepo();
    await expect(fetchAccounts(["a"], { ...opts(repo), repliesPerAccount: 0 })).rejects.toBeInstanceOf(ApifyUnavailableError);
    expect(usage).toEqual([{ month: "2026-12", purpose: "audit", rows: 0, costUsd: 0.25 }]);
  });

  it("maps out-of-credit to ApifyUnavailableError", async () => {
    process.env.APIFY_TOKEN = "t";
    vi.stubGlobal("fetch", async () => new Response("payment required", { status: 402 }));
    await expect(fetchAccounts(["a"], opts(fakeRepo().repo))).rejects.toBeInstanceOf(ApifyUnavailableError);
  });

  it("raises AccountNotFoundError from an explicit error item", async () => {
    process.env.APIFY_TOKEN = "t";
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify([{ error: "User is suspended", handle: "bad" }]), { status: 201 }));
    const err = await fetchAccounts(["bad"], { ...opts(fakeRepo().repo), repliesPerAccount: 0 }).catch((e) => e);
    expect(err).toBeInstanceOf(AccountNotFoundError);
    expect(err).toMatchObject({ handle: "bad", reason: "suspended" });
  });

  it("leaves repost share unknown when reposts weren't requested", async () => {
    process.env.APIFY_TOKEN = "t";
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify(sample), { status: 201 }));
    const out = await fetchAccounts(["KaminoFinance"], { ...opts(fakeRepo().repo), repliesPerAccount: 0, includeReposts: false });
    expect(out.get("kaminofinance")!.repostCount).toBeNull();
  });

  it("returns an empty account (not an error) when a handle has no recent items", async () => {
    process.env.APIFY_TOKEN = "t";
    vi.stubGlobal("fetch", async () => new Response("[]", { status: 201 }));
    const out = await fetchAccounts(["quiet"], { ...opts(fakeRepo().repo), repliesPerAccount: 0 });
    expect(out.get("quiet")).toMatchObject({ posts: [], profile: { handle: "quiet", followers: null } });
  });
});
