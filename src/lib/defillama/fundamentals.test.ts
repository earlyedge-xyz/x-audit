import { describe, expect, it } from "vitest";
import { computeFundamentals } from "./fundamentals";
import type { DefiLlamaProject } from "./aggregate";

const proj = (id: string, tvl: number, parentId: string | null = null): DefiLlamaProject => ({ id, parentId, name: id.toUpperCase(), slug: id, twitter: null, url: null, llamaCategory: "Lending", category: "lending-credit", chain: "solana", tvl });
const at = new Date("2026-12-21T06:00:00Z");

describe("computeFundamentals", () => {
  const target = { handle: "you", medianViews: 3000, project: proj("you", 900e6), matchedBy: "peer-list" as const };
  const peers = [
    { handle: "a", medianViews: 20000, project: proj("a", 1000e6) },
    { handle: "b", medianViews: 15000, project: proj("b", 50e6) },
    { handle: "c", medianViews: 9000, project: proj("c", 20e6) },
    { handle: "d", medianViews: 5000, project: null },
    { handle: "e", medianViews: null, project: proj("e", 5e6) },
    { handle: "f", medianViews: 1000, project: proj("f", 50) }, // under the TVL floor
    { handle: "g", medianViews: 8000, project: proj("a", 1000e6) }, // same project as "a": counted once
    { handle: "h", medianViews: 7000, project: proj("a-child", 400e6, "a") }, // child of "a": its TVL is inside a's
  ];

  it("ranks the target by TVL and by views among peers DefiLlama tracks", () => {
    const f = computeFundamentals(target, peers, at)!;
    expect(f).toMatchObject({
      source: "defillama",
      fetchedAt: "2026-12-21T06:00:00.000Z",
      matchedBy: "peer-list",
      project: { name: "YOU", slug: "you" },
      tvl: 900e6,
      tvlRank: { rank: 2, of: 4 },
      viewsRank: { rank: 4, of: 4 },
    });
    expect(f.rows.map((r) => r.handle)).toEqual(["a", "you", "b", "c"]);
    expect(f.rows.find((r) => r.you)?.handle).toBe("you");
  });

  it("needs the target on DefiLlama and at least 3 comparable peers", () => {
    expect(computeFundamentals({ ...target, project: null }, peers, at)).toBeNull();
    expect(computeFundamentals({ ...target, medianViews: null }, peers, at)).toBeNull();
    expect(computeFundamentals({ ...target, project: proj("you", 10) }, peers, at)).toBeNull();
    expect(computeFundamentals(target, peers.slice(0, 2), at)).toBeNull();
  });
});
