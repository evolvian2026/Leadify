import { openLeadCounts, pickCounsellor, routeTeam } from "../assignment";
import { engagementScore, qualityScore } from "../scoring";
import {
  ActivityInput,
  AssignmentSettings,
  LEAD_SOURCES,
  ProgramLevel,
  QUALIFICATIONS,
  ScoringSettings,
  LeadInput,
  OpportunityInput,
  OpportunityPatch,
  TaskInput,
  TaskPatch,
  type Activity,
  type ActivityInputRaw,
  type Dataset,
  type FieldChange,
  type Lead,
  type LeadInputRaw,
  type Opportunity,
  type OpportunityInputRaw,
  type SavedView,
  type Task,
  type TaskInputRaw,
} from "../types";
import {
  NotFoundError,
  type Actor,
  type AssignResult,
  type AssignmentSettingsPatch,
  type BulkLeadPatch,
  type DuplicateMatch,
  type LeadQuery,
  type Page,
  type Repository,
  type SavedViewInput,
} from "./repository";

const DAY_MS = 86_400_000;

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined || a === "") return 1;
  if (b === null || b === undefined || b === "") return -1;
  if (typeof a === "string" && typeof b === "string") return a.localeCompare(b, "en", { sensitivity: "base" });
  return a < b ? -1 : 1;
}

/** Last 10 digits, so "+91 98765 43210" and "9876543210" match. */
export function normalizePhone(phone: string | null | undefined): string {
  return (phone ?? "").replace(/\D/g, "").slice(-10);
}

/** Lead fields whose changes appear in the History tab. */
export const TRACKED_FIELDS = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "city",
  "state",
  "qualification",
  "programId",
  "intake",
  "source",
  "stageId",
  "ownerId",
] as const satisfies readonly (keyof Lead)[];

function requireActor(actor: Actor | undefined): Actor {
  if (!actor) throw new Error("An actor is required for changes");
  return actor;
}

let idCounter = 0;
function newId(prefix: string): string {
  const rand = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now().toString(36)}${(idCounter++).toString(36)}${rand}`;
}

/** Repository over an in-memory dataset. Calls listeners after every change. */
export class MemoryRepository implements Repository {
  private listeners = new Set<() => void>();
  private leadIndex: Map<string, Lead>;

  constructor(private readonly data: Dataset) {
    this.leadIndex = new Map(data.leads.map((l) => [l.id, l]));
  }

  /** The current dataset, for persistence. */
  snapshot(): Dataset {
    return this.data;
  }

  subscribe(listener: () => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private changed() {
    for (const l of this.listeners) l();
  }

  // --- Reads -----------------------------------------------------------------

  async listUsers() {
    return [...this.data.users];
  }
  async listTeams() {
    return [...this.data.teams];
  }
  async listStages() {
    return [...this.data.stages].sort((a, b) => a.order - b.order);
  }
  async listPrograms() {
    return [...this.data.programs];
  }
  async listOpportunityStages() {
    return [...this.data.opportunityStages].sort((a, b) => a.order - b.order);
  }

  async listLeads(q: LeadQuery = {}): Promise<Page<Lead>> {
    const { sortBy = "createdAt", sortDir = "desc", page = 1, pageSize = 50 } = q;
    const term = q.search?.trim().toLowerCase();
    const digits = term?.replace(/\D/g, "") ?? "";
    const createdAfter = q.createdWithinDays ? Date.now() - q.createdWithinDays * DAY_MS : null;
    const has = <T,>(list: T[] | undefined, v: T) => !list || list.includes(v);

    let rows = this.data.leads.filter(
      (l) =>
        has(q.ownerIds, l.ownerId) &&
        has(q.stageIds, l.stageId) &&
        has(q.sources, l.source) &&
        has(q.programIds, l.programId ?? "") &&
        has(q.intakes, l.intake) &&
        has(q.qualifications, l.qualification) &&
        (createdAfter === null || new Date(l.createdAt).getTime() >= createdAfter) &&
        (q.minQuality === undefined || l.qualityScore >= q.minQuality) &&
        (!term ||
          `${l.firstName} ${l.lastName}`.toLowerCase().includes(term) ||
          (l.email?.includes(term) ?? false) ||
          (digits.length >= 4 && normalizePhone(l.phone).includes(digits))),
    );
    const dir = sortDir === "asc" ? 1 : -1;
    const empty = (v: unknown) => v === null || v === undefined || v === "";
    rows = [...rows].sort((a, b) => {
      const x = a[sortBy];
      const y = b[sortBy];
      // Empty values always sort last, whichever the direction.
      if (empty(x) !== empty(y)) return empty(x) ? 1 : -1;
      return dir * compare(x, y) || compare(a.id, b.id);
    });
    const start = (page - 1) * pageSize;
    return { rows: rows.slice(start, start + pageSize), total: rows.length };
  }

  async getLead(id: string) {
    return this.leadIndex.get(id) ?? null;
  }

  async listRecentActivities(filter: { since?: string; createdById?: string; limit?: number } = {}) {
    const since = filter.since ? new Date(filter.since).toISOString() : null;
    const rows = this.data.activities
      .filter((a) => (!since || a.createdAt >= since) && (!filter.createdById || a.createdById === filter.createdById))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return filter.limit ? rows.slice(0, filter.limit) : rows;
  }

  async listActivities(leadId: string) {
    return this.data.activities
      .filter((a) => a.leadId === leadId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async listTasks(filter: { assigneeId?: string; leadId?: string; status?: "OPEN" | "DONE" } = {}) {
    return this.data.tasks.filter(
      (t) =>
        (!filter.assigneeId || t.assigneeId === filter.assigneeId) &&
        (!filter.leadId || t.leadId === filter.leadId) &&
        (!filter.status || t.status === filter.status),
    );
  }

  async listOpportunities(filter: { ownerId?: string; leadId?: string } = {}) {
    return this.data.opportunities.filter(
      (o) => (!filter.ownerId || o.ownerId === filter.ownerId) && (!filter.leadId || o.leadId === filter.leadId),
    );
  }

  async counts() {
    return Object.fromEntries(Object.entries(this.data).map(([k, v]) => [k, (v as unknown[]).length])) as Record<keyof Dataset, number>;
  }

  async findDuplicates(input: { email?: string | null; phone?: string | null }, excludeId?: string): Promise<DuplicateMatch[]> {
    const email = input.email?.trim().toLowerCase() || null;
    const phone = normalizePhone(input.phone);
    if (!email && phone.length < 10) return [];
    const out: DuplicateMatch[] = [];
    for (const l of this.data.leads) {
      if (l.id === excludeId) continue;
      const matchedOn: DuplicateMatch["matchedOn"] = [];
      if (email && l.email === email) matchedOn.push("email");
      if (phone.length === 10 && normalizePhone(l.phone) === phone) matchedOn.push("phone");
      if (matchedOn.length) out.push({ leadId: l.id, name: `${l.firstName} ${l.lastName}`.trim(), ownerId: l.ownerId, matchedOn });
    }
    return out;
  }

  // --- Lead writes -------------------------------------------------------------

  private assertRefs(input: { stageId?: string; ownerId?: string | null; programId?: string | null }) {
    if (input.stageId !== undefined && !this.data.stages.some((s) => s.id === input.stageId)) {
      throw new NotFoundError(`Unknown stage ${input.stageId}`);
    }
    if (input.ownerId) {
      const owner = this.data.users.find((u) => u.id === input.ownerId);
      if (!owner) throw new NotFoundError(`Unknown user ${input.ownerId}`);
      if (!owner.active) throw new NotFoundError(`${owner.name} is inactive and can't be given leads`);
    }
    if (input.programId && !this.data.programs.some((p) => p.id === input.programId)) {
      throw new NotFoundError(`Unknown programme ${input.programId}`);
    }
  }

  private log(leadId: string, type: Activity["type"], notes: string, actor: Actor | undefined, at: string) {
    this.data.activities.push({
      id: newId("act"),
      leadId,
      opportunityId: null,
      type,
      notes,
      outcome: null,
      createdById: requireActor(actor).userId,
      createdAt: at,
    });
  }

  private stageName(id: string) {
    return this.data.stages.find((s) => s.id === id)?.name ?? id;
  }
  private userName(id: string | null) {
    return id ? (this.data.users.find((u) => u.id === id)?.name ?? id) : "nobody";
  }

  /** Records stage and owner changes on the lead's timeline, and every field change in its history. */
  private logChanges(before: Lead, after: Lead, actor: Actor | undefined, at: string) {
    for (const field of TRACKED_FIELDS) {
      if (before[field] === after[field]) continue;
      this.data.fieldChanges.push({
        id: newId("chg"),
        leadId: after.id,
        field,
        from: before[field] ?? null,
        to: after[field] ?? null,
        changedById: requireActor(actor).userId,
        changedAt: at,
      });
    }
    if (before.stageId !== after.stageId) {
      this.log(after.id, "STAGE_CHANGE", `Stage changed from ${this.stageName(before.stageId)} to ${this.stageName(after.stageId)}`, actor, at);
    }
    if (before.ownerId !== after.ownerId) {
      this.log(after.id, "SYSTEM", after.ownerId ? `Assigned to ${this.userName(after.ownerId)}` : "Unassigned", actor, at);
    }
  }

  private buildLead(input: LeadInput, at: string): Lead {
    const lead: Lead = {
      id: newId("lead"),
      ...input,
      qualityScore: 0,
      engagementScore: 0,
      customFields: {},
      createdAt: at,
      updatedAt: at,
      lastActivityAt: null,
    };
    lead.qualityScore = qualityScore(lead, this.data.settings.scoring.quality);
    return lead;
  }

  async createLead(raw: LeadInputRaw, actor?: Actor) {
    const input = LeadInput.parse(raw);
    this.assertRefs(input);
    const at = new Date().toISOString();
    const lead = this.buildLead(input, at);
    this.data.leads.push(lead);
    this.leadIndex.set(lead.id, lead);
    this.log(lead.id, "SYSTEM", `Lead created (source: ${lead.source})`, actor, at);
    if (lead.ownerId) this.log(lead.id, "SYSTEM", `Assigned to ${this.userName(lead.ownerId)}`, actor, at);
    this.changed();
    return lead;
  }

  async updateLead(id: string, patch: Partial<LeadInputRaw>, actor?: Actor) {
    const existing = this.leadIndex.get(id);
    if (!existing) throw new NotFoundError("Lead not found");
    const { id: _id, qualityScore: _q, engagementScore: _e, customFields: _c, createdAt: _ca, updatedAt: _u, lastActivityAt: _la, ...current } =
      existing;
    void [_id, _q, _e, _c, _ca, _u, _la];
    const input = LeadInput.parse({ ...current, ...patch });
    // Only check the owner if it changes: a lead may still belong to someone since deactivated.
    this.assertRefs({ ...input, ownerId: input.ownerId === existing.ownerId ? undefined : input.ownerId });
    const at = new Date().toISOString();
    const updated: Lead = { ...existing, ...input, updatedAt: at };
    updated.qualityScore = qualityScore(updated, this.data.settings.scoring.quality);
    this.logChanges(existing, updated, actor, at);
    Object.assign(existing, updated);
    this.changed();
    return existing;
  }

  async bulkUpdateLeads(ids: string[], patch: BulkLeadPatch, actor?: Actor) {
    this.assertRefs(patch);
    const at = new Date().toISOString();
    let n = 0;
    for (const id of ids) {
      const lead = this.leadIndex.get(id);
      if (!lead) continue;
      const updated: Lead = { ...lead, ...patch, updatedAt: at };
      if (updated.stageId === lead.stageId && updated.ownerId === lead.ownerId) continue;
      this.logChanges(lead, updated, actor, at);
      Object.assign(lead, updated);
      n++;
    }
    if (n) this.changed();
    return n;
  }

  async deleteLeads(ids: string[]) {
    const gone = new Set(ids.filter((id) => this.leadIndex.has(id)));
    if (!gone.size) return 0;
    const d = this.data;
    d.leads = d.leads.filter((l) => !gone.has(l.id));
    d.activities = d.activities.filter((a) => !gone.has(a.leadId));
    d.tasks = d.tasks.filter((t) => !gone.has(t.leadId));
    d.opportunities = d.opportunities.filter((o) => !gone.has(o.leadId));
    d.fieldChanges = d.fieldChanges.filter((c) => !gone.has(c.leadId));
    for (const id of gone) this.leadIndex.delete(id);
    this.changed();
    return gone.size;
  }

  async importLeads(raws: LeadInputRaw[], actor?: Actor) {
    const at = new Date().toISOString();
    const inputs = raws.map((r) => LeadInput.parse(r));
    inputs.forEach((i) => this.assertRefs(i));
    const created = inputs.map((i) => this.buildLead(i, at));
    for (const lead of created) {
      this.data.leads.push(lead);
      this.leadIndex.set(lead.id, lead);
      this.log(lead.id, "SYSTEM", "Lead imported from CSV", actor, at);
    }
    if (created.length) this.changed();
    return created;
  }

  // --- Activities, tasks, history ----------------------------------------------------

  async logActivity(leadId: string, raw: ActivityInputRaw, actor?: Actor) {
    const lead = this.leadIndex.get(leadId);
    if (!lead) throw new NotFoundError("Lead not found");
    const input = ActivityInput.parse(raw);
    const nowIso = new Date().toISOString();
    const at = input.at ? new Date(input.at).toISOString() : nowIso;
    if (new Date(at).getTime() > Date.now() + 5 * 60_000) throw new RangeError("An activity can't be in the future");
    const activity: Activity = {
      id: newId("act"),
      leadId,
      opportunityId: null,
      type: input.type,
      notes: input.notes,
      outcome: input.type === "CALL" ? input.outcome : null,
      createdById: requireActor(actor).userId,
      createdAt: at,
    };
    this.data.activities.push(activity);
    if (!lead.lastActivityAt || at > lead.lastActivityAt) lead.lastActivityAt = at;
    lead.updatedAt = nowIso;
    lead.engagementScore = engagementScore(
      this.data.activities.filter((a) => a.leadId === leadId),
      new Date(),
      this.data.settings.scoring.engagement,
    );
    this.changed();
    return activity;
  }

  async createTask(raw: TaskInputRaw, actor?: Actor) {
    const input = TaskInput.parse(raw);
    if (!this.leadIndex.has(input.leadId)) throw new NotFoundError("Lead not found");
    const assigneeId = input.assigneeId ?? requireActor(actor).userId;
    const assignee = this.data.users.find((u) => u.id === assigneeId);
    if (!assignee) throw new NotFoundError(`Unknown user ${assigneeId}`);
    if (!assignee.active) throw new NotFoundError(`${assignee.name} is inactive and can't be given tasks`);
    const task: Task = {
      id: newId("task"),
      leadId: input.leadId,
      title: input.title,
      type: input.type,
      dueAt: new Date(input.dueAt).toISOString(),
      priority: input.priority,
      assigneeId,
      status: "OPEN",
      completedAt: null,
    };
    this.data.tasks.push(task);
    this.changed();
    return task;
  }

  async setTaskStatus(id: string, status: Task["status"]) {
    const task = this.data.tasks.find((t) => t.id === id);
    if (!task) throw new NotFoundError("Task not found");
    if (task.status !== status) {
      task.status = status;
      task.completedAt = status === "DONE" ? new Date().toISOString() : null;
      this.changed();
    }
    return task;
  }

  async listFieldChanges(leadId: string): Promise<FieldChange[]> {
    return this.data.fieldChanges.filter((c) => c.leadId === leadId).sort((a, b) => b.changedAt.localeCompare(a.changedAt));
  }

  async updateTask(id: string, raw: TaskPatch) {
    const task = this.data.tasks.find((t) => t.id === id);
    if (!task) throw new NotFoundError("Task not found");
    const patch = TaskPatch.parse(raw);
    if (patch.assigneeId && patch.assigneeId !== task.assigneeId) {
      const assignee = this.data.users.find((u) => u.id === patch.assigneeId);
      if (!assignee) throw new NotFoundError(`Unknown user ${patch.assigneeId}`);
      if (!assignee.active) throw new NotFoundError(`${assignee.name} is inactive and can't be given tasks`);
    }
    Object.assign(task, {
      ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)),
      ...(patch.dueAt ? { dueAt: new Date(patch.dueAt).toISOString() } : {}),
    });
    this.changed();
    return task;
  }

  async getTask(id: string) {
    return this.data.tasks.find((t) => t.id === id) ?? null;
  }

  // --- Applications ------------------------------------------------------------

  async getOpportunity(id: string) {
    return this.data.opportunities.find((o) => o.id === id) ?? null;
  }

  private programName(id: string) {
    return this.data.programs.find((p) => p.id === id)?.name ?? "programme";
  }

  private oppStage(id: string) {
    const stage = this.data.opportunityStages.find((s) => s.id === id);
    if (!stage) throw new NotFoundError(`Unknown application stage ${id}`);
    return stage;
  }

  private assertOwner(ownerId: string) {
    const owner = this.data.users.find((u) => u.id === ownerId);
    if (!owner) throw new NotFoundError(`Unknown user ${ownerId}`);
    if (!owner.active) throw new NotFoundError(`${owner.name} is inactive and can't be given applications`);
  }

  /** Moves a lead to another stage, recording it like a manual change. */
  private moveLead(lead: Lead, stageId: string, actor: Actor | undefined, at: string) {
    if (lead.stageId === stageId) return;
    const updated: Lead = { ...lead, stageId, updatedAt: at };
    this.logChanges(lead, updated, actor, at);
    Object.assign(lead, updated);
  }

  private logOnLead(opp: Opportunity, type: Activity["type"], notes: string, actor: Actor | undefined, at: string) {
    this.data.activities.push({
      id: newId("act"),
      leadId: opp.leadId,
      opportunityId: opp.id,
      type,
      notes,
      outcome: null,
      createdById: requireActor(actor).userId,
      createdAt: at,
    });
  }

  async createOpportunity(raw: OpportunityInputRaw, actor?: Actor) {
    const input = OpportunityInput.parse(raw);
    const lead = this.leadIndex.get(input.leadId);
    if (!lead) throw new NotFoundError("Lead not found");
    const program = this.data.programs.find((p) => p.id === input.programId);
    if (!program) throw new NotFoundError(`Unknown programme ${input.programId}`);
    const ownerId = input.ownerId ?? lead.ownerId ?? requireActor(actor).userId;
    this.assertOwner(ownerId);
    const first = [...this.data.opportunityStages].filter((s) => s.type === "OPEN").sort((a, b) => a.order - b.order)[0];
    const at = new Date().toISOString();
    const opp: Opportunity = {
      id: newId("opp"),
      leadId: lead.id,
      programId: program.id,
      stageId: first.id,
      value: input.value ?? program.fee,
      probability: first.probability,
      expectedCloseDate: new Date(`${input.expectedCloseDate}T00:00:00`).toISOString(),
      ownerId,
      lostReason: null,
      createdAt: at,
      updatedAt: at,
    };
    this.data.opportunities.push(opp);
    this.logOnLead(opp, "SYSTEM", `Application started for ${program.name}`, actor, at);
    // An open lead that is behind moves to the last open stage (Application Started).
    const current = this.data.stages.find((s) => s.id === lead.stageId);
    const target = [...this.data.stages].filter((s) => s.type === "OPEN").sort((a, b) => b.order - a.order)[0];
    if (current?.type === "OPEN" && target && current.order < target.order) this.moveLead(lead, target.id, actor, at);
    lead.lastActivityAt = at;
    this.changed();
    return opp;
  }

  async updateOpportunity(id: string, raw: OpportunityPatch, actor?: Actor) {
    const opp = this.data.opportunities.find((o) => o.id === id);
    if (!opp) throw new NotFoundError("Application not found");
    const patch = OpportunityPatch.parse(raw);
    if (patch.programId && !this.data.programs.some((p) => p.id === patch.programId)) throw new NotFoundError(`Unknown programme ${patch.programId}`);
    if (patch.ownerId && patch.ownerId !== opp.ownerId) this.assertOwner(patch.ownerId);
    const at = new Date().toISOString();
    const before = { ...opp };
    Object.assign(opp, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)), {
      ...(patch.expectedCloseDate ? { expectedCloseDate: new Date(`${patch.expectedCloseDate}T00:00:00`).toISOString() } : {}),
      updatedAt: at,
    });
    const notes: string[] = [];
    if (before.programId !== opp.programId) notes.push(`programme changed to ${this.programName(opp.programId)}`);
    if (before.value !== opp.value) notes.push(`fee changed to ₹${opp.value.toLocaleString("en-IN")}`);
    if (before.ownerId !== opp.ownerId) notes.push(`assigned to ${this.userName(opp.ownerId)}`);
    if (notes.length) this.logOnLead(opp, "SYSTEM", `Application for ${this.programName(opp.programId)}: ${notes.join(", ")}`, actor, at);
    this.changed();
    return opp;
  }

  async moveOpportunity(id: string, stageId: string, opts: { lostReason?: string } = {}, actor?: Actor) {
    const opp = this.data.opportunities.find((o) => o.id === id);
    if (!opp) throw new NotFoundError("Application not found");
    const stage = this.oppStage(stageId);
    const reason = opts.lostReason?.trim() ?? "";
    if (stage.type === "LOST" && !reason) throw new RangeError("Give a reason for losing this application");
    if (reason.length > 200) throw new RangeError("Keep the reason under 200 characters");
    if (opp.stageId === stageId) {
      // Staying in Lost: the reason can still be corrected.
      if (stage.type === "LOST" && reason !== opp.lostReason) {
        const at = new Date().toISOString();
        Object.assign(opp, { lostReason: reason, updatedAt: at });
        this.logOnLead(opp, "SYSTEM", `Application for ${this.programName(opp.programId)}: reason lost changed to ${reason}`, actor, at);
        this.changed();
      }
      return opp;
    }
    const from = this.oppStage(opp.stageId);
    const at = new Date().toISOString();
    Object.assign(opp, { stageId, probability: stage.probability, lostReason: stage.type === "LOST" ? reason : null, updatedAt: at });
    this.logOnLead(
      opp,
      "STAGE_CHANGE",
      `Application for ${this.programName(opp.programId)} moved from ${from.name} to ${stage.name}${stage.type === "LOST" ? ` (${reason})` : ""}`,
      actor,
      at,
    );
    const lead = this.leadIndex.get(opp.leadId);
    if (lead) {
      lead.lastActivityAt = at;
      const won = this.data.stages.find((s) => s.type === "WON");
      if (stage.type === "WON" && won) this.moveLead(lead, won.id, actor, at);
    }
    this.changed();
    return opp;
  }

  // --- Assignment and scoring ---------------------------------------------------

  async getSettings() {
    return structuredClone(this.data.settings);
  }

  async updateAssignmentSettings(raw: AssignmentSettingsPatch) {
    const patch = AssignmentSettings.omit({ lastAssigned: true }).partial().parse(raw);
    const teamIds = new Set(this.data.teams.map((t) => t.id));
    const allowed: Record<string, readonly string[]> = { programLevel: ProgramLevel.options, qualification: QUALIFICATIONS, source: LEAD_SOURCES };
    for (const r of patch.rules ?? []) {
      if (!teamIds.has(r.teamId)) throw new NotFoundError(`Unknown team ${r.teamId}`);
      if (!allowed[r.field].includes(r.value)) throw new RangeError(`"${r.value}" isn't a valid value for this rule`);
    }
    if (patch.defaultTeamId && !teamIds.has(patch.defaultTeamId)) throw new NotFoundError(`Unknown team ${patch.defaultTeamId}`);
    for (const id of patch.pausedUserIds ?? []) if (!this.data.users.some((u) => u.id === id)) throw new NotFoundError(`Unknown user ${id}`);
    Object.assign(this.data.settings.assignment, Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)));
    this.changed();
    return this.getSettings();
  }

  /** Recalculates every lead's quality and engagement scores; returns how many changed. */
  recalculateScores(now = new Date()): number {
    const byLead = new Map<string, Activity[]>();
    for (const a of this.data.activities) {
      const list = byLead.get(a.leadId);
      if (list) list.push(a);
      else byLead.set(a.leadId, [a]);
    }
    const { quality, engagement } = this.data.settings.scoring;
    let n = 0;
    for (const lead of this.data.leads) {
      const q = qualityScore(lead, quality);
      const e = engagementScore(byLead.get(lead.id) ?? [], now, engagement);
      if (q !== lead.qualityScore || e !== lead.engagementScore) {
        lead.qualityScore = q;
        lead.engagementScore = e;
        n++;
      }
    }
    return n;
  }

  async updateScoringSettings(raw: ScoringSettings) {
    this.data.settings.scoring = ScoringSettings.parse(raw);
    const updated = this.recalculateScores();
    this.changed();
    return { updated };
  }

  async setUserCapacity(userId: string, maxOpenLeads: number) {
    const user = this.data.users.find((u) => u.id === userId);
    if (!user) throw new NotFoundError(`Unknown user ${userId}`);
    if (!Number.isInteger(maxOpenLeads) || maxOpenLeads < 1 || maxOpenLeads > 5000) throw new RangeError("Use a whole number from 1 to 5000");
    user.maxOpenLeads = maxOpenLeads;
    this.changed();
  }

  async autoAssign(leadIds: string[], opts: { teamId?: string } = {}, actor?: Actor): Promise<AssignResult> {
    const settings = this.data.settings.assignment;
    const open = new Set(this.data.stages.filter((s) => s.type === "OPEN").map((s) => s.id));
    const counts = openLeadCounts(this.data.leads, open);
    const teamName = (id: string) => this.data.teams.find((t) => t.id === id)?.name ?? id;
    const method = settings.method === "ROUND_ROBIN" ? "round robin" : "least loaded";
    const at = new Date().toISOString();
    const result: AssignResult = { assigned: [], skipped: [] };
    for (const id of leadIds) {
      const lead = this.leadIndex.get(id);
      if (!lead) {
        result.skipped.push({ leadId: id, reason: "Lead not found" });
        continue;
      }
      if (lead.ownerId) {
        result.skipped.push({ leadId: id, reason: "Already has an owner" });
        continue;
      }
      const teamId = opts.teamId ?? routeTeam(lead, settings, this.data.programs).teamId;
      const owner = pickCounsellor(teamId, this.data.users, counts, settings);
      if (!owner) {
        result.skipped.push({ leadId: id, reason: `Nobody in ${teamName(teamId)} can take more leads` });
        continue;
      }
      this.data.fieldChanges.push({
        id: newId("chg"),
        leadId: id,
        field: "ownerId",
        from: null,
        to: owner.id,
        changedById: requireActor(actor).userId,
        changedAt: at,
      });
      this.log(id, "SYSTEM", `Assigned to ${owner.name} automatically (${teamName(teamId)}, ${method})`, actor, at);
      lead.ownerId = owner.id;
      lead.updatedAt = at;
      if (open.has(lead.stageId)) counts.set(owner.id, (counts.get(owner.id) ?? 0) + 1);
      settings.lastAssigned[teamId] = owner.id;
      result.assigned.push({ leadId: id, ownerId: owner.id, teamId });
    }
    if (result.assigned.length) this.changed();
    return result;
  }

  // --- Saved views -------------------------------------------------------------

  async listSavedViews() {
    return [...this.data.savedViews].sort((a, b) => a.name.localeCompare(b.name));
  }

  async saveView(input: SavedViewInput, actor?: Actor): Promise<SavedView> {
    const at = new Date().toISOString();
    const owner = this.data.users.find((u) => u.id === requireActor(actor).userId);
    if (input.id) {
      const v = this.data.savedViews.find((x) => x.id === input.id);
      if (!v) throw new NotFoundError("View not found");
      Object.assign(v, { ...input, id: v.id, updatedAt: at });
      this.changed();
      return v;
    }
    const view: SavedView = {
      ...input,
      id: newId("view"),
      ownerId: requireActor(actor).userId,
      teamId: owner?.teamId ?? null,
      createdAt: at,
      updatedAt: at,
    };
    this.data.savedViews.push(view);
    this.changed();
    return view;
  }

  async deleteView(id: string) {
    const before = this.data.savedViews.length;
    this.data.savedViews = this.data.savedViews.filter((v) => v.id !== id);
    if (this.data.savedViews.length !== before) this.changed();
  }
}
