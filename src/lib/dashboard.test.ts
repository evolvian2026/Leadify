import { describe, expect, it } from "vitest";
import {
  computeDashboard,
  formatHours,
  formatTick,
  median,
  niceTicks,
  ownerFilter,
  percentChange,
  rangeBuckets,
  resolveRange,
  type DashboardInput,
} from "./dashboard";
import {
  addWidget,
  defaultLayout,
  moveWidget,
  normalizeFilters,
  normalizeLayout,
  removeWidget,
  resizeWidget,
  snapSize,
} from "./dashboard-layout";
import { DEFAULT_NOW, generateDataset } from "./seed";

const now = new Date(2026, 11, 11, 12); // Fri 11 Dec 2026, noon

describe("date ranges", () => {
  it("resolves presets with a same-length comparison period", () => {
    const r = resolveRange("7d", now);
    expect(r.start).toEqual(new Date(2026, 11, 5));
    expect(r.prevStart).toEqual(new Date(2026, 10, 28));
    expect(r.prevEnd).toEqual(new Date(2026, 11, 4, 12));
    expect(rangeBuckets(r)).toHaveLength(7);
    expect(rangeBuckets(r).at(-1)!.end).toEqual(now);
  });

  it("uses weeks for 90 days and last month's same days for this month", () => {
    const q = resolveRange("90d", now);
    expect(q.bucket).toBe("week");
    expect(rangeBuckets(q)).toHaveLength(13);
    const m = resolveRange("mtd", now);
    expect(m.start).toEqual(new Date(2026, 11, 1));
    expect(m.prevStart).toEqual(new Date(2026, 10, 1));
    expect(m.prevEnd).toEqual(new Date(2026, 10, 11, 12));
    expect(rangeBuckets(m)).toHaveLength(11);
  });

  it("never runs last month's comparison into this month", () => {
    const m = resolveRange("mtd", new Date(2026, 2, 31, 9)); // 31 Mar; February is shorter
    expect(m.prevEnd).toEqual(new Date(2026, 2, 1));
  });
});

describe("helpers", () => {
  it("computes medians, changes and readable durations", () => {
    expect(median([])).toBeNull();
    expect(median([5, 1, 3])).toBe(3);
    expect(median([4, 1, 3, 2])).toBe(2.5);
    expect(percentChange(12, 10)).toBe(20);
    expect(percentChange(5, 0)).toBeNull();
    expect(formatHours(0.25)).toBe("15 min");
    expect(formatHours(5.25)).toBe("5.3 h");
    expect(formatHours(72)).toBe("3.0 days");
    expect(formatHours(null)).toBe("–");
  });

  it("makes clean axis ticks", () => {
    expect(niceTicks(9)).toEqual([0, 5, 10]);
    expect(niceTicks(23)).toEqual([0, 10, 20, 30]);
    expect(niceTicks(0)).toEqual([0, 1]);
    expect(niceTicks(1200)).toEqual([0, 500, 1000, 1500]);
    expect(formatTick(2000, 3000)).toBe("2,000");
    expect(formatTick(20_000, 30_000)).toBe("20K");
  });
});

describe("computeDashboard on the demo data", () => {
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
  const all = computeDashboard(
    input,
    { preset: "30d", teamId: "all", ownerId: "all" },
    DEFAULT_NOW,
  );

  it("keeps the numbers consistent across widgets", () => {
    const enquiries = all.kpis.enquiries.value!;
    expect(enquiries).toBeGreaterThan(200);
    expect(all.trend.reduce((n, b) => n + b.value, 0)).toBe(enquiries);
    expect(all.trend.reduce((n, b) => n + b.previous, 0)).toBe(
      all.kpis.enquiries.previous,
    );
    expect(all.byStage.reduce((n, s) => n + s.value, 0)).toBe(enquiries);
    expect(all.bySource.reduce((n, s) => n + s.value, 0)).toBe(enquiries);
    expect(all.funnel[0].value).toBe(enquiries);
    expect(all.enrolmentsByProgram.reduce((n, p) => n + p.value, 0)).toBe(
      all.kpis.enrolments.value,
    );
  });

  it("makes a funnel that only narrows", () => {
    for (let i = 1; i < all.funnel.length; i++)
      expect(all.funnel[i].value).toBeLessThanOrEqual(all.funnel[i - 1].value);
    expect(all.funnel.at(-1)!.value).toBeGreaterThan(0);
  });

  it("ranks the leaderboard and sums to the team totals", () => {
    const lb = all.leaderboard;
    expect(lb.length).toBeGreaterThanOrEqual(9);
    for (let i = 1; i < lb.length; i++)
      expect(lb[i].enrolments).toBeLessThanOrEqual(lb[i - 1].enrolments);
    expect(lb.reduce((n, r) => n + r.enrolments, 0)).toBe(
      all.kpis.enrolments.value,
    );
    expect(lb.reduce((n, r) => n + r.applications, 0)).toBe(
      all.kpis.applications.value,
    );
  });

  it("narrows every widget when the team or counsellor changes", () => {
    const ug = computeDashboard(
      input,
      { preset: "30d", teamId: "team_ug", ownerId: "all" },
      DEFAULT_NOW,
    );
    const pg = computeDashboard(
      input,
      { preset: "30d", teamId: "team_pg", ownerId: "all" },
      DEFAULT_NOW,
    );
    const none = computeDashboard(
      input,
      { preset: "30d", teamId: "all", ownerId: "unassigned" },
      DEFAULT_NOW,
    );
    expect(
      ug.kpis.enquiries.value! +
        pg.kpis.enquiries.value! +
        none.kpis.enquiries.value!,
    ).toBe(all.kpis.enquiries.value);
    expect(ug.kpis.activities.value! + pg.kpis.activities.value!).toBe(
      all.kpis.activities.value,
    );
    expect(
      ug.leaderboard.every(
        (r) => data.users.find((u) => u.id === r.userId)!.teamId === "team_ug",
      ),
    ).toBe(true);
    expect(none.leaderboard).toEqual([]);

    const rep = ug.leaderboard[0];
    const one = computeDashboard(
      input,
      { preset: "30d", teamId: "all", ownerId: rep.userId },
      DEFAULT_NOW,
    );
    expect(one.kpis.enquiries.value).toBe(rep.enquiries);
    expect(one.kpis.enrolments.value).toBe(rep.enrolments);
    expect(one.leaderboard.map((r) => r.userId)).toEqual([rep.userId]);
  });

  it("changes the numbers when the date range changes", () => {
    const week = computeDashboard(
      input,
      { preset: "7d", teamId: "all", ownerId: "all" },
      DEFAULT_NOW,
    );
    expect(week.kpis.enquiries.value).toBeLessThan(all.kpis.enquiries.value!);
    expect(week.trend).toHaveLength(7);
    expect(week.activityByType).toHaveLength(7);
  });

  it("measures speed to lead from the first contact", () => {
    expect(all.kpis.speedToLead.value).toBeGreaterThan(0);
  });

  it("filters by owner id", () => {
    const f = ownerFilter(
      { preset: "7d", teamId: "team_pg", ownerId: "all" },
      data.users,
    );
    expect(f(null)).toBe(false);
    expect(f(data.users.find((u) => u.teamId === "team_pg")!.id)).toBe(true);
    expect(f(data.users.find((u) => u.teamId === "team_ug")!.id)).toBe(false);
  });
});

describe("dashboard layouts", () => {
  it("gives counsellors and managers different defaults", () => {
    expect(defaultLayout("REP").map((w) => w.id)).toContain("tasks");
    expect(defaultLayout("REP").map((w) => w.id)).not.toContain("leaderboard");
    expect(defaultLayout("MANAGER").map((w) => w.id)).toContain("leaderboard");
  });

  it("cleans saved layouts", () => {
    expect(normalizeLayout("junk", "REP")).toEqual(defaultLayout("REP"));
    expect(
      normalizeLayout(
        [
          { id: "trend", size: 6 },
          { id: "trend", size: 12 },
          { id: "leaderboard", size: 12 },
          { id: "nope" },
          { id: "kpis", size: 5 },
        ],
        "REP",
      ),
    ).toEqual([
      { id: "trend", size: 6 },
      { id: "kpis", size: 8 },
    ]);
    expect(normalizeLayout([], "ADMIN")).toEqual([]);
  });

  it("moves, resizes, adds and removes widgets", () => {
    const l = defaultLayout("MANAGER");
    expect(moveWidget(l, "funnel", 0)[0].id).toBe("funnel");
    expect(moveWidget(l, "kpis", 99).at(-1)!.id).toBe("kpis");
    expect(
      resizeWidget(l, "funnel", 12).find((w) => w.id === "funnel")!.size,
    ).toBe(12);
    expect(resizeWidget(l, "kpis", 4).find((w) => w.id === "kpis")!.size).toBe(
      8,
    );
    expect(removeWidget(l, "funnel").some((w) => w.id === "funnel")).toBe(
      false,
    );
    expect(addWidget(removeWidget(l, "funnel"), "funnel").at(-1)).toEqual({
      id: "funnel",
      size: 6,
    });
    expect(snapSize(5, "funnel")).toBe(4);
    expect(snapSize(7.2, "funnel")).toBe(8);
    expect(snapSize(3, "leaderboard")).toBe(8);
  });

  it("cleans saved filters by role", () => {
    expect(
      normalizeFilters(
        { preset: "90d", teamId: "team_pg", ownerId: "u1" },
        "REP",
      ),
    ).toEqual({ preset: "90d", teamId: "all", ownerId: "all" });
    expect(
      normalizeFilters(
        { preset: "90d", teamId: "team_pg", ownerId: "u1" },
        "MANAGER",
      ),
    ).toEqual({ preset: "90d", teamId: "all", ownerId: "u1" });
    expect(
      normalizeFilters({ preset: "x", teamId: "team_pg" }, "ADMIN"),
    ).toEqual({ preset: "30d", teamId: "team_pg", ownerId: "all" });
  });
});

describe("manager leaderboard", () => {
  it("lists only the manager's team", () => {
    const data = generateDataset();
    const input: DashboardInput = { ...data, programs: data.programs };
    const d = computeDashboard(
      input,
      { preset: "30d", teamId: "all", ownerId: "all" },
      DEFAULT_NOW,
      "team_ug",
    );
    expect(d.leaderboard.length).toBeGreaterThan(0);
    expect(
      d.leaderboard.every(
        (r) => data.users.find((u) => u.id === r.userId)!.teamId === "team_ug",
      ),
    ).toBe(true);
  });
});
