import { describe, expect, it } from "vitest";
import { generateDataset } from "../seed";
import { openRepository } from ".";
import { MemoryRepository } from "./memory-repository";
import { PermissionError } from "./repository";
import { ScopedRepository } from "./scoped-repository";
import { DATA_VERSION, MemoryStore } from "./store";

function setup() {
  const data = generateDataset({ leads: 400 });
  const inner = new MemoryRepository(data);
  const admin = data.users.find((u) => u.role === "ADMIN")!;
  const manager = data.users.find((u) => u.role === "MANAGER" && u.teamId === "team_ug")!;
  const reps = data.users.filter((u) => u.role === "REP" && u.active);
  const rep = reps.find((u) => u.teamId === "team_ug")!;
  const teammate = reps.find((u) => u.teamId === "team_ug" && u.id !== rep.id)!;
  const otherTeamRep = reps.find((u) => u.teamId === "team_pg")!;
  const as = (u: typeof admin) => new ScopedRepository(inner, u);
  return { data, inner, admin, manager, rep, teammate, otherTeamRep, as };
}

const NEW = { firstName: "Asha", lastName: "Rao", email: "asha.rao@example.com", phone: "+91 90000 11111" };

describe("lead writes", () => {
  it("creates a lead with a quality score and a timeline entry", async () => {
    const { as, admin, inner } = setup();
    const lead = await as(admin).createLead({ ...NEW, source: "Referral" });
    expect(lead.qualityScore).toBeGreaterThan(0);
    expect(lead.stageId).toBe("stg_new");
    const acts = await inner.listActivities(lead.id);
    const created = acts.find((a) => /Lead created/.test(a.notes));
    expect(created?.createdById).toBe(admin.id);
    // With automatic assignment on, an unowned lead is given to a counsellor straight away.
    expect(lead.ownerId).not.toBeNull();
    expect(acts.some((a) => /Assigned to .* automatically/.test(a.notes))).toBe(true);
  });

  it("rejects a lead without email or phone", async () => {
    const { as, admin } = setup();
    await expect(as(admin).createLead({ firstName: "No", lastName: "Contact" })).rejects.toThrow(/email or a phone/);
  });

  it("makes a counsellor the owner of what they create, whatever they ask for", async () => {
    const { as, rep, teammate } = setup();
    const lead = await as(rep).createLead({ ...NEW, ownerId: teammate.id });
    expect(lead.ownerId).toBe(rep.id);
  });

  it("stops a manager assigning outside their team", async () => {
    const { as, manager, otherTeamRep, teammate } = setup();
    await expect(as(manager).createLead({ ...NEW, ownerId: otherTeamRep.id })).rejects.toBeInstanceOf(PermissionError);
    expect((await as(manager).createLead({ ...NEW, ownerId: teammate.id })).ownerId).toBe(teammate.id);
  });

  it("refuses to assign to an inactive user", async () => {
    const { as, admin, data } = setup();
    const inactive = data.users.find((u) => !u.active)!;
    await expect(as(admin).createLead({ ...NEW, ownerId: inactive.id })).rejects.toThrow(/inactive/);
  });

  it("logs stage and owner changes on update", async () => {
    const { as, manager, rep, teammate, inner, data } = setup();
    const lead = data.leads.find((l) => l.ownerId === rep.id && l.stageId === "stg_new")!;
    await as(manager).updateLead(lead.id, { stageId: "stg_contacted", ownerId: teammate.id });
    const notes = (await inner.listActivities(lead.id)).map((a) => a.notes);
    expect(notes).toContain("Stage changed from New Enquiry to Contacted");
    expect(notes).toContain(`Assigned to ${teammate.name}`);
  });

  it("lets a counsellor edit their own lead but not reassign it or touch others'", async () => {
    const { as, rep, teammate, data } = setup();
    const mine = data.leads.find((l) => l.ownerId === rep.id)!;
    const theirs = data.leads.find((l) => l.ownerId === teammate.id)!;
    expect((await as(rep).updateLead(mine.id, { city: "Pune" })).city).toBe("Pune");
    await expect(as(rep).updateLead(mine.id, { ownerId: teammate.id })).rejects.toBeInstanceOf(PermissionError);
    await expect(as(rep).updateLead(theirs.id, { city: "Pune" })).rejects.toBeInstanceOf(PermissionError);
  });

  it("bulk-updates stage, all or nothing on scope", async () => {
    const { as, rep, teammate, data } = setup();
    const mine = data.leads.filter((l) => l.ownerId === rep.id && l.stageId !== "stg_lost").slice(0, 3);
    expect(await as(rep).bulkUpdateLeads(mine.map((l) => l.id), { stageId: "stg_lost" })).toBe(3);
    const theirs = data.leads.find((l) => l.ownerId === teammate.id)!;
    await expect(as(rep).bulkUpdateLeads([mine[0].id, theirs.id], { stageId: "stg_new" })).rejects.toBeInstanceOf(PermissionError);
    expect(mine[0].stageId).toBe("stg_lost"); // nothing changed
  });

  it("only lets managers and admins delete, and removes related records", async () => {
    const { as, rep, manager, inner, data } = setup();
    const lead = data.leads.find((l) => l.ownerId === rep.id && data.tasks.some((t) => t.leadId === l.id))!;
    await expect(as(rep).deleteLeads([lead.id])).rejects.toBeInstanceOf(PermissionError);
    expect(await as(manager).deleteLeads([lead.id])).toBe(1);
    expect(await inner.getLead(lead.id)).toBeNull();
    expect(await inner.listTasks({ leadId: lead.id })).toEqual([]);
  });
});

describe("duplicates", () => {
  it("matches on email or phone and hides leads outside scope", async () => {
    const { as, rep, otherTeamRep, data } = setup();
    const foreign = data.leads.find((l) => l.ownerId === otherTeamRep.id && l.email && l.phone)!;
    const local = foreign.phone!.replace(/\D/g, "").slice(-10);
    const [m] = await as(rep).findDuplicates({ email: foreign.email!.toUpperCase(), phone: local });
    expect(m.matchedOn).toEqual(["email", "phone"]);
    expect(m.leadId).toBeNull();
    expect(m.name).toBe("Another student");
    const [own] = await as(otherTeamRep).findDuplicates({ email: foreign.email });
    expect(own.leadId).toBe(foreign.id);
    expect(await as(otherTeamRep).findDuplicates({ email: foreign.email }, foreign.id)).toEqual([]);
  });
});

describe("saved views", () => {
  const view = { name: "Hot leads", filters: { minQuality: 70 }, columns: ["name"], sortBy: "createdAt", sortDir: "desc" as const };

  it("keeps personal views private and shares team views with the team only", async () => {
    const { as, rep, teammate, manager, otherTeamRep, admin } = setup();
    await as(rep).saveView({ ...view, sharedWithTeam: false });
    expect(await as(teammate).listSavedViews()).toHaveLength(0);
    await expect(as(rep).saveView({ ...view, sharedWithTeam: true })).rejects.toBeInstanceOf(PermissionError);

    const shared = await as(manager).saveView({ ...view, name: "Team view", sharedWithTeam: true });
    expect((await as(teammate).listSavedViews()).map((v) => v.id)).toContain(shared.id);
    expect((await as(otherTeamRep).listSavedViews()).map((v) => v.id)).not.toContain(shared.id);
    expect((await as(admin).listSavedViews()).map((v) => v.id)).toContain(shared.id);
    await expect(as(teammate).deleteView(shared.id)).rejects.toBeInstanceOf(PermissionError);
    await as(manager).deleteView(shared.id);
    expect(await as(teammate).listSavedViews()).toHaveLength(0);
  });
});

describe("filters", () => {
  it("narrows by programme, intake, quality and recency", async () => {
    const { inner } = setup();
    const { rows } = await inner.listLeads({ programIds: ["prg_mba"], minQuality: 50, pageSize: 1000 });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((l) => l.programId === "prg_mba" && l.qualityScore >= 50)).toBe(true);
    const recent = await inner.listLeads({ createdWithinDays: 7, pageSize: 1000 });
    const cutoff = Date.now() - 7 * 86_400_000;
    expect(recent.rows.every((l) => new Date(l.createdAt).getTime() >= cutoff)).toBe(true);
  });

  it("finds leads by phone digits", async () => {
    const { inner, data } = setup();
    const lead = data.leads.find((l) => l.phone)!;
    const digits = lead.phone!.replace(/\D/g, "").slice(-6);
    expect((await inner.listLeads({ search: digits, pageSize: 1000 })).rows.map((l) => l.id)).toContain(lead.id);
  });
});

describe("persistence", () => {
  it("saves changes and reloads them; ignores data from an older version", async () => {
    const store = new MemoryStore();
    const repo = await openRepository(store);
    const admin = (await repo.listUsers()).find((u) => u.role === "ADMIN")!;
    const lead = await repo.createLead(NEW, { userId: admin.id });
    await new Promise((r) => setTimeout(r, 100));

    const reopened = await openRepository(store);
    expect(await reopened.getLead(lead.id)).not.toBeNull();

    store.value = { ...store.value!, version: DATA_VERSION - 1 };
    const regenerated = await openRepository(store);
    expect(await regenerated.getLead(lead.id)).toBeNull();
  });
});

describe("inactive owners", () => {
  it("allows editing a lead whose owner was deactivated, without reassigning it", async () => {
    const { as, admin, data } = setup();
    const inactive = data.users.find((u) => !u.active)!;
    const lead = data.leads.find((l) => l.ownerId === inactive.id)!;
    const updated = await as(admin).updateLead(lead.id, { city: "Nagpur", ownerId: inactive.id });
    expect(updated.city).toBe("Nagpur");
    expect(updated.ownerId).toBe(inactive.id);
  });
});

describe("sorting", () => {
  it("puts empty values last in both directions", async () => {
    const { inner } = setup();
    for (const sortDir of ["asc", "desc"] as const) {
      const { rows } = await inner.listLeads({ sortBy: "lastActivityAt", sortDir, pageSize: 1000 });
      const firstEmpty = rows.findIndex((l) => !l.lastActivityAt);
      expect(firstEmpty).toBeGreaterThan(0);
      expect(rows.slice(firstEmpty).every((l) => !l.lastActivityAt)).toBe(true);
    }
  });
});
