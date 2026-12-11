import { describe, expect, it } from "vitest";
import { openLeadCounts, pickCounsellor, routeTeam } from "./assignment";
import { PROGRAMS } from "./seed";
import { DEFAULT_ASSIGNMENT, type User } from "./types";

const rep = (id: string, p: Partial<User> = {}): User => ({
  id,
  name: id,
  email: `${id}@x.test`,
  role: "REP",
  teamId: "t1",
  active: true,
  maxOpenLeads: 10,
  ...p,
});
const users = [rep("a"), rep("b"), rep("c"), rep("x", { teamId: "t2" }), rep("m", { role: "MANAGER" })];
const base = { method: "ROUND_ROBIN" as const, pausedUserIds: [] as string[], lastAssigned: {} as Record<string, string> };

describe("routing", () => {
  it("uses the first matching rule, then the default team", () => {
    const route = (p: Partial<Parameters<typeof routeTeam>[0]>) =>
      routeTeam({ programId: null, qualification: "Class 12", source: "Website", ...p }, DEFAULT_ASSIGNMENT, PROGRAMS);
    expect(route({ programId: "prg_mba" })).toEqual({ teamId: "team_pg", ruleId: "rule_pg_level" });
    expect(route({ programId: "prg_bba", qualification: "Working Professional" })).toEqual({ teamId: "team_pg", ruleId: "rule_working" });
    expect(route({ programId: "prg_bba" })).toEqual({ teamId: "team_ug", ruleId: null });
    expect(route({})).toEqual({ teamId: "team_ug", ruleId: null });
    const bySource = { rules: [{ id: "r", field: "source" as const, value: "Referral", teamId: "t9" }], defaultTeamId: "t1" };
    expect(routeTeam({ programId: null, qualification: "Class 12", source: "Referral" }, bySource, PROGRAMS).teamId).toBe("t9");
  });
});

describe("picking a counsellor", () => {
  it("takes turns, starting after the last one given a lead", () => {
    const counts = new Map<string, number>();
    expect(pickCounsellor("t1", users, counts, base)?.id).toBe("a");
    expect(pickCounsellor("t1", users, counts, { ...base, lastAssigned: { t1: "a" } })?.id).toBe("b");
    expect(pickCounsellor("t1", users, counts, { ...base, lastAssigned: { t1: "c" } })?.id).toBe("a");
  });

  it("skips inactive, paused and full counsellors, and returns null when nobody is free", () => {
    const list = [rep("a"), rep("b", { active: false }), rep("c")];
    const counts = new Map([["c", 10]]);
    expect(pickCounsellor("t1", list, counts, { ...base, lastAssigned: { t1: "a" } })?.id).toBe("a");
    expect(pickCounsellor("t1", list, counts, { ...base, pausedUserIds: ["a"] })).toBeNull();
    expect(pickCounsellor("t9", list, counts, base)).toBeNull();
  });

  it("gives least-loaded leads to whoever has the fewest open leads", () => {
    const counts = new Map([
      ["a", 5],
      ["b", 2],
      ["c", 2],
    ]);
    expect(pickCounsellor("t1", users, counts, { ...base, method: "LEAST_LOADED" })?.id).toBe("b");
    expect(pickCounsellor("t1", users, counts, { ...base, method: "LEAST_LOADED", lastAssigned: { t1: "b" } })?.id).toBe("c");
  });

  it("counts only open leads per owner", () => {
    const counts = openLeadCounts(
      [
        { ownerId: "a", stageId: "open" },
        { ownerId: "a", stageId: "won" },
        { ownerId: null, stageId: "open" },
      ],
      new Set(["open"]),
    );
    expect([...counts]).toEqual([["a", 1]]);
  });
});
