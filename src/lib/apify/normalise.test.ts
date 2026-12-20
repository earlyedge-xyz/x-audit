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
    expect(m.get("nobody_here")).toEqual({ profile: null, posts: [], replies: [], repostCount: 0 });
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
