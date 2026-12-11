import type { Task } from "./types";

const DAY_MS = 86_400_000;

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export function sameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}

/** Monday of the week containing `d` (weeks start on Monday, as is usual in India). */
export function startOfWeek(d: Date): Date {
  const x = startOfDay(d);
  const offset = (x.getDay() + 6) % 7;
  return addDays(x, -offset);
}

export type DueBucket = "overdue" | "today" | "tomorrow" | "next7" | "later";

export const BUCKET_LABELS: Record<DueBucket, string> = {
  overdue: "Overdue",
  today: "Today",
  tomorrow: "Tomorrow",
  next7: "Next 7 days",
  later: "Later",
};

/** Which group an open task falls into. "Today" means still to come today; anything past is overdue. */
export function dueBucket(dueAt: string, now = new Date()): DueBucket {
  const due = new Date(dueAt);
  if (due < now) return "overdue";
  const today = startOfDay(now);
  const days = Math.floor((startOfDay(due).getTime() - today.getTime()) / DAY_MS + 0.5);
  if (days <= 0) return "today";
  if (days === 1) return "tomorrow";
  if (days <= 7) return "next7";
  return "later";
}

export function groupByBucket(tasks: Task[], now = new Date()): { bucket: DueBucket; tasks: Task[] }[] {
  const order: DueBucket[] = ["overdue", "today", "tomorrow", "next7", "later"];
  const map = new Map<DueBucket, Task[]>(order.map((b) => [b, []]));
  for (const t of [...tasks].sort((a, b) => a.dueAt.localeCompare(b.dueAt))) map.get(dueBucket(t.dueAt, now))!.push(t);
  return order.map((bucket) => ({ bucket, tasks: map.get(bucket)! })).filter((g) => g.tasks.length);
}

export interface ReschedulePreset {
  id: string;
  label: string;
  at: Date;
}

const at = (d: Date, h: number, m = 0) => {
  const x = new Date(d);
  x.setHours(h, m, 0, 0);
  return x;
};

/** Quick reschedule choices relative to now. "Later today" only appears before 6 pm. */
export function reschedulePresets(now = new Date()): ReschedulePreset[] {
  const out: ReschedulePreset[] = [];
  if (now.getHours() < 18) {
    const later = new Date(now.getTime() + 2 * 3_600_000);
    later.setMinutes(later.getMinutes() < 30 ? 30 : 60, 0, 0);
    out.push({ id: "later", label: "Later today", at: later });
  }
  out.push({ id: "tomorrow", label: "Tomorrow morning", at: at(addDays(now, 1), 10) });
  out.push({ id: "2days", label: "In 2 days", at: at(addDays(now, 2), 10) });
  const daysToMonday = ((8 - now.getDay()) % 7) || 7;
  out.push({ id: "monday", label: "Next Monday", at: at(addDays(now, daysToMonday), 10) });
  out.push({ id: "week", label: "In a week", at: at(addDays(now, 7), 10) });
  return out;
}

/** Moves a date to another day, keeping its time of day. */
export function moveToDay(iso: string, day: Date): Date {
  const src = new Date(iso);
  const d = new Date(day);
  d.setHours(src.getHours(), src.getMinutes(), 0, 0);
  return d;
}

/** The 6×7 (or 5×7) grid of days shown for a month, Monday first. */
export function monthGrid(month: Date): Date[] {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = startOfWeek(first);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const days: Date[] = [];
  for (let d = start; d <= last || days.length % 7 !== 0; d = addDays(d, 1)) days.push(d);
  return days;
}
