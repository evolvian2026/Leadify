import { describe, expect, it } from "vitest";
import { MemoryRepository } from "../data/memory-repository";
import { ScopedRepository } from "../data/scoped-repository";
import { generateDataset } from "../seed";

const data = generateDataset({ leads: 600 });
const inner = new MemoryRepository(data);
const admin = data.users.find((u) => u.role === "ADMIN")!;
const manager = data.users.find((u) => u.role === "MANAGER" && u.teamId === "team_ug")!;
const reps = data.users.filter((u) => u.role === "REP");
const rep = reps[0];
const otherTeamRep = reps.find((u) => u.teamId !== rep.teamId)!;
const ALL = { pageSize: 100_000 };

describe("ScopedRepository", () => {
  it("lets an admin see every lead", async () => {
    const r = new ScopedRepository(inner, admin);
    expect((await r.listLeads(ALL)).total).toBe(600);
  });

  it("limits a counsellor to their own leads, tasks and applications", async () => {
    const r = new ScopedRepository(inner, rep);
    const { rows, total } = await r.listLeads(ALL);
    expect(total).toBeGreaterThan(0);
    expect(rows.every((l) => l.ownerId === rep.id)).toBe(true);
    expect((await r.listTasks()).every((t) => t.assigneeId === rep.id)).toBe(true);
    expect((await r.listOpportunities()).every((o) => o.ownerId === rep.id)).toBe(true);
  });

  it("hides another counsellor's lead and its activities", async () => {
    const r = new ScopedRepository(inner, rep);
    const foreign = data.leads.find((l) => l.ownerId === otherTeamRep.id && data.activities.some((a) => a.leadId === l.id))!;
    expect(await r.getLead(foreign.id)).toBeNull();
    expect(await r.listActivities(foreign.id)).toEqual([]);
  });

  it("does not let a counsellor widen scope with an owner filter", async () => {
    const r = new ScopedRepository(inner, rep);
    const { total } = await r.listLeads({ ...ALL, ownerIds: [otherTeamRep.id] });
    expect(total).toBe(0);
  });

  it("lets a manager see their team's and unassigned leads only", async () => {
    const r = new ScopedRepository(inner, manager);
    const team = new Set(data.users.filter((u) => u.teamId === manager.teamId).map((u) => u.id));
    const { rows } = await r.listLeads(ALL);
    expect(rows.some((l) => l.ownerId === null)).toBe(true);
    expect(rows.every((l) => l.ownerId === null || team.has(l.ownerId))).toBe(true);
    const otherTeamLead = data.leads.find((l) => l.ownerId === otherTeamRep.id)!;
    expect(await r.getLead(otherTeamLead.id)).toBeNull();
  });

  it("scopes the counts", async () => {
    const r = new ScopedRepository(inner, rep);
    const c = await r.counts();
    expect(c.leads).toBe((await r.listLeads(ALL)).total);
    expect(c.tasks).toBe((await r.listTasks()).length);
  });
});
