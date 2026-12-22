import { beforeEach, describe, expect, it, vi } from "vitest";
import { makeData } from "@/test/fixtures";
import { MemoryRepo } from "@/test/memoryRepo";

const grok = vi.hoisted(() => vi.fn());
vi.mock("@/lib/grok/json", () => ({ grokJson: grok }));
const { classifyAccount } = await import("./classify");

const project = { id: "n", parentId: null, name: "NewLend", slug: "newlend", twitter: "newlend", url: null, llamaCategory: "Lending", category: "lending-credit" as const, chain: "base" as const, tvl: 5_000_000 };

describe("classifyAccount", () => {
  beforeEach(() => {
    grok.mockReset();
  });

  it("uses the account's DefiLlama category before asking the model", async () => {
    const repo = new MemoryRepo();
    await repo.replaceDefiLlamaProjects([project], new Date());
    const data = makeData("NewLend");
    data.profile.displayName = "NewLend";
    expect(await classifyAccount(data, repo)).toEqual({ chain: "base", category: "lending-credit", source: "defillama" });
    expect(grok).not.toHaveBeenCalled();
  });

  it("asks the model when DefiLlama has no match", async () => {
    grok.mockResolvedValue({ chain: "solana", category: "dex" });
    expect(await classifyAccount(makeData("unknown_x"), new MemoryRepo())).toEqual({ chain: "solana", category: "dex", source: "model" });
  });
});
