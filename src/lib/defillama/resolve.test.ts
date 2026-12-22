import { describe, expect, it, vi } from "vitest";
import { makePeer } from "@/test/fixtures";
import { MemoryRepo } from "@/test/memoryRepo";
import { resolveProject } from "./resolve";

vi.mock("@/lib/intelligence", async (orig) => ({
  ...(await orig<typeof import("@/lib/intelligence")>()),
  allPeers: [makePeer({ handle: "Linked_Fi", defillamaId: "parent#linked" }), makePeer({ handle: "no_project", defillamaId: null })],
}));

const p = (id: string, twitter: string | null, name: string, tvl = 5_000_000) => ({ id, parentId: null, name, slug: id, twitter, url: null, llamaCategory: "Lending", category: "lending-credit" as const, chain: "solana" as const, tvl });

describe("resolveProject", () => {
  it("uses the peer list's checked id even when DefiLlama's handle differs", async () => {
    const repo = new MemoryRepo();
    await repo.replaceDefiLlamaProjects([p("parent#linked", "0xlinked", "Linked"), p("decoy", "linked_fi", "Linked Fi")], new Date());
    expect(await resolveProject("Linked_Fi", "Linked", repo)).toMatchObject({ project: { id: "parent#linked" }, matchedBy: "peer-list" });
  });
  it("returns nothing for peer-list accounts checked as having no DefiLlama project", async () => {
    const repo = new MemoryRepo();
    await repo.replaceDefiLlamaProjects([p("x", "no_project", "No Project")], new Date());
    expect(await resolveProject("no_project", "No Project", repo)).toBeNull();
  });
  it("matches other accounts by handle plus name", async () => {
    const repo = new MemoryRepo();
    await repo.replaceDefiLlamaProjects([p("n", "newlend", "NewLend")], new Date());
    expect(await resolveProject("@NewLend", "NewLend", repo)).toMatchObject({ project: { id: "n" }, matchedBy: "handle" });
    expect(await resolveProject("someone", "Someone", repo)).toBeNull();
  });
});
