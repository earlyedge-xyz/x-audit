import { describe, expect, it } from "vitest";
import { MemoryRepo } from "@/test/memoryRepo";
import { resolveProject } from "./resolve";

const p = (id: string, twitter: string | null, name: string, tvl = 5_000_000) => ({ id, parentId: null, name, slug: id, twitter, url: null, llamaCategory: "Lending", category: "lending-credit" as const, chain: "solana" as const, tvl });

describe("resolveProject", () => {
  it("uses the peer list's checked id even when DefiLlama's handle differs", async () => {
    const repo = new MemoryRepo();
    await repo.replaceDefiLlamaProjects([p("parent#fluid", "0xfluid", "Fluid"), p("decoy", "fluid_protocol", "Fluid Protocol")], new Date());
    expect(await resolveProject("Fluid_Protocol", "Fluid", repo)).toMatchObject({ project: { id: "parent#fluid" }, matchedBy: "peer-list" });
  });
  it("returns nothing for peer-list accounts checked as having no DefiLlama project", async () => {
    const repo = new MemoryRepo();
    await repo.replaceDefiLlamaProjects([p("x", "phantom", "Phantom SOL")], new Date());
    expect(await resolveProject("phantom", "Phantom", repo)).toBeNull();
  });
  it("matches other accounts by handle plus name", async () => {
    const repo = new MemoryRepo();
    await repo.replaceDefiLlamaProjects([p("n", "newlend", "NewLend")], new Date());
    expect(await resolveProject("@NewLend", "NewLend", repo)).toMatchObject({ project: { id: "n" }, matchedBy: "handle" });
    expect(await resolveProject("someone", "Someone", repo)).toBeNull();
  });
});
