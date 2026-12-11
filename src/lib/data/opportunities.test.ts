import { describe, expect, it } from "vitest";
import { generateDataset } from "../seed";
import { MemoryRepository } from "./memory-repository";
import { PermissionError } from "./repository";
import { ScopedRepository } from "./scoped-repository";

function setup() {
  const data = generateDataset({ leads: 300, now: new Date() });
  const inner = new MemoryRepository(data);
  const manager = data.users.find((u) => u.role === "MANAGER" && u.teamId === "team_ug")!;
  const reps = data.users.filter((u) => u.role === "REP" && u.active);
  const rep = reps.find((u) => u.teamId === "team_ug")!;
  const teammate = reps.find((u) => u.teamId === "team_ug" && u.id !== rep.id)!;
  const otherTeamRep = reps.find((u) => u.teamId === "team_pg")!;
  const newLead = data.leads.find((l) => l.ownerId === rep.id && l.stageId === "stg_contacted")!;
  const theirs = data.leads.find((l) => l.ownerId === teammate.id)!;
  const as = (u: typeof rep) => new ScopedRepository(inner, u);
  return { data, inner, manager, rep, teammate, otherTeamRep, newLead, theirs, as };
}

const date = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);

describe("applications", () => {
  it("starts an application at the programme fee and moves the lead to Application Started", async () => {
    const { as, rep, newLead, inner, data } = setup();
    const opp = await as(rep).createOpportunity({ leadId: newLead.id, programId: "prg_mba", expectedCloseDate: date(30) });
    expect(opp).toMatchObject({ stageId: "ost_started", probability: 20, value: 1_400_000, ownerId: rep.id, lostReason: null });
    expect(newLead.stageId).toBe("stg_application");
    const timeline = await inner.listActivities(newLead.id);
    expect(timeline.some((a) => a.opportunityId === opp.id && /started for MBA/.test(a.notes))).toBe(true);
    expect(data.fieldChanges.some((c) => c.leadId === newLead.id && c.field === "stageId" && c.to === "stg_application")).toBe(true);
  });

  it("does not move a lead backwards or out of a closed stage", async () => {
    const { as, data } = setup();
    const admin = data.users.find((u) => u.role === "ADMIN")!;
    const enrolled = data.leads.find((l) => l.stageId === "stg_enrolled" && l.ownerId)!;
    await as(admin).createOpportunity({ leadId: enrolled.id, programId: "prg_bba", expectedCloseDate: date(10) });
    expect(enrolled.stageId).toBe("stg_enrolled");
  });

  it("resets probability on each move, requires a reason for Lost and enrols the lead on Won", async () => {
    const { as, rep, newLead } = setup();
    const repo = as(rep);
    const opp = await repo.createOpportunity({ leadId: newLead.id, programId: "prg_bca", expectedCloseDate: date(20) });
    await repo.updateOpportunity(opp.id, { probability: 33 });
    await repo.moveOpportunity(opp.id, "ost_offer");
    expect(opp.probability).toBe(75);
    await expect(repo.moveOpportunity(opp.id, "ost_lost")).rejects.toThrow(/reason/);
    await expect(repo.moveOpportunity(opp.id, "ost_lost", { lostReason: "   " })).rejects.toThrow(/reason/);
    await repo.moveOpportunity(opp.id, "ost_lost", { lostReason: "Fee too high" });
    expect(opp).toMatchObject({ stageId: "ost_lost", probability: 0, lostReason: "Fee too high" });
    await repo.moveOpportunity(opp.id, "ost_enrolled");
    expect(opp).toMatchObject({ probability: 100, lostReason: null });
    expect(newLead.stageId).toBe("stg_enrolled");
    await expect(repo.moveOpportunity(opp.id, "ost_nope")).rejects.toThrow(/Unknown application stage/);
  });

  it("keeps counsellors to their own students and lets managers assign within their team", async () => {
    const { as, rep, teammate, otherTeamRep, manager, newLead, theirs } = setup();
    await expect(as(rep).createOpportunity({ leadId: theirs.id, programId: "prg_bba", expectedCloseDate: date(5) })).rejects.toBeInstanceOf(PermissionError);
    // A counsellor can't hand the application to someone else.
    const own = await as(rep).createOpportunity({ leadId: newLead.id, programId: "prg_bba", expectedCloseDate: date(5), ownerId: teammate.id });
    expect(own.ownerId).toBe(rep.id);
    await expect(as(rep).updateOpportunity(own.id, { ownerId: teammate.id })).rejects.toBeInstanceOf(PermissionError);
    await as(rep).updateOpportunity(own.id, { ownerId: rep.id, value: 400_000 });
    expect(own).toMatchObject({ ownerId: rep.id, value: 400_000 });
    // Teammates can't see or move it.
    expect(await as(teammate).getOpportunity(own.id)).toBeNull();
    await expect(as(teammate).moveOpportunity(own.id, "ost_docs")).rejects.toBeInstanceOf(PermissionError);
    // Managers reassign within their team only.
    await as(manager).updateOpportunity(own.id, { ownerId: teammate.id });
    expect(own.ownerId).toBe(teammate.id);
    await expect(as(manager).updateOpportunity(own.id, { ownerId: otherTeamRep.id })).rejects.toBeInstanceOf(PermissionError);
  });

  it("validates input", async () => {
    const { as, rep, newLead } = setup();
    const repo = as(rep);
    await expect(repo.createOpportunity({ leadId: newLead.id, programId: "prg_bba", expectedCloseDate: "soon" })).rejects.toThrow(/Choose a date/);
    await expect(repo.createOpportunity({ leadId: newLead.id, programId: "prg_nope", expectedCloseDate: date(5) })).rejects.toThrow(/Unknown programme/);
    const opp = await repo.createOpportunity({ leadId: newLead.id, programId: "prg_bba", expectedCloseDate: date(5) });
    await expect(repo.updateOpportunity(opp.id, { value: -1 })).rejects.toThrow(/negative/);
    await expect(repo.updateOpportunity(opp.id, { probability: 101 })).rejects.toThrow(/0 to 100/);
  });
});
