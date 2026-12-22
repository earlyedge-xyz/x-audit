import { describe, expect, it } from "vitest";
import { makeData } from "@/test/fixtures";
import { affiliatesFor } from "@/lib/intelligence";
import { detectAffiliates, summariseAffiliate } from "./affiliates";

const profile = (bio: string, affiliateOf: string | null = null) => ({ handle: "Ondo", displayName: "Ondo", bio, followers: 1000, avatarUrl: null, affiliateOf });

describe("detectAffiliates", () => {
  it("reads X's affiliate label first, then @handles in the bio", () => {
    expect(detectAffiliates(profile("Founder @nathanallman. Docs: docs.ondo.finance. Built by @OndoLabs", "ondofoundation"), [], [])).toEqual([
      { handle: "ondofoundation", source: "x-affiliate" },
      { handle: "nathanallman", source: "bio" },
      { handle: "ondolabs", source: "bio" },
    ]);
  });
  it("skips the account itself, the competitor, emails and generic handles, and caps at 3", () => {
    expect(detectAffiliates(profile("@ondo @orca_so hi@ondo.finance on @solana @a1 @a2 @a3 @a4"), ["orca_so"], []).map((a) => a.handle)).toEqual(["a1", "a2", "a3"]);
  });
});

describe("curated affiliates", () => {
  it("come first with their role, without repeating bio mentions or the competitor", () => {
    const curated = [{ handle: "OndoLabs", role: "sub-brand" as const, note: "Product arm" }, { handle: "rival", role: "ecosystem" as const }];
    expect(detectAffiliates(profile("Built by @OndoLabs, founder @nathanallman"), ["rival"], curated)).toEqual([
      { handle: "ondolabs", source: "curated", role: "sub-brand", note: "Product arm" },
      { handle: "nathanallman", source: "bio" },
    ]);
  });
  it("are read from affiliates.json by default", () => {
    const listed = affiliatesFor("JupiterExchange").map((a) => ({ handle: a.handle.toLowerCase(), source: "curated", role: a.role, note: a.note }));
    expect(detectAffiliates({ ...profile(""), handle: "JupiterExchange" })).toEqual(listed.slice(0, 3));
  });
});

describe("summariseAffiliate", () => {
  it("counts reposts and quotes of the main account", () => {
    const d = { ...makeData("founder"), amplified: { ondo: 3, other: 1 } };
    expect(summariseAffiliate("founder", "bio", d, "Ondo", new Date())).toMatchObject({ handle: "founder", amplifications: 3 });
  });
  it("marks an account we couldn't fetch as unknown, not zero", () => {
    expect(summariseAffiliate("x", "bio", undefined, "Ondo", new Date())).toMatchObject({ posts30d: null, amplifications: null });
  });
});
