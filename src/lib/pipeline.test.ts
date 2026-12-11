import { describe, expect, it } from "vitest";
import { OPPORTUNITY_STAGES } from "./seed";
import { formatInrShort, isPastClose, summarize, toDateInput, totalsByStage, weightedValue } from "./pipeline";
import type { Opportunity } from "./types";

const now = new Date(2026, 11, 11, 12); // 11 Dec 2026, noon local
const opp = (p: Partial<Opportunity>): Opportunity => ({
  id: "o",
  leadId: "l",
  programId: "prg_bba",
  stageId: "ost_started",
  value: 100_000,
  probability: 20,
  expectedCloseDate: new Date(2026, 11, 20).toISOString(),
  ownerId: "u",
  lostReason: null,
  createdAt: new Date(2026, 10, 1).toISOString(),
  updatedAt: new Date(2026, 11, 2).toISOString(),
  ...p,
});

describe("pipeline maths", () => {
  it("weights fees by probability and totals each stage", () => {
    expect(weightedValue({ value: 450_000, probability: 75 })).toBe(337_500);
    const t = totalsByStage([opp({}), opp({ stageId: "ost_offer", probability: 75 }), opp({ value: 50_000 })], OPPORTUNITY_STAGES);
    expect(t.get("ost_started")).toEqual({ count: 2, value: 150_000, weighted: 30_000 });
    expect(t.get("ost_offer")).toEqual({ count: 1, value: 100_000, weighted: 75_000 });
    expect(t.get("ost_lost")).toEqual({ count: 0, value: 0, weighted: 0 });
  });

  it("summarises open value, this month's enrolments, win rate and overdue decisions", () => {
    const s = summarize(
      [
        opp({}),
        opp({ expectedCloseDate: new Date(2026, 11, 1).toISOString() }), // overdue
        opp({ stageId: "ost_enrolled", probability: 100, value: 900_000 }),
        opp({ stageId: "ost_enrolled", probability: 100, updatedAt: new Date(2026, 10, 20).toISOString() }), // last month
        opp({ stageId: "ost_lost", probability: 0 }),
        opp({ stageId: "ost_lost", probability: 0 }),
      ],
      OPPORTUNITY_STAGES,
      now,
    );
    expect(s.open).toEqual({ count: 2, value: 200_000, weighted: 40_000 });
    expect(s.wonThisMonth).toEqual({ count: 1, value: 900_000 });
    expect(s.winRate).toBe(33);
    expect(s.overdue).toBe(1);
    expect(summarize([], OPPORTUNITY_STAGES, now).winRate).toBeNull();
  });

  it("flags only open applications past their decision date", () => {
    const past = opp({ expectedCloseDate: new Date(2026, 11, 10).toISOString() });
    expect(isPastClose(past, { type: "OPEN" }, now)).toBe(true);
    expect(isPastClose(past, { type: "WON" }, now)).toBe(false);
    expect(isPastClose(opp({ expectedCloseDate: new Date(2026, 11, 11).toISOString() }), { type: "OPEN" }, now)).toBe(false);
  });

  it("formats short rupee amounts and date inputs", () => {
    expect(formatInrShort(450_000)).toBe("₹4.5L");
    expect(formatInrShort(12_000_000)).toBe("₹1.2Cr");
    expect(formatInrShort(1_234_000_000)).toBe("₹123Cr");
    expect(formatInrShort(5_000)).toBe("₹5K");
    expect(toDateInput(new Date(2026, 0, 5, 23).toISOString())).toBe("2026-01-05");
  });
});
