import { describe, expect, it } from "vitest";
import { MemoryRepo } from "@/test/memoryRepo";
import seed from "./peers.seed.json";
import { ensureSeeded } from "./seed";
import { isCategory, isChain } from "./taxonomy";
import { HANDLE_RE } from "@/lib/audit/handles";

describe("peer seed list", () => {
  it("has valid, unique entries", () => {
    expect(seed.length).toBeGreaterThanOrEqual(80);
    for (const e of seed) {
      expect(isChain(e.chain), `${e.handle} chain`).toBe(true);
      expect(isCategory(e.category), `${e.handle} category`).toBe(true);
      expect(HANDLE_RE.test(e.handle), e.handle).toBe(true);
    }
    expect(new Set(seed.map((e) => e.handle.toLowerCase())).size).toBe(seed.length);
  });

  it("ensureSeeded inserts once and never overrides edits", async () => {
    const repo = new MemoryRepo();
    expect(await ensureSeeded(repo)).toBe(seed.length);
    await repo.setTrackedActive(["orca_so"], false);
    expect(await ensureSeeded(repo)).toBe(0);
    expect(repo.tracked.get("orca_so")).toMatchObject({ active: false, curated: true, source: "seed" });
  });
});
