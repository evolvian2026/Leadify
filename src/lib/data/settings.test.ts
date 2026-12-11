import { describe, expect, it } from "vitest";
import { cleanValue, formatValue } from "../custom-fields";
import { generateDataset } from "../seed";
import type { CustomField } from "../types";
import { MemoryRepository } from "./memory-repository";
import { PermissionError } from "./repository";
import { ScopedRepository } from "./scoped-repository";

function setup() {
  const data = generateDataset({ leads: 300 });
  const inner = new MemoryRepository(data);
  const admin = data.users.find((u) => u.role === "ADMIN")!;
  const manager = data.users.find((u) => u.role === "MANAGER")!;
  const rep = data.users.find((u) => u.role === "REP" && u.active)!;
  const as = (u: typeof admin) => new ScopedRepository(inner, u);
  return { data, inner, admin, manager, rep, as };
}

const NEW = { firstName: "Asha", lastName: "Rao", email: "asha.rao@example.com" };

describe("users and teams", () => {
  it("adds and edits users with sensible rules", async () => {
    const { as, admin, manager, rep, inner } = setup();
    const u = await as(admin).saveUser({ id: null, name: "Neha Iyer", email: "Neha@Example.com", role: "REP", teamId: "team_ug", active: true });
    expect(u.email).toBe("neha@example.com");
    expect((await inner.listUsers()).some((x) => x.id === u.id)).toBe(true);
    await expect(as(admin).saveUser({ ...u, id: null })).rejects.toThrow(/already has this email/);
    await expect(as(admin).saveUser({ ...u, role: "REP", teamId: null })).rejects.toThrow(/Choose a team/);
    await expect(as(admin).saveUser({ ...admin, active: false })).rejects.toThrow(/deactivate yourself/);
    await expect(as(admin).saveUser({ ...manager, role: "REP" })).rejects.toThrow(/manages/);
    await expect(as(manager).saveUser({ ...rep, name: "X" })).rejects.toBeInstanceOf(PermissionError);
    expect((await as(admin).saveUser({ ...rep, active: false })).active).toBe(false);
  });

  it("creates a team and moves its manager into it", async () => {
    const { as, admin } = setup();
    const m = await as(admin).saveUser({ id: null, name: "New Manager", email: "nm@example.com", role: "MANAGER", teamId: "team_ug", active: true });
    const t = await as(admin).saveTeam({ id: null, name: "International Admissions", managerId: m.id });
    expect((await as(admin).listUsers()).find((u) => u.id === m.id)!.teamId).toBe(t.id);
    await expect(as(admin).saveTeam({ id: null, name: "international admissions", managerId: m.id })).rejects.toThrow(/Another team/);
  });
});

describe("stages", () => {
  it("renames, adds, reorders and removes lead stages, moving leads", async () => {
    const { as, admin, data } = setup();
    const stages = await as(admin).listStages();
    const counselling = stages.find((s) => s.id === "stg_counselling")!;
    const inIt = data.leads.filter((l) => l.stageId === counselling.id).length;
    expect(inIt).toBeGreaterThan(0);
    const drafts = stages
      .filter((s) => s.id !== counselling.id)
      .map((s) => ({ id: s.id as string | null, name: s.id === "stg_new" ? "New enquiry" : s.name }));
    drafts.splice(2, 0, { id: null, name: "Campus visit booked" });

    await expect(as(admin).updateStages(drafts, {})).rejects.toThrow(/Choose where the leads/);
    const next = await as(admin).updateStages(drafts, { [counselling.id]: "stg_contacted" });
    expect(next.map((s) => s.name)).toEqual([
      "New enquiry",
      "Contacted",
      "Campus visit booked",
      "Counselled",
      "Application Started",
      "Enrolled",
      "Not Interested",
    ]);
    expect(data.leads.some((l) => l.stageId === counselling.id)).toBe(false);
    await expect(as(admin).updateStages(drafts.filter((d) => d.id !== "stg_lost"), {})).rejects.toThrow(/lost stage can't be removed/);
  });

  it("starts new leads in the first open stage", async () => {
    const { as, admin } = setup();
    const stages = await as(admin).listStages();
    const reordered = [stages[1], stages[0], ...stages.slice(2)].map((s) => ({ id: s.id, name: s.name }));
    await as(admin).updateStages(reordered, {});
    expect((await as(admin).createLead(NEW)).stageId).toBe("stg_contacted");
  });

  it("updates application stage probabilities and moves applications", async () => {
    const { as, admin, data } = setup();
    const stages = await as(admin).listOpportunityStages();
    const drafts = stages.filter((s) => s.id !== "ost_review").map((s) => ({ id: s.id, name: s.name, probability: s.id === "ost_docs" ? 45 : s.type === "OPEN" ? s.probability : undefined }));
    await as(admin).updateOpportunityStages(drafts, { ost_review: "ost_offer" });
    expect(data.opportunities.filter((o) => o.stageId === "ost_docs").every((o) => o.probability === 45)).toBe(true);
    expect(data.opportunities.some((o) => o.stageId === "ost_review")).toBe(false);
    expect(data.opportunityStages.find((s) => s.type === "WON")!.probability).toBe(100);
  });
});

describe("programmes and sources", () => {
  it("adds programmes and refuses to remove ones in use", async () => {
    const { as, admin } = setup();
    const programs = await as(admin).listPrograms();
    const drafts = [...programs.map((p) => ({ id: p.id as string | null, name: p.name, level: p.level, fee: p.fee })), { id: null, name: "BA LLB", level: "UG" as const, fee: 900000 }];
    expect((await as(admin).updatePrograms(drafts)).length).toBe(programs.length + 1);
    await expect(as(admin).updatePrograms(drafts.slice(1))).rejects.toThrow(/can't be removed/);
  });

  it("renames, adds and removes sources, carrying leads, rules and points", async () => {
    const { as, admin, data } = setup();
    const before = data.leads.filter((l) => l.source === "Google Ads").length;
    const sources = (await as(admin).getSettings()).sources;
    const drafts = sources
      .filter((s) => s !== "Walk-in")
      .map((s) => ({ from: s as string | null, name: s === "Google Ads" ? "Google Search" : s }));
    drafts.push({ from: null, name: "WhatsApp" });
    await expect(as(admin).updateSources(drafts, {})).rejects.toThrow(/Choose where the leads from Walk-in go/);
    await as(admin).updateSources(drafts, { "Walk-in": "Referral" });
    const s = await as(admin).getSettings();
    expect(s.sources).toContain("WhatsApp");
    expect(s.scoring.quality.source["Google Search"]).toBe(15);
    expect(s.scoring.quality.source.WhatsApp).toBe(0);
    expect(data.leads.filter((l) => l.source === "Google Search").length).toBe(before);
    expect(data.leads.some((l) => l.source === "Walk-in" || l.source === "Google Ads")).toBe(false);
    expect((await as(admin).createLead({ ...NEW, source: "WhatsApp" })).source).toBe("WhatsApp");
    await expect(as(admin).createLead({ ...NEW, source: "Walk-in" })).rejects.toThrow(/isn't one of the lead sources/);
  });
});

describe("custom fields", () => {
  const field = (p: Partial<CustomField>): CustomField => ({ id: "f", label: "Field", type: "TEXT", options: [], showInGrid: true, ...p });

  it("cleans values by type", () => {
    expect(cleanValue(field({ type: "NUMBER" }), "₹1,20,000")).toEqual({ value: 120000 });
    expect(cleanValue(field({ type: "NUMBER" }), "abc")).toHaveProperty("error");
    expect(cleanValue(field({ type: "DATE" }), "05/08/2026")).toEqual({ value: "2026-08-05" });
    expect(cleanValue(field({ type: "DATE" }), "31/02/2026")).toHaveProperty("error");
    expect(cleanValue(field({ type: "SELECT", options: ["Hostel", "Day scholar"] }), "hostel")).toEqual({ value: "Hostel" });
    expect(cleanValue(field({ type: "CHECKBOX" }), "Yes")).toEqual({ value: true });
    expect(cleanValue(field({ type: "TEXT" }), "  ")).toEqual({ value: null });
    expect(formatValue(field({ type: "CHECKBOX" }), true)).toBe("Yes");
  });

  it("stores values on leads, records history and clears removed fields", async () => {
    const { as, admin, inner, data } = setup();
    const fields = await as(admin).updateCustomFields([
      { id: null, label: "12th percentage", type: "NUMBER", options: [], showInGrid: true },
      { id: null, label: "Accommodation", type: "SELECT", options: ["Hostel", "Day scholar"], showInGrid: true },
    ]);
    const [pct, acc] = fields;
    const lead = await as(admin).createLead({ ...NEW, customFields: { [pct.id]: "87.5", [acc.id]: "hostel" } });
    expect(lead.customFields).toEqual({ [pct.id]: 87.5, [acc.id]: "Hostel" });
    await expect(as(admin).createLead({ ...NEW, customFields: { [pct.id]: "lots" } })).rejects.toThrow(/must be a number/);

    await as(admin).updateLead(lead.id, { customFields: { [pct.id]: 91 } });
    const history = await inner.listFieldChanges(lead.id);
    expect(history.some((c) => c.field === `cf:${pct.id}` && c.from === 87.5 && c.to === 91)).toBe(true);
    expect(data.leads.find((l) => l.id === lead.id)!.customFields[acc.id]).toBe("Hostel");

    await expect(as(admin).updateCustomFields([{ ...pct, type: "TEXT" }])).rejects.toThrow(/can't change/);
    await as(admin).updateCustomFields([{ ...acc, options: ["Day scholar"] }]);
    expect(data.leads.find((l) => l.id === lead.id)!.customFields).toEqual({});
  });
});
