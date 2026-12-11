import type { Opportunity, OpportunityStage } from "./types";
import { startOfDay } from "./tasks";

/** Fee weighted by the chance of enrolling. */
export function weightedValue(o: Pick<Opportunity, "value" | "probability">): number {
  return Math.round((o.value * o.probability) / 100);
}

export interface StageTotals {
  count: number;
  value: number;
  weighted: number;
}

/** Count, fee total and weighted total for each stage id. Every stage gets an entry. */
export function totalsByStage(opps: Opportunity[], stages: OpportunityStage[]): Map<string, StageTotals> {
  const m = new Map(stages.map((s) => [s.id, { count: 0, value: 0, weighted: 0 }]));
  for (const o of opps) {
    const t = m.get(o.stageId);
    if (!t) continue;
    t.count++;
    t.value += o.value;
    t.weighted += weightedValue(o);
  }
  return m;
}

export interface PipelineSummary {
  open: StageTotals;
  /** Won since the start of this month. */
  wonThisMonth: { count: number; value: number };
  /** Closed (won or lost) since the start of this month: won ÷ closed. Null when nothing closed. */
  winRate: number | null;
  /** Open applications whose expected decision date has passed. */
  overdue: number;
}

export function summarize(opps: Opportunity[], stages: OpportunityStage[], now = new Date()): PipelineSummary {
  const type = new Map(stages.map((s) => [s.id, s.type]));
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
  const today = startOfDay(now).toISOString();
  const open = { count: 0, value: 0, weighted: 0 };
  const won = { count: 0, value: 0 };
  let lost = 0;
  let overdue = 0;
  for (const o of opps) {
    const t = type.get(o.stageId);
    if (t === "OPEN") {
      open.count++;
      open.value += o.value;
      open.weighted += weightedValue(o);
      if (o.expectedCloseDate < today) overdue++;
    } else if (o.updatedAt >= monthStart) {
      if (t === "WON") {
        won.count++;
        won.value += o.value;
      } else if (t === "LOST") lost++;
    }
  }
  const closed = won.count + lost;
  return { open, wonThisMonth: won, winRate: closed ? Math.round((won.count / closed) * 100) : null, overdue };
}

/** True when an open application's expected decision date is before today. */
export function isPastClose(o: Pick<Opportunity, "expectedCloseDate">, stage: Pick<OpportunityStage, "type"> | undefined, now = new Date()): boolean {
  return stage?.type === "OPEN" && o.expectedCloseDate < startOfDay(now).toISOString();
}

/** Compact INR for column headers: ₹4.5L, ₹1.2Cr. */
export function formatInrShort(n: number): string {
  if (n >= 1e7) return `₹${trim(n / 1e7)}Cr`;
  if (n >= 1e5) return `₹${trim(n / 1e5)}L`;
  if (n >= 1e3) return `₹${trim(n / 1e3)}K`;
  return `₹${n}`;
}
const trim = (n: number) => (n >= 100 ? Math.round(n).toString() : n.toFixed(1).replace(/\.0$/, ""));

/** YYYY-MM-DD in local time, for date inputs. */
export function toDateInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
