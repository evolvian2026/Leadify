import { describe, expect, it } from "vitest";
import { computeDashboard, type DashboardInput } from "./dashboard";
import {
  buildReport,
  counsellorProductivity,
  formatCell,
  programmeEnrolments,
  reportCsvRows,
  reportRange,
  sortRows,
  sourcePerformance,
  stageConversion,
  type ReportFilters,
} from "./reports";
import { DEFAULT_NOW, generateDataset } from "./seed";

const data = generateDataset();
const input: DashboardInput = {
  leads: data.leads,
  activities: data.activities,
  tasks: data.tasks,
  opportunities: data.opportunities,
  stages: data.stages,
  opportunityStages: data.opportunityStages,
  programs: data.programs,
  users: data.users,
};
const f30: ReportFilters = { preset: "30d", teamId: "all", ownerId: "all" };
const dash = computeDashboard(input, { preset: "30d", teamId: "all", ownerId: "all" }, DEFAULT_NOW);
const num = (v: unknown) => v as number;

describe("report ranges", () => {
  it("adds all time to the dashboard presets", () => {
    expect(reportRange("all", DEFAULT_NOW).start.getTime()).toBe(0);
    expect(reportRange("7d", DEFAULT_NOW).end).toEqual(DEFAULT_NOW);
  });
});

describe("source performance", () => {
  const t = sourcePerformance(input, f30, DEFAULT_NOW);

  it("agrees with the dashboard", () => {
    expect(num(t.totals!.enquiries)).toBe(dash.kpis.enquiries.value);
    expect(t.rows.reduce((n, r) => n + num(r.enquiries), 0)).toBe(num(t.totals!.enquiries));
    expect(t.rows.reduce((n, r) => n + num(r.enrolled), 0)).toBe(num(t.totals!.enrolled));
  });

  it("keeps rates sensible and sorts by volume", () => {
    for (const r of t.rows) {
      expect(num(r.applied)).toBeLessThanOrEqual(num(r.enquiries));
      expect(num(r.enrolled)).toBeLessThanOrEqual(num(r.applied));
      expect(num(r.contacted)).toBeGreaterThanOrEqual(0);
      expect(num(r.contacted)).toBeLessThanOrEqual(1);
    }
    const volumes = t.rows.map((r) => num(r.enquiries));
    expect(volumes).toEqual([...volumes].sort((a, b) => b - a));
  });

  it("honours the team filter", () => {
    const team = data.teams[0];
    const scoped = sourcePerformance(input, { ...f30, teamId: team.id }, DEFAULT_NOW);
    const members = new Set(data.users.filter((u) => u.teamId === team.id).map((u) => u.id));
    const created = data.leads.filter(
      (l) => l.ownerId && members.has(l.ownerId) && new Date(l.createdAt) >= reportRange("30d", DEFAULT_NOW).start,
    ).length;
    expect(num(scoped.totals!.enquiries)).toBe(created);
  });
});

describe("counsellor productivity", () => {
  const t = counsellorProductivity(input, f30, DEFAULT_NOW);

  it("lists counsellors with totals that add up", () => {
    const reps = data.users.filter((u) => u.role === "REP" && u.active);
    expect(t.rows.length).toBeGreaterThanOrEqual(reps.length);
    for (const k of ["calls", "emails", "meetings", "applications", "enrolments", "overdue"]) {
      expect(t.rows.reduce((n, r) => n + num(r[k]), 0)).toBe(num(t.totals![k]));
    }
    expect(num(t.totals!.calls)).toBeGreaterThan(0);
  });

  it("shows managers their team and counsellors themselves", () => {
    const manager = data.users.find((u) => u.role === "MANAGER")!;
    const team = counsellorProductivity(input, f30, DEFAULT_NOW, manager);
    const names = new Set(data.users.filter((u) => u.teamId === manager.teamId && u.role === "REP").map((u) => u.name));
    expect(team.rows.length).toBeGreaterThan(0);
    expect(team.rows.every((r) => names.has(String(r.name).replace(" (inactive)", "")))).toBe(true);

    const rep = data.users.find((u) => u.role === "REP" && u.active)!;
    const self = counsellorProductivity(input, f30, DEFAULT_NOW, rep);
    expect(self.rows.map((r) => r.name)).toEqual([rep.name]);
  });

  it("has nobody to list for unassigned leads", () => {
    expect(counsellorProductivity(input, { ...f30, ownerId: "unassigned" }, DEFAULT_NOW).rows).toEqual([]);
  });
});

describe("stage conversion", () => {
  const t = stageConversion(input, { ...f30, preset: "90d" }, DEFAULT_NOW);
  const opens = data.stages.filter((s) => s.type === "OPEN");

  it("starts with every enquiry and never grows down the funnel", () => {
    const enquiries = sourcePerformance(input, { ...f30, preset: "90d" }, DEFAULT_NOW).totals!.enquiries;
    expect(t.rows[0].reached).toBe(enquiries);
    const reached = t.rows.slice(0, opens.length + 1).map((r) => num(r.reached));
    expect(reached).toEqual([...reached].sort((a, b) => b - a));
    expect(t.rows).toHaveLength(opens.length + 2);
  });

  it("splits current positions across the stages", () => {
    expect(t.rows.reduce((n, r) => n + num(r.now), 0)).toBeLessThanOrEqual(num(t.rows[0].reached) + num(t.rows.at(-2)!.now));
    expect(t.rows.filter((r, i) => i < opens.length).every((r) => r.next === null || (num(r.next) >= 0 && num(r.next) <= 1))).toBe(true);
  });
});

describe("programme enrolments", () => {
  const t = programmeEnrolments(input, f30, DEFAULT_NOW);

  it("matches the dashboard's enrolments and has a win rate", () => {
    expect(num(t.totals!.enrolled)).toBe(dash.kpis.enrolments.value);
    expect(t.rows.reduce((n, r) => n + num(r.enrolled), 0)).toBe(num(t.totals!.enrolled));
    for (const r of t.rows) {
      const decided = num(r.enrolled) + num(r.lost);
      expect(r.winRate).toBe(decided ? num(r.enrolled) / decided : null);
    }
  });
});

describe("formatting and export", () => {
  it("formats cells", () => {
    expect(formatCell(null, "int")).toBe("–");
    expect(formatCell(0.256, "pct")).toBe("25.6%");
    expect(formatCell(150000, "inr")).toBe("₹1,50,000");
    expect(formatCell(1234, "int")).toBe("1,234");
  });

  it("exports plain numbers with units in the headers", () => {
    const t = buildReport("sources", input, f30, DEFAULT_NOW);
    const csv = reportCsvRows(t);
    expect(csv[0]).toContain("Contacted (%)");
    expect(csv[0]).toContain("Enrolled fees (INR)");
    expect(csv).toHaveLength(t.rows.length + 2);
    expect(csv.at(-1)![0]).toBe("All sources");
    const pct = csv[1][csv[0].indexOf("Contacted (%)")];
    expect(typeof pct).toBe("number");
  });

  it("sorts with blanks last", () => {
    const rows = [{ name: "a", v: 2 }, { name: "b", v: null }, { name: "c", v: 5 }];
    expect(sortRows(rows, "v", "desc").map((r) => r.name)).toEqual(["c", "a", "b"]);
    expect(sortRows(rows, "v", "asc").map((r) => r.name)).toEqual(["a", "c", "b"]);
  });
});
