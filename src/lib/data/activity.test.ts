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
  const mine = data.leads.find((l) => l.ownerId === rep.id && !l.lastActivityAt) ?? data.leads.find((l) => l.ownerId === rep.id)!;
  const theirs = data.leads.find((l) => l.ownerId === teammate.id)!;
  const as = (u: typeof rep) => new ScopedRepository(inner, u);
  return { data, inner, manager, rep, teammate, otherTeamRep, mine, theirs, as };
}

const inDays = (d: number) => new Date(Date.now() + d * 86_400_000).toISOString();

describe("logging activities", () => {
  it("adds a call to the timeline and raises engagement", async () => {
    const { as, rep, mine, inner } = setup();
    const before = mine.engagementScore;
    const act = await as(rep).logActivity(mine.id, { type: "CALL", outcome: "Connected", notes: "Discussed MBA fees" });
    const timeline = await inner.listActivities(mine.id);
    expect(timeline[0].id).toBe(act.id);
    expect(act.createdById).toBe(rep.id);
    expect(mine.engagementScore).toBeGreaterThan(before);
    expect(mine.lastActivityAt).toBe(act.createdAt);
  });

  it("requires an outcome for calls and notes for everything else", async () => {
    const { as, rep, mine } = setup();
    await expect(as(rep).logActivity(mine.id, { type: "CALL" })).rejects.toThrow(/how the call went/);
    await expect(as(rep).logActivity(mine.id, { type: "NOTE", notes: "  " })).rejects.toThrow(/Add some notes/);
  });

  it("accepts a past time but not a future one", async () => {
    const { as, rep, mine } = setup();
    const at = inDays(-2);
    const past = await as(rep).logActivity(mine.id, { type: "MEETING", notes: "Campus visit", at });
    expect(past.createdAt).toBe(at);
    await expect(as(rep).logActivity(mine.id, { type: "NOTE", notes: "x", at: inDays(1) })).rejects.toThrow(/future/);
  });

  it("stops a counsellor logging on someone else's lead", async () => {
    const { as, rep, theirs } = setup();
    await expect(as(rep).logActivity(theirs.id, { type: "NOTE", notes: "hi" })).rejects.toBeInstanceOf(PermissionError);
  });
});

describe("tasks on a lead", () => {
  it("gives a counsellor's task to themselves, whoever they name", async () => {
    const { as, rep, teammate, mine } = setup();
    const t = await as(rep).createTask({ leadId: mine.id, title: "Call back", type: "CALL", dueAt: inDays(1), assigneeId: teammate.id });
    expect(t.assigneeId).toBe(rep.id);
    expect(t.status).toBe("OPEN");
  });

  it("lets a manager give a task to their team but not another team", async () => {
    const { as, manager, teammate, otherTeamRep, theirs } = setup();
    const t = await as(manager).createTask({ leadId: theirs.id, title: "Counselling", type: "COUNSELLING", dueAt: inDays(2), assigneeId: teammate.id });
    expect(t.assigneeId).toBe(teammate.id);
    await expect(
      as(manager).createTask({ leadId: theirs.id, title: "x", type: "CALL", dueAt: inDays(1), assigneeId: otherTeamRep.id }),
    ).rejects.toBeInstanceOf(PermissionError);
  });

  it("completes and reopens a task, only for people who can see it", async () => {
    const { as, rep, teammate, mine } = setup();
    const t = await as(rep).createTask({ leadId: mine.id, title: "Send brochure", type: "FOLLOW_UP", dueAt: inDays(1) });
    const done = await as(rep).setTaskStatus(t.id, "DONE");
    expect(done.completedAt).not.toBeNull();
    expect((await as(rep).setTaskStatus(t.id, "OPEN")).completedAt).toBeNull();
    await expect(as(teammate).setTaskStatus(t.id, "DONE")).rejects.toBeInstanceOf(PermissionError);
  });

  it("rejects a task without a title or due date", async () => {
    const { as, rep, mine } = setup();
    await expect(as(rep).createTask({ leadId: mine.id, title: "", type: "CALL", dueAt: inDays(1) })).rejects.toThrow(/title/);
    await expect(as(rep).createTask({ leadId: mine.id, title: "x", type: "CALL", dueAt: "" })).rejects.toThrow(/due date/);
  });
});

describe("field history", () => {
  it("records each changed field with old and new values", async () => {
    const { as, manager, teammate, mine } = setup();
    const before = { city: mine.city, stageId: mine.stageId, ownerId: mine.ownerId };
    await as(manager).updateLead(mine.id, { city: "Bhopal", stageId: "stg_counselled", ownerId: teammate.id });
    const changes = await as(manager).listFieldChanges(mine.id);
    const byField = Object.fromEntries(changes.map((c) => [c.field, c]));
    expect(changes.every((c) => ["city", "stageId", "ownerId"].includes(c.field))).toBe(true);
    expect(byField.city).toMatchObject({ from: before.city, to: "Bhopal", changedById: manager.id });
    if (before.stageId !== "stg_counselled") expect(byField.stageId).toMatchObject({ from: before.stageId, to: "stg_counselled" });
    expect(byField.ownerId).toMatchObject({ from: before.ownerId, to: teammate.id });
  });

  it("records bulk changes and hides history from people who can't see the lead", async () => {
    const { as, manager, otherTeamRep, mine } = setup();
    await as(manager).bulkUpdateLeads([mine.id], { stageId: mine.stageId === "stg_lost" ? "stg_new" : "stg_lost" });
    expect(await as(manager).listFieldChanges(mine.id)).toHaveLength(1);
    expect(await as(otherTeamRep).listFieldChanges(mine.id)).toEqual([]);
  });
});

describe("updating tasks", () => {
  it("reschedules and edits a counsellor's own task", async () => {
    const { as, rep, mine } = setup();
    const t = await as(rep).createTask({ leadId: mine.id, title: "Call", type: "CALL", dueAt: inDays(1) });
    const due = inDays(3);
    const u = await as(rep).updateTask(t.id, { dueAt: due, title: "Call about hostel", priority: "HIGH" });
    expect(u).toMatchObject({ dueAt: due, title: "Call about hostel", priority: "HIGH", assigneeId: rep.id });
  });

  it("only lets managers reassign, and only within their team", async () => {
    const { as, rep, manager, teammate, otherTeamRep, mine } = setup();
    const t = await as(rep).createTask({ leadId: mine.id, title: "Call", type: "CALL", dueAt: inDays(1) });
    await expect(as(rep).updateTask(t.id, { assigneeId: teammate.id })).rejects.toBeInstanceOf(PermissionError);
    await expect(as(manager).updateTask(t.id, { assigneeId: otherTeamRep.id })).rejects.toBeInstanceOf(PermissionError);
    expect((await as(manager).updateTask(t.id, { assigneeId: teammate.id })).assigneeId).toBe(teammate.id);
    // Now the original counsellor can no longer see or change it.
    await expect(as(rep).updateTask(t.id, { title: "x" })).rejects.toBeInstanceOf(PermissionError);
  });

  it("rejects an empty title or a bad date", async () => {
    const { as, rep, mine } = setup();
    const t = await as(rep).createTask({ leadId: mine.id, title: "Call", type: "CALL", dueAt: inDays(1) });
    await expect(as(rep).updateTask(t.id, { title: " " })).rejects.toThrow(/title/);
    await expect(as(rep).updateTask(t.id, { dueAt: "soon" })).rejects.toThrow(/due date/);
  });
});

describe("recent activities", () => {
  it("lists only activities on visible leads, newest first, with filters", async () => {
    const { as, rep, teammate, mine, theirs, inner } = setup();
    await as(rep).logActivity(mine.id, { type: "NOTE", notes: "Mine" });
    await as(teammate).logActivity(theirs.id, { type: "NOTE", notes: "Theirs" });
    const recent = await as(rep).listRecentActivities({ limit: 50 });
    expect(recent[0].notes).toBe("Mine");
    expect(recent.every((a) => a.leadId !== theirs.id)).toBe(true);
    expect(recent.map((a) => a.createdAt)).toEqual([...recent.map((a) => a.createdAt)].sort().reverse());
    const since = new Date(Date.now() - 60_000).toISOString();
    expect((await as(rep).listRecentActivities({ since, createdById: rep.id })).map((a) => a.notes)).toEqual(["Mine"]);
    expect((await inner.listRecentActivities({ since })).length).toBe(2);
    expect((await as(rep).listRecentActivities({ limit: 3 })).length).toBe(3);
  });
});
