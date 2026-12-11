import { describe, expect, it } from "vitest";
import { OPPORTUNITY_STAGES, STAGES } from "./seed";
import type { Activity, Lead, Opportunity, Task } from "./types";
import { applicationQueues, dayProgress, leadQueues, openStageIds, sortLeads, taskQueue } from "./workspace";

const now = new Date(2026, 11, 11, 12); // Fri 11 Dec 2026, noon
const at = (d: number, h = 10) => new Date(2026, 11, d, h).toISOString();
const lead = (p: Partial<Lead>): Lead =>
  ({
    id: "l",
    firstName: "A",
    lastName: "B",
    stageId: "stg_contacted",
    ownerId: "u1",
    createdAt: at(1),
    lastActivityAt: at(10),
    qualityScore: 80,
    engagementScore: 10,
    ...p,
  }) as Lead;
const open = openStageIds(STAGES);

describe("workspace queues", () => {
  it("puts open leads in the right queues", () => {
    expect([...leadQueues(lead({}), open, now)]).toEqual(["open"]);
    expect(leadQueues(lead({ createdAt: at(5), lastActivityAt: null }), open, now)).toEqual(new Set(["open", "new", "never"]));
    expect(leadQueues(lead({ createdAt: at(4) }), open, now).has("new")).toBe(false);
    expect(leadQueues(lead({ lastActivityAt: at(3) }), open, now).has("cold")).toBe(true);
    expect(leadQueues(lead({ lastActivityAt: at(5) }), open, now).has("cold")).toBe(false);
    expect(leadQueues(lead({ engagementScore: 40, ownerId: null }), open, now)).toEqual(new Set(["open", "engaged", "unassigned"]));
    expect(leadQueues(lead({ stageId: "stg_enrolled", lastActivityAt: null }), open, now).size).toBe(0);
  });

  it("orders never-contacted students first come, first served and going-cold longest silent first", () => {
    const a = lead({ id: "a", createdAt: at(3), lastActivityAt: at(2) });
    const b = lead({ id: "b", createdAt: at(1), lastActivityAt: at(4) });
    expect(sortLeads([a, b], "never").map((l) => l.id)).toEqual(["b", "a"]);
    expect(sortLeads([b, a], "cold").map((l) => l.id)).toEqual(["a", "b"]);
  });

  it("buckets tasks by when they're due", () => {
    const t = (p: Partial<Task>) => ({ status: "OPEN", completedAt: null, dueAt: at(11, 15), ...p }) as Task;
    expect(taskQueue(t({ dueAt: at(11, 9) }), now)).toBe("overdue");
    expect(taskQueue(t({}), now)).toBe("today");
    expect(taskQueue(t({ dueAt: at(18) }), now)).toBe("upcoming");
    expect(taskQueue(t({ dueAt: at(19) }), now)).toBeNull();
    expect(taskQueue(t({ status: "DONE", completedAt: at(11, 8) }), now)).toBe("done");
    expect(taskQueue(t({ status: "DONE", completedAt: at(10, 8) }), now)).toBeNull();
  });

  it("buckets open applications by decision date and stage", () => {
    const st = (id: string) => OPPORTUNITY_STAGES.find((s) => s.id === id);
    const o = (p: Partial<Opportunity>) => ({ stageId: "ost_docs", expectedCloseDate: new Date(2026, 11, 30).toISOString(), ...p }) as Opportunity;
    expect(applicationQueues(o({}), st("ost_docs"), now)).toEqual(new Set(["open"]));
    expect(applicationQueues(o({ expectedCloseDate: new Date(2026, 11, 9).toISOString() }), st("ost_docs"), now)).toEqual(new Set(["open", "overdue"]));
    expect(applicationQueues(o({ expectedCloseDate: new Date(2026, 11, 17).toISOString() }), st("ost_offer"), now)).toEqual(
      new Set(["open", "week", "closing"]),
    );
    expect(applicationQueues(o({ expectedCloseDate: new Date(2026, 11, 18).toISOString() }), st("ost_docs"), now).has("week")).toBe(false);
    expect(applicationQueues(o({}), st("ost_enrolled"), now).size).toBe(0);
  });

  it("counts today's progress for one user", () => {
    const acts = [
      { createdById: "u1", type: "CALL", createdAt: at(11, 9) },
      { createdById: "u1", type: "NOTE", createdAt: at(11, 10) },
      { createdById: "u1", type: "STAGE_CHANGE", createdAt: at(11, 10) },
      { createdById: "u1", type: "CALL", createdAt: at(10, 10) },
      { createdById: "u2", type: "CALL", createdAt: at(11, 10) },
    ] as Activity[];
    const tasks = [
      { assigneeId: "u1", status: "DONE", completedAt: at(11, 9), dueAt: at(11, 9) },
      { assigneeId: "u1", status: "OPEN", completedAt: null, dueAt: at(9) },
      { assigneeId: "u1", status: "OPEN", completedAt: null, dueAt: at(11, 18) },
      { assigneeId: "u1", status: "OPEN", completedAt: null, dueAt: at(12, 9) },
      { assigneeId: "u2", status: "OPEN", completedAt: null, dueAt: at(11, 9) },
    ] as Task[];
    expect(dayProgress(acts, tasks, "u1", now)).toEqual({ calls: 1, activities: 2, tasksDone: 1, tasksRemaining: 2 });
  });
});
