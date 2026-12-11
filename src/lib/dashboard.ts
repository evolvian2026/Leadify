import type {
  Activity,
  Lead,
  Opportunity,
  OpportunityStage,
  Program,
  Stage,
  Task,
  User,
} from "./types";
import { addDays, startOfDay } from "./tasks";

const DAY_MS = 86_400_000;

// --- Date ranges -----------------------------------------------------------------

export const RANGE_PRESETS = ["7d", "30d", "90d", "mtd"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];

export const RANGE_LABELS: Record<RangePreset, string> = {
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  mtd: "This month",
};

/** What the comparison period is called in deltas ("vs previous 7 days"). */
export const PREVIOUS_LABELS: Record<RangePreset, string> = {
  "7d": "previous 7 days",
  "30d": "previous 30 days",
  "90d": "previous 90 days",
  mtd: "same days last month",
};

export interface DateRange {
  preset: RangePreset;
  /** Inclusive start. */
  start: Date;
  /** Exclusive end (now). */
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  bucket: "day" | "week";
}

/** Resolves a preset into the current and the comparison period, ending now. */
export function resolveRange(preset: RangePreset, now = new Date()): DateRange {
  const today = startOfDay(now);
  if (preset === "mtd") {
    const start = new Date(today.getFullYear(), today.getMonth(), 1);
    const prevStart = new Date(today.getFullYear(), today.getMonth() - 1, 1);
    // Same elapsed time into last month, but never past its end.
    const elapsed = now.getTime() - start.getTime();
    const prevEnd = new Date(
      Math.min(prevStart.getTime() + elapsed, start.getTime()),
    );
    return { preset, start, end: now, prevStart, prevEnd, bucket: "day" };
  }
  const days = preset === "7d" ? 7 : preset === "30d" ? 30 : 90;
  const start = addDays(today, -(days - 1));
  const prevStart = addDays(start, -days);
  // Compare like with like: the previous period stops as far in as today has got.
  const prevEnd = new Date(
    prevStart.getTime() + (now.getTime() - start.getTime()),
  );
  return {
    preset,
    start,
    end: now,
    prevStart,
    prevEnd,
    bucket: days > 31 ? "week" : "day",
  };
}

export interface Bucket {
  start: Date;
  end: Date;
  label: string;
}

const dayFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
});

/** Days (or weeks for long ranges) from the range start to now. */
export function rangeBuckets(range: DateRange): Bucket[] {
  const step = range.bucket === "week" ? 7 : 1;
  const out: Bucket[] = [];
  for (let s = range.start; s < range.end; s = addDays(s, step)) {
    const e = addDays(s, step);
    out.push({
      start: s,
      end: e < range.end ? e : range.end,
      label: dayFmt.format(s),
    });
  }
  return out;
}

function within(iso: string | null | undefined, start: Date, end: Date) {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= start.getTime() && t < end.getTime();
}

// --- Filters ---------------------------------------------------------------------

export interface DashboardFilters {
  preset: RangePreset;
  /** "all" or a team id (admins only; managers are fixed to their team). */
  teamId: string;
  /** "all", "unassigned" or a user id. */
  ownerId: string;
}

export const DEFAULT_FILTERS: DashboardFilters = {
  preset: "30d",
  teamId: "all",
  ownerId: "all",
};

/** Returns a predicate for owner ids (lead owner, task assignee, application owner, activity author). */
export function ownerFilter(
  filters: DashboardFilters,
  users: User[],
): (ownerId: string | null) => boolean {
  if (filters.ownerId === "unassigned") return (id) => id === null;
  if (filters.ownerId !== "all") return (id) => id === filters.ownerId;
  if (filters.teamId !== "all") {
    const team = new Set(
      users.filter((u) => u.teamId === filters.teamId).map((u) => u.id),
    );
    return (id) => id !== null && team.has(id);
  }
  return () => true;
}

// --- Metrics ---------------------------------------------------------------------

export interface DashboardInput {
  leads: Lead[];
  activities: Activity[];
  tasks: Task[];
  opportunities: Opportunity[];
  stages: Stage[];
  opportunityStages: OpportunityStage[];
  programs: Program[];
  users: User[];
}

export interface Kpi {
  value: number | null;
  previous: number | null;
}

export interface FunnelStep {
  label: string;
  value: number;
}

export interface LeaderRow {
  userId: string;
  name: string;
  enquiries: number;
  activities: number;
  applications: number;
  enrolments: number;
  /** Median hours from enquiry to first contact; null when nothing to measure. */
  firstResponseHours: number | null;
}

export interface DashboardData {
  kpis: {
    enquiries: Kpi;
    applications: Kpi;
    enrolments: Kpi;
    activities: Kpi;
    speedToLead: Kpi;
  };
  trend: { label: string; start: Date; value: number; previous: number }[];
  byStage: { id: string; label: string; value: number }[];
  bySource: { id: string; label: string; value: number }[];
  funnel: FunnelStep[];
  pipeline: { id: string; label: string; count: number; value: number }[];
  enrolmentsByProgram: { id: string; label: string; value: number }[];
  activityByType: {
    label: string;
    start: Date;
    CALL: number;
    EMAIL: number;
    MEETING: number;
  }[];
  leaderboard: LeaderRow[];
  overdueByCounsellor: { id: string; label: string; value: number }[];
  dueToday: Task[];
  overdueNow: number;
}

/** Activity types that count as a counsellor working a lead. */
export const WORK_TYPES = new Set<Activity["type"]>([
  "CALL",
  "EMAIL",
  "MEETING",
  "NOTE",
]);
/** Activity types that count as contacting the student. */
const CONTACT_TYPES = new Set<Activity["type"]>(["CALL", "EMAIL", "MEETING"]);

export function median(values: number[]): number | null {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Hours from each lead's creation to its first contact, keyed by lead id. */
export function firstResponseHours(
  leads: Lead[],
  activities: Activity[],
): Map<string, number> {
  const created = new Map(
    leads.map((l) => [l.id, new Date(l.createdAt).getTime()]),
  );
  const first = new Map<string, number>();
  for (const a of activities) {
    if (!CONTACT_TYPES.has(a.type)) continue;
    const c = created.get(a.leadId);
    if (c === undefined) continue;
    const t = new Date(a.createdAt).getTime();
    if (t < c) continue;
    const prev = first.get(a.leadId);
    if (prev === undefined || t < prev) first.set(a.leadId, t);
  }
  const out = new Map<string, number>();
  for (const [id, t] of first) out.set(id, (t - created.get(id)!) / 3_600_000);
  return out;
}

/**
 * How far each lead got: 0 enquiry, 1 contacted, 2 counselled, 3 applied, 4 enrolled.
 * Lost leads keep the credit their activity and applications show.
 */
export function funnelDepth(
  lead: Lead,
  stageOrder: Record<string, number>,
  stageType: Record<string, string>,
  apps: Opportunity[],
  wonApp: (o: Opportunity) => boolean,
) {
  const order = stageOrder[lead.stageId] ?? 1;
  const type = stageType[lead.stageId];
  let depth = 0;
  if (lead.lastActivityAt || (type === "OPEN" && order >= 2)) depth = 1;
  if (type === "OPEN" && order >= 4) depth = 2;
  if (type === "WON") depth = 4;
  if (apps.length) depth = Math.max(depth, 3);
  if (apps.some(wonApp)) depth = 4;
  return depth;
}

export const FUNNEL_LABELS = [
  "Enquiries",
  "Contacted",
  "Counselled",
  "Applied",
  "Enrolled",
];

export function computeDashboard(
  input: DashboardInput,
  filters: DashboardFilters,
  now = new Date(),
  /** A manager's own team: the leaderboard lists only its counsellors. */
  viewerTeamId: string | null = null,
): DashboardData {
  const range = resolveRange(filters.preset, now);
  const match = ownerFilter(filters, input.users);
  const { start, end, prevStart, prevEnd } = range;

  const leads = input.leads.filter((l) => match(l.ownerId));
  const leadIds = new Set(leads.map((l) => l.id));
  // Unassigned leads have no author to match, so their activity follows the lead.
  const activities =
    filters.ownerId === "unassigned"
      ? input.activities.filter((a) => leadIds.has(a.leadId))
      : input.activities.filter((a) => match(a.createdById));
  const tasks = input.tasks.filter((t) => match(t.assigneeId));
  const opps = input.opportunities.filter((o) => match(o.ownerId));

  const oppStage = new Map(input.opportunityStages.map((s) => [s.id, s]));
  const isWon = (o: Opportunity) => oppStage.get(o.stageId)?.type === "WON";
  const enrolledIn = (o: Opportunity, s: Date, e: Date) =>
    isWon(o) && within(o.updatedAt, s, e);

  const periodLeads = leads.filter((l) => within(l.createdAt, start, end));
  const prevLeads = leads.filter((l) =>
    within(l.createdAt, prevStart, prevEnd),
  );
  const work = activities.filter((a) => WORK_TYPES.has(a.type));
  const response = firstResponseHours(input.leads, input.activities);
  const speed = (ls: Lead[]) =>
    median(
      ls
        .map((l) => response.get(l.id))
        .filter((h): h is number => h !== undefined),
    );

  const kpis = {
    enquiries: { value: periodLeads.length, previous: prevLeads.length },
    applications: {
      value: opps.filter((o) => within(o.createdAt, start, end)).length,
      previous: opps.filter((o) => within(o.createdAt, prevStart, prevEnd))
        .length,
    },
    enrolments: {
      value: opps.filter((o) => enrolledIn(o, start, end)).length,
      previous: opps.filter((o) => enrolledIn(o, prevStart, prevEnd)).length,
    },
    activities: {
      value: work.filter((a) => within(a.createdAt, start, end)).length,
      previous: work.filter((a) => within(a.createdAt, prevStart, prevEnd))
        .length,
    },
    speedToLead: { value: speed(periodLeads), previous: speed(prevLeads) },
  };

  // Trend: enquiries per bucket, with the matching bucket of the previous period.
  const buckets = rangeBuckets(range);
  const offset = start.getTime() - prevStart.getTime();
  const count = (rows: { createdAt: string }[], s: Date, e: Date) =>
    rows.reduce((n, r) => n + (within(r.createdAt, s, e) ? 1 : 0), 0);
  const trend = buckets.map((b) => {
    const ps = new Date(b.start.getTime() - offset);
    const pe = new Date(Math.min(b.end.getTime() - offset, prevEnd.getTime()));
    return {
      label: b.label,
      start: b.start,
      value: count(periodLeads, b.start, b.end),
      previous: count(prevLeads, ps, pe),
    };
  });

  const stages = [...input.stages].sort((a, b) => a.order - b.order);
  const byStage = stages.map((s) => ({
    id: s.id,
    label: s.name,
    value: periodLeads.filter((l) => l.stageId === s.id).length,
  }));

  // Sources are editable, so group by whatever the leads carry.
  const sourceCounts = new Map<string, number>();
  for (const l of periodLeads) sourceCounts.set(l.source, (sourceCounts.get(l.source) ?? 0) + 1);
  const bySource = [...sourceCounts]
    .map(([src, value]) => ({ id: src, label: src, value }))
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));

  // Funnel: the period's enquiries, by how far each one got.
  const appsByLead = new Map<string, Opportunity[]>();
  for (const o of input.opportunities)
    appsByLead.set(o.leadId, [...(appsByLead.get(o.leadId) ?? []), o]);
  const stageOrder = Object.fromEntries(
    input.stages.map((s) => [s.id, s.order]),
  );
  const stageType = Object.fromEntries(input.stages.map((s) => [s.id, s.type]));
  const depths = periodLeads.map((l) =>
    funnelDepth(l, stageOrder, stageType, appsByLead.get(l.id) ?? [], isWon),
  );
  const funnel = FUNNEL_LABELS.map((label, i) => ({
    label,
    value: depths.filter((d) => d >= i).length,
  }));

  // Applications started in the period, by where they are now.
  const periodOpps = opps.filter((o) => within(o.createdAt, start, end));
  const pipeline = [...input.opportunityStages]
    .sort((a, b) => a.order - b.order)
    .filter((s) => s.type === "OPEN")
    .map((s) => {
      const rows = periodOpps.filter((o) => o.stageId === s.id);
      return {
        id: s.id,
        label: s.name,
        count: rows.length,
        value: rows.reduce((n, o) => n + o.value, 0),
      };
    });

  const programName = new Map(input.programs.map((p) => [p.id, p.name]));
  const enrolled = opps.filter((o) => enrolledIn(o, start, end));
  const enrolmentsByProgram = input.programs
    .map((p) => ({
      id: p.id,
      label: programName.get(p.id)!,
      value: enrolled.filter((o) => o.programId === p.id).length,
    }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));

  const activityByType = buckets.map((b) => {
    const rows = activities.filter((a) => within(a.createdAt, b.start, b.end));
    const n = (t: Activity["type"]) => rows.filter((a) => a.type === t).length;
    return {
      label: b.label,
      start: b.start,
      CALL: n("CALL"),
      EMAIL: n("EMAIL"),
      MEETING: n("MEETING"),
    };
  });

  // Counsellors in view: active ones in the filter, plus anyone who owns numbers here.
  const counsellors = input.users.filter(
    (u) =>
      u.role === "REP" &&
      match(u.id) &&
      filters.ownerId !== "unassigned" &&
      (!viewerTeamId || u.teamId === viewerTeamId),
  );
  const leaderboard: LeaderRow[] = counsellors
    .map((u) => {
      const mine = periodLeads.filter((l) => l.ownerId === u.id);
      const row: LeaderRow = {
        userId: u.id,
        name: u.name,
        enquiries: mine.length,
        activities: work.filter(
          (a) => a.createdById === u.id && within(a.createdAt, start, end),
        ).length,
        applications: periodOpps.filter((o) => o.ownerId === u.id).length,
        enrolments: enrolled.filter((o) => o.ownerId === u.id).length,
        firstResponseHours: speed(mine),
      };
      return { row, active: u.active };
    })
    .filter(
      ({ row, active }) =>
        active ||
        row.enquiries + row.activities + row.applications + row.enrolments > 0,
    )
    .map(({ row }) => row)
    .sort(
      (a, b) =>
        b.enrolments - a.enrolments ||
        b.applications - a.applications ||
        b.activities - a.activities ||
        a.name.localeCompare(b.name),
    );

  const nowMs = now.getTime();
  const open = tasks.filter((t) => t.status === "OPEN");
  const overdueInPeriod = open.filter(
    (t) => within(t.dueAt, start, end) && new Date(t.dueAt).getTime() < nowMs,
  );
  const overdueByCounsellor = counsellors
    .map((u) => ({
      id: u.id,
      label: u.name,
      value: overdueInPeriod.filter((t) => t.assigneeId === u.id).length,
    }))
    .filter((r) => r.value > 0)
    .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label));

  const today = startOfDay(now);
  const tomorrow = new Date(today.getTime() + DAY_MS);
  const dueToday = open
    .filter((t) => within(t.dueAt, today, tomorrow))
    .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const overdueNow = open.filter(
    (t) => new Date(t.dueAt).getTime() < nowMs,
  ).length;

  return {
    kpis,
    trend,
    byStage,
    bySource,
    funnel,
    pipeline,
    enrolmentsByProgram,
    activityByType,
    leaderboard,
    overdueByCounsellor,
    dueToday,
    overdueNow,
  };
}

// --- Formatting ------------------------------------------------------------------

/** Signed percentage change, or null when there is nothing to compare with. */
export function percentChange(
  value: number | null,
  previous: number | null,
): number | null {
  if (value === null || previous === null || previous === 0) return null;
  return Math.round(((value - previous) / previous) * 100);
}

export function formatHours(h: number | null): string {
  if (h === null) return "–";
  if (h < 1) return `${Math.max(1, Math.round(h * 60))} min`;
  if (h < 48) return `${h < 10 ? h.toFixed(1) : Math.round(h)} h`;
  const d = h / 24;
  return `${d < 10 ? d.toFixed(1) : Math.round(d)} days`;
}

/** Clean axis ticks from 0 to at least `max`: 0/1/2/5 × 10ⁿ steps, about `count` of them. */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw)!;
  const ticks: number[] = [];
  for (let v = 0; v < max + step; v += step) {
    ticks.push(v);
    if (v >= max) break;
  }
  return ticks;
}

/** Axis tick text: full under 10,000, compact from there (one style per axis). */
export function formatTick(v: number, axisMax: number): string {
  if (axisMax < 10_000) return v.toLocaleString("en-IN");
  if (v >= 1_000_000) return `${+(v / 1_000_000).toFixed(1)}M`;
  return `${+(v / 1000).toFixed(1)}K`;
}
