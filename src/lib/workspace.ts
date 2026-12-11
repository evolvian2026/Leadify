import { isPastClose } from "./pipeline";
import { addDays, startOfDay } from "./tasks";
import type { Activity, Lead, Opportunity, OpportunityStage, Stage, Task } from "./types";

const DAY_MS = 86_400_000;

export type QueueTab = "leads" | "tasks" | "activities" | "applications";

export const LEAD_QUEUES = {
  new: "New this week",
  never: "Never contacted",
  engaged: "Engaged",
  cold: "Going cold",
  unassigned: "Unassigned",
  open: "All open",
} as const;
export type LeadQueue = keyof typeof LEAD_QUEUES;

export const TASK_QUEUES = { overdue: "Overdue", today: "Due today", upcoming: "Next 7 days", done: "Done today" } as const;
export type TaskQueue = keyof typeof TASK_QUEUES;

export const ACTIVITY_QUEUES = { today: "Today", week: "Last 7 days" } as const;
export type ActivityQueue = keyof typeof ACTIVITY_QUEUES;

export const APPLICATION_QUEUES = { overdue: "Decision overdue", week: "Decision this week", closing: "Offer and fee stage", open: "All open" } as const;
export type ApplicationQueue = keyof typeof APPLICATION_QUEUES;

/** Engagement at or above this counts as an engaged student. */
export const ENGAGED_SCORE = 25;
/** No activity for this many days counts as going cold. */
export const COLD_DAYS = 7;

/** Which queues a lead belongs to. Only open leads are in any queue. */
export function leadQueues(lead: Lead, openStages: Set<string>, now = new Date()): Set<LeadQueue> {
  const q = new Set<LeadQueue>();
  if (!openStages.has(lead.stageId)) return q;
  q.add("open");
  if (new Date(lead.createdAt).getTime() >= startOfDay(now).getTime() - 6 * DAY_MS) q.add("new");
  if (!lead.lastActivityAt) q.add("never");
  else if (new Date(lead.lastActivityAt).getTime() < now.getTime() - COLD_DAYS * DAY_MS) q.add("cold");
  if (lead.engagementScore >= ENGAGED_SCORE) q.add("engaged");
  if (!lead.ownerId) q.add("unassigned");
  return q;
}

/**
 * Order within a lead queue: new and never-contacted students oldest first (first come,
 * first served); going cold longest-silent first; the rest by quality then engagement.
 */
export function sortLeads(leads: Lead[], queue: LeadQueue): Lead[] {
  const by = {
    new: (a: Lead, b: Lead) => a.createdAt.localeCompare(b.createdAt),
    never: (a: Lead, b: Lead) => a.createdAt.localeCompare(b.createdAt),
    cold: (a: Lead, b: Lead) => (a.lastActivityAt ?? "").localeCompare(b.lastActivityAt ?? ""),
    engaged: (a: Lead, b: Lead) => b.engagementScore - a.engagementScore || b.qualityScore - a.qualityScore,
    unassigned: (a: Lead, b: Lead) => a.createdAt.localeCompare(b.createdAt),
    open: (a: Lead, b: Lead) => b.qualityScore - a.qualityScore || b.engagementScore - a.engagementScore,
  }[queue];
  return [...leads].sort(by);
}

export function taskQueue(task: Task, now = new Date()): TaskQueue | null {
  const today = startOfDay(now);
  const due = new Date(task.dueAt);
  if (task.status === "DONE") return task.completedAt && new Date(task.completedAt) >= today ? "done" : null;
  if (due < now) return "overdue";
  if (due < addDays(today, 1)) return "today";
  if (due < addDays(today, 8)) return "upcoming";
  return null;
}

export function sortTasks(tasks: Task[], queue: TaskQueue): Task[] {
  return [...tasks].sort((a, b) => (queue === "done" ? (b.completedAt ?? "").localeCompare(a.completedAt ?? "") : a.dueAt.localeCompare(b.dueAt)));
}

export function activityQueues(a: Activity, now = new Date()): Set<ActivityQueue> {
  const q = new Set<ActivityQueue>();
  const at = new Date(a.createdAt);
  if (at >= startOfDay(now)) q.add("today");
  if (at.getTime() >= startOfDay(now).getTime() - 6 * DAY_MS) q.add("week");
  return q;
}

export function applicationQueues(o: Opportunity, stage: OpportunityStage | undefined, now = new Date()): Set<ApplicationQueue> {
  const q = new Set<ApplicationQueue>();
  if (stage?.type !== "OPEN") return q;
  q.add("open");
  if (isPastClose(o, stage, now)) q.add("overdue");
  else if (new Date(o.expectedCloseDate) < addDays(startOfDay(now), 7)) q.add("week");
  if (stage.probability >= 75) q.add("closing");
  return q;
}

export function sortApplications(opps: Opportunity[]): Opportunity[] {
  return [...opps].sort((a, b) => a.expectedCloseDate.localeCompare(b.expectedCloseDate));
}

/** Counts of the user's own work today, for the progress strip. */
export function dayProgress(activities: Activity[], tasks: Task[], userId: string, now = new Date()) {
  const today = startOfDay(now).toISOString();
  const mine = activities.filter((a) => a.createdById === userId && a.createdAt >= today);
  const myTasks = tasks.filter((t) => t.assigneeId === userId);
  const doneToday = myTasks.filter((t) => t.status === "DONE" && (t.completedAt ?? "") >= today).length;
  const tomorrow = addDays(startOfDay(now), 1).toISOString();
  // Still to do today: anything open that is due before tomorrow (overdue included).
  const remaining = myTasks.filter((t) => t.status === "OPEN" && t.dueAt < tomorrow).length;
  return {
    calls: mine.filter((a) => a.type === "CALL").length,
    activities: mine.filter((a) => a.type !== "SYSTEM" && a.type !== "STAGE_CHANGE").length,
    tasksDone: doneToday,
    tasksRemaining: remaining,
  };
}

export function openStageIds(stages: Stage[]): Set<string> {
  return new Set(stages.filter((s) => s.type === "OPEN").map((s) => s.id));
}
