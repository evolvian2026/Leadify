import { describe, expect, it } from "vitest";
import { generateDataset } from "../seed";
import { DEFAULT_SCORING } from "../types";
import { MemoryRepository } from "./memory-repository";
import { PermissionError } from "./repository";
import { ScopedRepository } from "./scoped-repository";

function setup() {
  const data = generateDataset({ leads: 300, now: new Date() });
  const inner = new MemoryRepository(data);
  const admin = data.users.find((u) => u.role === "ADMIN")!;
  const ugManager = data.users.find((u) => u.role === "MANAGER" && u.teamId === "team_ug")!;
  const rep = data.users.find((u) => u.role === "REP" && u.active)!;
  const as = (u: typeof rep) => new ScopedRepository(inner, u);
  const input = (n: number, p: Record<string, unknown> = {}) => ({
    firstName: `Test${n}`,
    email: `test${n}@example.com`,
    source: "Website" as const,
    qualification: "Class 12" as const,
    programId: "prg_bba",
    ...p,
  });
  return { data, inner, admin, ugManager, rep, as, input };
}

describe("automatic assignment", () => {
  it("spreads new UG leads evenly across available UG counsellors in turn", async () => {
    const { data, as, admin, input } = setup();
    const ugReps = data.users.filter((u) => u.role === "REP" && u.teamId === "team_ug" && u.active).map((u) => u.id);
    const owners: string[] = [];
    for (let i = 0; i < ugReps.length * 2; i++) owners.push((await as(admin).createLead(input(i))).ownerId!);
    for (const id of ugReps) expect(owners.filter((o) => o === id)).toHaveLength(2);
    // Each turn moves to the next counsellor.
    expect(owners.slice(0, ugReps.length).sort()).toEqual([...ugReps].sort());
  });

  it("routes by the rules: PG programmes and graduates go to the PG team", async () => {
    const { data, as, admin, input } = setup();
    const team = (id: string | null) => data.users.find((u) => u.id === id)?.teamId;
    expect(team((await as(admin).createLead(input(1, { programId: "prg_mba" }))).ownerId)).toBe("team_pg");
    expect(team((await as(admin).createLead(input(2, { qualification: "Graduate" }))).ownerId)).toBe("team_pg");
    expect(team((await as(admin).createLead(input(3))).ownerId)).toBe("team_ug");
    const created = await as(admin).createLead(input(4));
    const timeline = await as(admin).listActivities(created.id);
    expect(timeline.some((a) => /automatically \(UG Admissions, round robin\)/.test(a.notes))).toBe(true);
  });

  it("skips paused, inactive and full counsellors and leaves the lead unassigned when nobody is free", async () => {
    const { data, as, admin, input } = setup();
    const ug = data.users.filter((u) => u.role === "REP" && u.teamId === "team_ug");
    await as(admin).updateAssignmentSettings({ pausedUserIds: [ug[0].id] });
    ug[1].active = false;
    await as(admin).setUserCapacity(ug[2].id, 1); // already over the limit
    const owners = new Set<string | null>();
    for (let i = 0; i < 6; i++) owners.add((await as(admin).createLead(input(i))).ownerId);
    expect([...owners].sort()).toEqual([ug[3].id, ug[4].id].sort());
    await as(admin).updateAssignmentSettings({ pausedUserIds: ug.map((u) => u.id) });
    expect((await as(admin).createLead(input(9))).ownerId).toBeNull();
  });

  it("does nothing when switched off, and auto-assigns existing unowned leads on request", async () => {
    const { data, as, admin, ugManager, input } = setup();
    await as(admin).updateAssignmentSettings({ enabled: false });
    const lead = await as(admin).createLead(input(1, { programId: "prg_mba" }));
    expect(lead.ownerId).toBeNull();
    // A UG manager assigning it keeps it in the UG team, even though the rules would send it to PG.
    const res = await as(ugManager).autoAssign([lead.id]);
    expect(res.assigned).toHaveLength(1);
    expect(data.users.find((u) => u.id === res.assigned[0].ownerId)?.teamId).toBe("team_ug");
    // Now it has an owner, so it's skipped rather than reassigned.
    const again = await as(ugManager).autoAssign([lead.id]);
    expect(again).toEqual({ assigned: [], skipped: [{ leadId: lead.id, reason: "Already has an owner" }] });
  });

  it("lets only admins change settings, and only managers and admins auto-assign", async () => {
    const { as, rep, ugManager, data } = setup();
    await expect(as(ugManager).updateAssignmentSettings({ enabled: false })).rejects.toBeInstanceOf(PermissionError);
    await expect(as(rep).setUserCapacity(rep.id, 5)).rejects.toBeInstanceOf(PermissionError);
    await expect(as(rep).autoAssign([data.leads[0].id])).rejects.toBeInstanceOf(PermissionError);
    expect((await as(rep).getSettings()).assignment.method).toBe("ROUND_ROBIN");
  });

  it("rejects routing rules with unknown teams or values", async () => {
    const { as, admin } = setup();
    await expect(as(admin).updateAssignmentSettings({ rules: [{ id: "r", field: "source", value: "Radio", teamId: "team_ug" }] })).rejects.toThrow(/valid value/);
    await expect(as(admin).updateAssignmentSettings({ defaultTeamId: "team_x" })).rejects.toThrow(/Unknown team/);
  });
});

describe("scoring settings", () => {
  it("recalculates every lead when the rules change", async () => {
    const { data, as, admin } = setup();
    // A lead scoring under 100 loses exactly the phone points.
    const withPhone = data.leads.find((l) => l.phone && l.qualityScore < 100)!;
    const before = withPhone.qualityScore;
    const scoring = structuredClone(DEFAULT_SCORING);
    scoring.quality.phone = 0;
    const { updated } = await as(admin).updateScoringSettings(scoring);
    expect(updated).toBeGreaterThan(0);
    expect(withPhone.qualityScore).toBe(before - 25);
    expect((await as(admin).getSettings()).scoring.quality.phone).toBe(0);
    scoring.engagement.windowDays = 0;
    await expect(as(admin).updateScoringSettings(scoring)).rejects.toThrow(/1 to 365/);
  });
});
