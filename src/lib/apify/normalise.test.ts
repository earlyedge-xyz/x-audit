import { describe, expect, it } from "vitest";
import sample from "./fixtures/xquik-sample.json";
import { findUnavailable, normaliseItems } from "./normalise";

describe("normaliseItems", () => {
  const out = normaliseItems(sample, ["KaminoFinance", "orca_so"]);

  it("maps items to the requested handles (case-insensitive)", () => {
    expect([...out.keys()]).toEqual(["kaminofinance", "orca_so"]);
    const k = out.get("kaminofinance")!;
    expect(k.profile).toMatchObject({ handle: "KaminoFinance", displayName: "Kamino", followers: 160300, bio: "The onchain credit layer for Solana." });
    expect(k.posts.map((p) => p.id)).toEqual(["1990000000000000001", "1990000000000000002", "1990000000000000003", "1990000000000000006"]);
  });

  it("parses X's date format to ISO", () => {
    expect(out.get("kaminofinance")!.posts[0].createdAt).toBe("2026-12-18T14:00:00.000Z");
  });

  it("normalise: unknown views", () => {
    const p = out.get("kaminofinance")!.posts.find((x) => x.id === "1990000000000000003")!;
    expect(p.views).toBeNull();
  });

  it("counts reposts without returning them", () => {
    expect(out.get("kaminofinance")!.repostCount).toBe(1);
    expect(out.get("orca_so")!.repostCount).toBe(1);
    expect(out.get("orca_so")!.posts.some((p) => p.text.startsWith("RT"))).toBe(false);
  });

  it("puts replies into replies and marks quotes", () => {
    const k = out.get("kaminofinance")!;
    expect(k.replies.map((r) => r.id)).toEqual(["1990000000000000005"]);
    expect(k.replies[0].kind).toBe("reply");
    expect(k.posts.find((p) => p.id === "1990000000000000006")!.kind).toBe("quote");
  });

  it("returns an empty entry for a requested handle with no items", () => {
    const m = normaliseItems(sample, ["nobody_here"]);
    expect(m.get("nobody_here")).toEqual({ profile: null, posts: [], replies: [], repostCount: 0, amplified: {} });
  });

  it("reads the actor's isQuoteStatus flag", () => {
    const m = normaliseItems([{ id: "5", createdAt: "2026-12-01T00:00:00Z", isQuoteStatus: true, author: { username: "q" } }], ["q"]);
    expect(m.get("q")!.posts[0].kind).toBe("quote");
  });

  it("ignores junk items", () => {
    const m = normaliseItems([null, 5, { foo: 1 }, { id: "1", author: { userName: "x" } }], ["x"]);
    expect(m.get("x")!.posts).toEqual([]);
  });
});

describe("findUnavailable", () => {
  it("reads explicit error items for a handle", () => {
    expect(findUnavailable([{ error: "User not found", handle: "ghost" }], ["ghost"])).toEqual({ handle: "ghost", reason: "not_found" });
    expect(findUnavailable([{ noResults: true, message: "Account suspended", target: "@Bad" }], ["bad"])).toEqual({ handle: "bad", reason: "suspended" });
    expect(findUnavailable([{ error: "These posts are protected", twitterHandle: "priv" }], ["priv"])).toEqual({ handle: "priv", reason: "private" });
    expect(findUnavailable(sample, ["KaminoFinance"])).toBeNull();
  });
});

describe("formats, replies and amplification", () => {
  const base = { createdAt: "2026-12-18T10:00:00.000Z", viewCount: 100, likeCount: 1, replyCount: 0, retweetCount: 0, quoteCount: 0, bookmarkCount: 0, author: { userName: "acme", name: "Acme", followers: 1000 } };
  const items = [
    { ...base, id: "1", text: "Plain text post" },
    { ...base, id: "2", text: "Look at this", media: [{ type: "photo", mediaUrl: "https://pbs.twimg.com/x.jpg" }] },
    { ...base, id: "3", text: "Read the docs", entities: { urls: [{ expandedUrl: "https://docs.acme.xyz" }] } },
    { ...base, id: "4", text: "Agreed", isQuoteStatus: true, quoted_tweet: { author: { userName: "Founder" } } },
    { ...base, id: "5", text: "How we got to $1B: a thread 🧵" },
    { ...base, id: "6", text: "Long form, part one" },
    { ...base, id: "7", text: "Part two", isReply: true, inReplyToId: "6", inReplyToUsername: "acme", conversationId: "6" },
    { ...base, id: "8", text: "@bob thanks!", isReply: true, inReplyToId: "99", inReplyToUsername: "bob", conversationId: "1" },
    { ...base, id: "9", text: "RT @founder: big day", isRetweet: true, retweeted_tweet: { author: { userName: "founder" } } },
    { ...base, id: "10", text: "x.com link only", entities: { urls: [{ expandedUrl: "https://x.com/acme/status/1" }] } },
  ];
  const acc = normaliseItems(items, ["acme"]).get("acme")!;
  const fmt = (id: string) => acc.posts.find((p) => p.id === id)?.format;

  it("tags each post's format", () => {
    expect([fmt("1"), fmt("2"), fmt("3"), fmt("4"), fmt("5"), fmt("10")]).toEqual(["text", "media", "link", "quote", "thread", "text"]);
  });
  it("marks a post the account continued with its own replies as a thread", () => {
    expect(fmt("6")).toBe("thread");
  });
  it("keeps who a reply went to and its conversation", () => {
    expect(acc.replies.find((r) => r.id === "8")).toMatchObject({ inReplyTo: "bob", conversationId: "1" });
  });
  it("counts reposts and quotes by original author", () => {
    expect(acc.amplified).toEqual({ founder: 2 });
  });
  it("reads the affiliate organisation from the author", () => {
    const a = normaliseItems([{ ...base, id: "1", text: "hi", author: { ...base.author, affiliateUsername: "@AcmeLabs", businessAccountAffiliatesCount: 4 } }], ["acme"]).get("acme")!;
    expect(a.profile).toMatchObject({ affiliateOf: "acmelabs", affiliatesCount: 4 });
  });
});
