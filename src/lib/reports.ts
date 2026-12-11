import { firstResponseHours, formatHours, median, ownerFilter, RANGE_LABELS, resolveRange, WORK_TYPES, type DashboardFilters, type DashboardInput, type RangePreset } from "./dashboard";
import type { Lead, Opportunity, Stage, User } from "./types";

/** Who is looking: managers see their team, counsellors themselves. */
export type Viewer = Pick<User, "id" | "role" | "teamId">;

// --- Filters ---------------------------------------------------------------------

export type ReportPreset = RangePreset | "all";
export const REPORT_PRESETS: ReportPreset[] = ["7d", "30d", "90d", "mtd", "all"];
export const REPORT_PRESET_LABELS: Record<ReportPreset, string> = { ...RANGE_LABELS, all: "All time" };

export interface ReportFilters extends Omit<DashboardFilters, "preset"> {
  preset: ReportPreset;
}

export function reportRange(preset: ReportPreset, now = new Date()): { start: Date; end: Date } {
  if (preset === "all") return { start: new Date(0), end: now };
  const r = resolveRange(preset, now);
  return { start: r.start, end: r.end };
}

// --- Tables ----------------------------------------------------------------------

export type CellFormat = "text" | "int" | "pct" | "inr" | "hours" | "score";

export interface ReportColumn {
  key: string;
  label: string;
  format: CellFormat;
  /** Shown under the table to explain how the number is worked out. */
  help?: string;
}

export type Cell = string | number | null;
export type ReportRow = Record<string, Cell>;

export interface ReportTable {
  columns: ReportColumn[];
  rows: ReportRow[];
  totals: ReportRow | null;
}

export const REPORT_IDS = ["sources", "counsellors", "stages", "programmes"] as const;
export type ReportId = (typeof REPORT_IDS)[number];
export const REPORT_TITLES: Record<ReportId, string> = {
  sources: "Source performance",
  counsellors: "Counsellor productivity",
  stages: "Stage conversion",
  programmes: "Programme-wise enrolments",
};

const ratio = (n: number, d: number) => (d ? n / d : null);

function within(iso: string | null | undefined, start: Date, end: Date) {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return t >= start.getTime() && t < end.getTime();
}

/** Shared slicing: what the filters let through, plus lookups the reports use. */
function slice(input: DashboardInput, filters: ReportFilters, now: Date) {
  const { start, end } = reportRange(filters.preset, now);
  const match = ownerFilter({ ...filters, preset: "30d" }, input.users);
  const leads = input.leads.filter((l) => match(l.ownerId));
  const opps = input.opportunities.filter((o) => match(o.ownerId));
  const oppStage = new Map(input.opportunityStages.map((s) => [s.id, s]));
  const won = (o: Opportunity) => oppStage.get(o.stageId)?.type === "WON";
  const lost = (o: Opportunity) => oppStage.get(o.stageId)?.type === "LOST";
  const appsByLead = new Map<string, Opportunity[]>();
  for (const o of input.opportunities) appsByLead.set(o.leadId, [...(appsByLead.get(o.leadId) ?? []), o]);
  const cohort = leads.filter((l) => within(l.createdAt, start, end));
  return { start, end, match, leads, opps, won, lost, appsByLead, cohort };
}

/**
 * How far a lead got, as an index into the open stages (opens.length = enrolled).
 * Lost leads get credit for what their activity and applications show.
 */
export function furthestStage(lead: Lead, opens: Stage[], stageType: Map<string, Stage["type"]>, apps: Opportunity[], won: (o: Opportunity) => boolean): number {
  const type = stageType.get(lead.stageId);
  if (type === "WON" || apps.some(won)) return opens.length;
  const at = opens.findIndex((s) => s.id === lead.stageId);
  let depth = at >= 0 ? at : 0;
  if (type === "LOST") depth = apps.length ? opens.length - 1 : lead.lastActivityAt ? Math.min(1, opens.length - 1) : 0;
  else if (apps.length) depth = Math.max(depth, opens.length - 1);
  return depth;
}

// --- Source performance ----------------------------------------------------------

export function sourcePerformance(input: DashboardInput, filters: ReportFilters, now = new Date()): ReportTable {
  const { cohort, appsByLead, won } = slice(input, filters, now);
  const bySource = new Map<string, Lead[]>();
  for (const l of cohort) bySource.set(l.source, [...(bySource.get(l.source) ?? []), l]);
  const contacted = (l: Lead) => !!l.lastActivityAt;
  const row = (name: string, ls: Lead[]): ReportRow => {
    const applied = ls.filter((l) => (appsByLead.get(l.id) ?? []).length > 0).length;
    const wonApps = ls.flatMap((l) => (appsByLead.get(l.id) ?? []).filter(won));
    const enrolled = new Set(wonApps.map((o) => o.leadId)).size;
    return {
      name,
      enquiries: ls.length,
      contacted: ratio(ls.filter(contacted).length, ls.length),
      applied,
      enrolled,
      conversion: ratio(enrolled, ls.length),
      quality: ls.length ? Math.round(ls.reduce((n, l) => n + l.qualityScore, 0) / ls.length) : null,
      value: wonApps.reduce((n, o) => n + o.value, 0),
    };
  };
  const rows = [...bySource].map(([s, ls]) => row(s, ls)).sort((a, b) => (b.enquiries as number) - (a.enquiries as number) || String(a.name).localeCompare(String(b.name)));
  return {
    columns: [
      { key: "name", label: "Source", format: "text" },
      { key: "enquiries", label: "Enquiries", format: "int", help: "Leads created in the period" },
      { key: "contacted", label: "Contacted", format: "pct", help: "Share of those enquiries with at least one logged activity" },
      { key: "applied", label: "Applied", format: "int", help: "Enquiries that started an application, whenever they did" },
      { key: "enrolled", label: "Enrolled", format: "int", help: "Enquiries from the period that have enrolled so far" },
      { key: "conversion", label: "Enquiry to enrolment", format: "pct" },
      { key: "quality", label: "Avg. quality", format: "score" },
      { key: "value", label: "Enrolled fees", format: "inr", help: "Fees of their enrolled applications" },
    ],
    rows,
    totals: cohort.length ? { ...row("All sources", cohort) } : null,
  };
}

// --- Counsellor productivity -------------------------------------------------------

export function counsellorProductivity(input: DashboardInput, filters: ReportFilters, now = new Date(), viewer: Viewer | null = null): ReportTable {
  const { start, end, match, leads, opps, won, cohort } = slice(input, filters, now);
  const openStages = new Set(input.stages.filter((s) => s.type === "OPEN").map((s) => s.id));
  const response = firstResponseHours(input.leads, input.activities);
  const acts = input.activities.filter((a) => WORK_TYPES.has(a.type) && within(a.createdAt, start, end));
  const nowMs = now.getTime();
  const counsellors =
    filters.ownerId === "unassigned"
      ? []
      : input.users.filter((u) => u.role === "REP" && match(u.id) && (!viewer || viewer.role === "ADMIN" || (viewer.role === "MANAGER" ? u.teamId === viewer.teamId : u.id === viewer.id)));
  const rows: ReportRow[] = counsellors
    .map((u) => {
      const mine = cohort.filter((l) => l.ownerId === u.id);
      const myActs = acts.filter((a) => a.createdById === u.id);
      const myTasks = input.tasks.filter((t) => t.assigneeId === u.id);
      const hours = mine.map((l) => response.get(l.id)).filter((h): h is number => h !== undefined);
      return {
        name: u.active ? u.name : `${u.name} (inactive)`,
        open: leads.filter((l) => l.ownerId === u.id && openStages.has(l.stageId)).length,
        enquiries: mine.length,
        calls: myActs.filter((a) => a.type === "CALL").length,
        emails: myActs.filter((a) => a.type === "EMAIL").length,
        meetings: myActs.filter((a) => a.type === "MEETING").length,
        tasksDone: myTasks.filter((t) => t.status === "DONE" && within(t.completedAt, start, end)).length,
        overdue: myTasks.filter((t) => t.status === "OPEN" && new Date(t.dueAt).getTime() < nowMs).length,
        applications: opps.filter((o) => o.ownerId === u.id && within(o.createdAt, start, end)).length,
        enrolments: opps.filter((o) => o.ownerId === u.id && won(o) && within(o.updatedAt, start, end)).length,
        response: median(hours),
        _active: u.active ? 1 : 0,
      } as ReportRow;
    })
    .filter((r) => r._active || (r.enquiries as number) + (r.calls as number) + (r.applications as number) + (r.enrolments as number) > 0)
    .map(({ _active, ...r }) => (void _active, r))
    .sort((a, b) => (b.enrolments as number) - (a.enrolments as number) || (b.applications as number) - (a.applications as number) || String(a.name).localeCompare(String(b.name)));

  const sum = (k: string) => rows.reduce((n, r) => n + ((r[k] as number) ?? 0), 0);
  const teamLeads = cohort.filter((l) => counsellors.some((u) => u.id === l.ownerId));
  return {
    columns: [
      { key: "name", label: "Counsellor", format: "text" },
      { key: "open", label: "Open leads now", format: "int" },
      { key: "enquiries", label: "New leads", format: "int", help: "Leads created in the period that they own" },
      { key: "calls", label: "Calls", format: "int" },
      { key: "emails", label: "Emails", format: "int" },
      { key: "meetings", label: "Meetings", format: "int" },
      { key: "tasksDone", label: "Tasks done", format: "int" },
      { key: "overdue", label: "Overdue now", format: "int" },
      { key: "applications", label: "Applications", format: "int" },
      { key: "enrolments", label: "Enrolments", format: "int" },
      { key: "response", label: "First response", format: "hours", help: "Median time from a new lead to its first call, email or meeting" },
    ],
    rows,
    totals: rows.length
      ? {
          name: "All counsellors",
          ...Object.fromEntries(["open", "enquiries", "calls", "emails", "meetings", "tasksDone", "overdue", "applications", "enrolments"].map((k) => [k, sum(k)])),
          response: median(teamLeads.map((l) => response.get(l.id)).filter((h): h is number => h !== undefined)),
        }
      : null,
  };
}

// --- Stage conversion -----------------------------------------------------------

export function stageConversion(input: DashboardInput, filters: ReportFilters, now = new Date()): ReportTable {
  const { cohort, appsByLead, won } = slice(input, filters, now);
  const stages = [...input.stages].sort((a, b) => a.order - b.order);
  const opens = stages.filter((s) => s.type === "OPEN");
  const stageType = new Map(stages.map((s) => [s.id, s.type]));
  const depths = cohort.map((l) => furthestStage(l, opens, stageType, appsByLead.get(l.id) ?? [], won));
  const reached = (i: number) => depths.filter((d) => d >= i).length;
  const total = cohort.length;
  const rows: ReportRow[] = opens.map((s, i) => ({
    name: s.name,
    reached: reached(i),
    reachedPct: ratio(reached(i), total),
    now: cohort.filter((l) => l.stageId === s.id).length,
    next: ratio(reached(i + 1), reached(i)),
  }));
  const wonStage = stages.find((s) => s.type === "WON");
  const lostStage = stages.find((s) => s.type === "LOST");
  if (wonStage) rows.push({ name: wonStage.name, reached: reached(opens.length), reachedPct: ratio(reached(opens.length), total), now: reached(opens.length), next: null });
  if (lostStage) {
    const n = cohort.filter((l) => l.stageId === lostStage.id).length;
    rows.push({ name: lostStage.name, reached: n, reachedPct: ratio(n, total), now: n, next: null });
  }
  return {
    columns: [
      { key: "name", label: "Stage", format: "text" },
      { key: "reached", label: "Reached", format: "int", help: "Enquiries from the period that got at least this far" },
      { key: "reachedPct", label: "Of enquiries", format: "pct" },
      { key: "now", label: "There now", format: "int" },
      { key: "next", label: "Moved on", format: "pct", help: "Share of those reaching the stage that reached the next one" },
    ],
    rows: total ? rows : [],
    totals: null,
  };
}

// --- Programme enrolments -----------------------------------------------------------

export function programmeEnrolments(input: DashboardInput, filters: ReportFilters, now = new Date()): ReportTable {
  const { start, end, opps, won, lost, cohort } = slice(input, filters, now);
  const decided = (o: Opportunity) => within(o.updatedAt, start, end);
  const row = (name: string, level: string, test: (programId: string | null) => boolean): ReportRow => {
    const mine = opps.filter((o) => test(o.programId));
    const enrolled = mine.filter((o) => won(o) && decided(o));
    const lostN = mine.filter((o) => lost(o) && decided(o)).length;
    return {
      name,
      level,
      enquiries: cohort.filter((l) => test(l.programId)).length,
      applications: mine.filter((o) => within(o.createdAt, start, end)).length,
      enrolled: enrolled.length,
      lost: lostN,
      winRate: ratio(enrolled.length, enrolled.length + lostN),
      value: enrolled.reduce((n, o) => n + o.value, 0),
    };
  };
  const LEVELS: Record<string, string> = { UG: "UG", PG: "PG", DIPLOMA: "Diploma", CERTIFICATE: "Certificate" };
  const rows = input.programs
    .map((p) => row(p.name, LEVELS[p.level] ?? p.level, (id) => id === p.id))
    .filter((r) => (r.enquiries as number) + (r.applications as number) + (r.enrolled as number) + (r.lost as number) > 0)
    .sort((a, b) => (b.enrolled as number) - (a.enrolled as number) || (b.applications as number) - (a.applications as number) || String(a.name).localeCompare(String(b.name)));
  return {
    columns: [
      { key: "name", label: "Programme", format: "text" },
      { key: "level", label: "Level", format: "text" },
      { key: "enquiries", label: "Enquiries", format: "int", help: "Leads created in the period interested in it" },
      { key: "applications", label: "Applications", format: "int", help: "Applications started in the period" },
      { key: "enrolled", label: "Enrolled", format: "int", help: "Applications enrolled in the period" },
      { key: "lost", label: "Lost", format: "int", help: "Applications lost in the period" },
      { key: "winRate", label: "Win rate", format: "pct", help: "Enrolled ÷ (enrolled + lost)" },
      { key: "value", label: "Enrolled fees", format: "inr" },
    ],
    rows,
    totals: rows.length ? { ...row("All programmes", "", (id) => id !== null), enquiries: cohort.filter((l) => l.programId).length } : null,
  };
}

export function buildReport(id: ReportId, input: DashboardInput, filters: ReportFilters, now = new Date(), viewer: Viewer | null = null): ReportTable {
  switch (id) {
    case "sources":
      return sourcePerformance(input, filters, now);
    case "counsellors":
      return counsellorProductivity(input, filters, now, viewer);
    case "stages":
      return stageConversion(input, filters, now);
    case "programmes":
      return programmeEnrolments(input, filters, now);
  }
}

// --- Formatting and CSV --------------------------------------------------------------

export function formatCell(v: Cell, format: CellFormat): string {
  if (v === null || v === undefined) return "–";
  if (typeof v === "string") return v;
  switch (format) {
    case "pct":
      return `${Math.round(v * 1000) / 10}%`;
    case "inr":
      return `₹${v.toLocaleString("en-IN")}`;
    case "hours":
      return formatHours(v);
    default:
      return v.toLocaleString("en-IN");
  }
}

/** Plain values for spreadsheets: percentages as numbers, rupees and hours unformatted. */
export function reportCsvRows(table: ReportTable): (string | number | null)[][] {
  const header = table.columns.map((c) => (c.format === "pct" ? `${c.label} (%)` : c.format === "inr" ? `${c.label} (INR)` : c.format === "hours" ? `${c.label} (hours)` : c.label));
  const plain = (r: ReportRow) =>
    table.columns.map((c) => {
      const v = r[c.key];
      if (v === null || v === undefined) return "";
      if (typeof v === "number") return c.format === "pct" ? Math.round(v * 1000) / 10 : c.format === "hours" ? Math.round(v * 10) / 10 : v;
      return v;
    });
  return [header, ...table.rows.map(plain), ...(table.totals ? [plain(table.totals)] : [])];
}

export function sortRows(rows: ReportRow[], key: string, dir: "asc" | "desc"): ReportRow[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const x = a[key];
    const y = b[key];
    if (x === y) return 0;
    if (x === null || x === undefined) return 1;
    if (y === null || y === undefined) return -1;
    return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * sign;
  });
}
