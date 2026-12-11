import { describe, expect, it } from "vitest";
import { dueBucket, groupByBucket, monthGrid, moveToDay, reschedulePresets, startOfWeek } from "./tasks";
import type { Task } from "./types";

// Wednesday 9 Dec 2026, 11:00 local time.
const NOW = new Date(2026, 11, 9, 11, 0);
const local = (d: number, h = 10, m = 0) => new Date(2026, 11, d, h, m).toISOString();

describe("dueBucket", () => {
  it("sorts tasks into overdue, today, tomorrow, next 7 days and later", () => {
    expect(dueBucket(local(9, 9), NOW)).toBe("overdue"); // earlier today
    expect(dueBucket(local(8, 16), NOW)).toBe("overdue");
    expect(dueBucket(local(9, 17), NOW)).toBe("today");
    expect(dueBucket(local(10, 9), NOW)).toBe("tomorrow");
    expect(dueBucket(local(16, 9), NOW)).toBe("next7");
    expect(dueBucket(local(17, 9), NOW)).toBe("later");
  });

  it("groups in that order, earliest first within a group", () => {
    const t = (id: string, dueAt: string) => ({ id, dueAt }) as Task;
    const groups = groupByBucket([t("c", local(20)), t("b", local(9, 15)), t("a", local(1)), t("d", local(9, 12))], NOW);
    expect(groups.map((g) => [g.bucket, g.tasks.map((x) => x.id)])).toEqual([
      ["overdue", ["a"]],
      ["today", ["d", "b"]],
      ["later", ["c"]],
    ]);
  });
});

describe("rescheduling", () => {
  it("offers later today before 6 pm, and next Monday at 10 am", () => {
    const presets = Object.fromEntries(reschedulePresets(NOW).map((p) => [p.id, p.at]));
    expect(presets.later.getHours()).toBe(13);
    expect(presets.tomorrow).toEqual(new Date(2026, 11, 10, 10, 0));
    expect(presets.monday).toEqual(new Date(2026, 11, 14, 10, 0));
    expect(reschedulePresets(new Date(2026, 11, 9, 19, 0)).some((p) => p.id === "later")).toBe(false);
  });

  it("keeps the time of day when moving to another day", () => {
    expect(moveToDay(local(9, 15, 45), new Date(2026, 11, 20))).toEqual(new Date(2026, 11, 20, 15, 45));
  });
});

describe("calendar", () => {
  it("starts weeks on Monday", () => {
    expect(startOfWeek(NOW)).toEqual(new Date(2026, 11, 7));
    expect(startOfWeek(new Date(2026, 11, 13))).toEqual(new Date(2026, 11, 7)); // Sunday
  });

  it("builds whole weeks covering the month", () => {
    const grid = monthGrid(new Date(2026, 11, 1));
    expect(grid.length % 7).toBe(0);
    expect(grid[0]).toEqual(new Date(2026, 10, 30)); // Mon 30 Nov
    expect(grid.at(-1)).toEqual(new Date(2027, 0, 3)); // Sun 3 Jan
  });
});
