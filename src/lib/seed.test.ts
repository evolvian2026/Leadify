import { describe, expect, it } from "vitest";
import { MemoryRepository } from "./data/memory-repository";
import { DEFAULT_NOW, generateDataset } from "./seed";
import { Dataset } from "./types";

describe("generateDataset", () => {
  const data = generateDataset();

  it("matches the schema", () => {
    expect(() => Dataset.parse(data)).not.toThrow();
  });

  it("is reproducible for the same seed", () => {
    expect(generateDataset()).toEqual(data);
    expect(generateDataset({ seed: 7 }).leads[0]).not.toEqual(data.leads[0]);
  });

  it("creates the expected users and leads", () => {
    expect(data.leads).toHaveLength(2000);
    expect(data.users.filter((u) => u.role === "ADMIN")).toHaveLength(1);
    expect(data.users.filter((u) => u.role === "MANAGER")).toHaveLength(2);
    expect(data.users.filter((u) => u.role === "REP")).toHaveLength(10);
  });

  it("keeps references consistent", () => {
    const leadIds = new Set(data.leads.map((l) => l.id));
    const userIds = new Set(data.users.map((u) => u.id));
    const stageIds = new Set(data.stages.map((s) => s.id));
    for (const l of data.leads) {
      expect(stageIds.has(l.stageId)).toBe(true);
      if (l.ownerId) expect(userIds.has(l.ownerId)).toBe(true);
    }
    for (const a of data.activities) expect(leadIds.has(a.leadId)).toBe(true);
    for (const t of data.tasks) expect(leadIds.has(t.leadId)).toBe(true);
    for (const o of data.opportunities) expect(leadIds.has(o.leadId)).toBe(true);
  });

  it("gives every lead an email or a phone", () => {
    expect(data.leads.filter((l) => !l.email && !l.phone)).toEqual([]);
  });

  it("never dates activity after 'now'", () => {
    for (const a of data.activities) expect(new Date(a.createdAt).getTime()).toBeLessThanOrEqual(DEFAULT_NOW.getTime());
  });

  it("gives every enrolled lead a won opportunity", () => {
    const enrolled = data.leads.filter((l) => l.stageId === "stg_enrolled" && l.programId);
    for (const l of enrolled) {
      expect(data.opportunities.some((o) => o.leadId === l.id && o.stageId === "ost_enrolled")).toBe(true);
    }
  });
});

describe("MemoryRepository.listLeads", () => {
  const repo = new MemoryRepository(generateDataset({ leads: 300 }));

  it("pages results", async () => {
    const p1 = await repo.listLeads({ pageSize: 50 });
    const p2 = await repo.listLeads({ pageSize: 50, page: 2 });
    expect(p1.total).toBe(300);
    expect(p1.rows).toHaveLength(50);
    expect(p2.rows[0].id).not.toBe(p1.rows[0].id);
  });

  it("filters by stage and sorts", async () => {
    const { rows } = await repo.listLeads({ stageIds: ["stg_new"], sortBy: "qualityScore", sortDir: "desc", pageSize: 1000 });
    expect(rows.every((l) => l.stageId === "stg_new")).toBe(true);
    for (let i = 1; i < rows.length; i++) expect(rows[i - 1].qualityScore).toBeGreaterThanOrEqual(rows[i].qualityScore);
  });

  it("searches by name", async () => {
    const [first] = (await repo.listLeads()).rows;
    const { rows } = await repo.listLeads({ search: first.lastName.toUpperCase() });
    expect(rows.some((l) => l.id === first.id)).toBe(true);
  });
});
