import { openLeadCounts, pickCounsellor, routeTeam } from "../assignment";
import { cleanValues } from "../custom-fields";
import { engagementScore, qualityScore } from "../scoring";
import {
  ActivityInput,
  AssignmentSettings,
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
  type CustomField,
  type OpportunityStage,
  type Program,
  type SavedView,
  type Stage,
  type Task,
  type TaskInputRaw,
  type Team,
  type User,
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
  type CustomFieldDraft,
  type ProgramDraft,
  type Reassign,
  type SourceDraft,
  type StageDraft,
  type TeamDraft,
  type UserDraft,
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

  // Copies, so screens notice when an admin edits a user or team.
  async listUsers() {
    return this.data.users.map((u) => ({ ...u }));
  }
  async listTeams() {
    return this.data.teams.map((t) => ({ ...t }));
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

  private assertRefs(input: { stageId?: string; ownerId?: string | null; programId?: string | null; source?: string }) {
    if (input.source !== undefined && !this.data.settings.sources.includes(input.source)) {
      throw new RangeError(`“${input.source}” isn't one of the lead sources`);
    }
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
    for (const f of this.data.settings.customFields) {
      const from = before.customFields[f.id] ?? null;
      const to = after.customFields[f.id] ?? null;
      if (from === to || (f.type === "CHECKBOX" && !from && !to)) continue;
      this.data.fieldChanges.push({
        id: newId("chg"),
        leadId: after.id,
        field: `cf:${f.id}`,
        from: typeof from === "boolean" ? (from ? "Yes" : "No") : from,
        to: typeof to === "boolean" ? (to ? "Yes" : "No") : to,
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

  /** New leads start in the first open stage. */
  private defaultStageId() {
    return [...this.data.stages].filter((s) => s.type === "OPEN").sort((a, b) => a.order - b.order)[0].id;
  }

  /** Checks custom field values against their definitions; throws with every problem found. */
  private cleanCustom(values: Record<string, unknown> | undefined, base: Lead["customFields"] = {}): Lead["customFields"] {
    if (!values) return base;
    const { values: clean, errors } = cleanValues(this.data.settings.customFields, values);
    if (errors.length) throw new RangeError(errors.join("; "));
    return { ...base, ...clean };
  }

  private buildLead(input: LeadInput, at: string): Lead {
    const { customFields, stageId, ...rest } = input;
    const lead: Lead = {
      id: newId("lead"),
      ...rest,
      stageId: stageId ?? this.defaultStageId(),
      qualityScore: 0,
      engagementScore: 0,
      customFields: this.cleanCustom(customFields),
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
    const { customFields, ...input } = LeadInput.parse({ ...current, ...patch, customFields: patch.customFields });
    // Only check the owner and source if they change: a lead may keep a since-deactivated owner or a since-removed source.
    this.assertRefs({
      ...input,
      ownerId: input.ownerId === existing.ownerId ? undefined : input.ownerId,
      source: input.source === existing.source ? undefined : input.source,
    });
    const at = new Date().toISOString();
    const updated: Lead = {
      ...existing,
      ...input,
      stageId: input.stageId ?? existing.stageId,
      customFields: this.cleanCustom(customFields, existing.customFields),
      updatedAt: at,
    };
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
    inputs.forEach((i) => this.cleanCustom(i.customFields));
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
    const allowed: Record<string, readonly string[]> = {
      programLevel: ProgramLevel.options,
      qualification: QUALIFICATIONS,
      source: this.data.settings.sources,
    };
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

  // --- Admin settings ------------------------------------------------------------

  async saveUser(draft: UserDraft, actor?: Actor): Promise<User> {
    const name = draft.name.trim();
    const email = draft.email.trim().toLowerCase();
    if (!name || name.length > 80) throw new RangeError("Add a name of up to 80 characters");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RangeError("Enter a valid email");
    if (this.data.users.some((u) => u.id !== draft.id && u.email.toLowerCase() === email)) throw new RangeError("Another user already has this email");
    const teamId = draft.role === "ADMIN" ? null : draft.teamId;
    if (draft.role !== "ADMIN" && !this.data.teams.some((t) => t.id === teamId)) throw new RangeError("Choose a team for managers and counsellors");

    const existing = draft.id ? this.data.users.find((u) => u.id === draft.id) : undefined;
    if (draft.id && !existing) throw new NotFoundError("User not found");
    if (existing && actor && existing.id === actor.userId) {
      if (!draft.active) throw new RangeError("You can't deactivate yourself");
      if (draft.role !== existing.role) throw new RangeError("You can't change your own role");
    }
    if (existing?.role === "ADMIN" && existing.active && (draft.role !== "ADMIN" || !draft.active)) {
      if (this.data.users.filter((u) => u.role === "ADMIN" && u.active).length === 1) throw new RangeError("Keep at least one active admin");
    }
    if (existing?.role === "MANAGER" && (draft.role !== "MANAGER" || draft.teamId !== existing.teamId || !draft.active)) {
      const led = this.data.teams.find((t) => t.managerId === existing.id);
      if (led) throw new RangeError(`${existing.name} manages ${led.name}. Choose another manager for the team first.`);
    }

    if (existing) {
      Object.assign(existing, { name, email, role: draft.role, teamId, active: draft.active });
      // Someone who stops being a counsellor leaves automatic assignment.
      if (draft.role !== "REP") {
        const s = this.data.settings.assignment;
        s.pausedUserIds = s.pausedUserIds.filter((id) => id !== existing.id);
      }
      this.changed();
      return { ...existing };
    }
    const user: User = { id: newId("usr"), name, email, role: draft.role, teamId, active: draft.active, maxOpenLeads: draft.role === "REP" ? 250 : 50 };
    this.data.users.push(user);
    this.changed();
    return { ...user };
  }

  async saveTeam(draft: TeamDraft): Promise<Team> {
    const name = draft.name.trim();
    if (!name || name.length > 60) throw new RangeError("Add a team name of up to 60 characters");
    if (this.data.teams.some((t) => t.id !== draft.id && t.name.toLowerCase() === name.toLowerCase())) throw new RangeError("Another team has this name");
    const manager = this.data.users.find((u) => u.id === draft.managerId);
    if (!manager || manager.role !== "MANAGER" || !manager.active) throw new RangeError("Choose an active manager");
    const other = this.data.teams.find((t) => t.id !== draft.id && t.managerId === manager.id);
    if (other) throw new RangeError(`${manager.name} already manages ${other.name}`);
    let team = draft.id ? this.data.teams.find((t) => t.id === draft.id) : undefined;
    if (draft.id && !team) throw new NotFoundError("Team not found");
    if (team) Object.assign(team, { name, managerId: manager.id });
    else {
      team = { id: newId("team"), name, managerId: manager.id };
      this.data.teams.push(team);
    }
    manager.teamId = team.id;
    this.changed();
    return { ...team };
  }

  /** Shared checks for lead and application stage lists. Returns the stages in their new order. */
  private planStages<T extends Stage>(current: T[], drafts: StageDraft[], reassign: Reassign, prefix: string, build: (d: StageDraft, prev: T | undefined) => T): T[] {
    const byId = new Map(current.map((s) => [s.id, s]));
    const names = new Set<string>();
    for (const d of drafts) {
      const n = d.name.trim();
      if (!n || n.length > 40) throw new RangeError("Stage names need 1 to 40 characters");
      if (names.has(n.toLowerCase())) throw new RangeError(`Two stages are called “${n}”`);
      names.add(n.toLowerCase());
      if (d.id && !byId.has(d.id)) throw new NotFoundError(`Unknown stage ${d.id}`);
    }
    const kept = new Set(drafts.filter((d) => d.id).map((d) => d.id!));
    for (const s of current) if (s.type !== "OPEN" && !kept.has(s.id)) throw new RangeError(`The ${s.type === "WON" ? "won" : "lost"} stage can't be removed`);
    const opens = drafts.filter((d) => !d.id || byId.get(d.id)!.type === "OPEN");
    if (!opens.length) throw new RangeError("Keep at least one open stage");
    for (const s of current) {
      if (kept.has(s.id)) continue;
      const to = reassign[s.id];
      if (to !== undefined && !kept.has(to)) throw new RangeError(`Choose a kept stage for records in ${s.name}`);
    }
    const ends = drafts.filter((d) => d.id && byId.get(d.id)!.type !== "OPEN").sort((a, b) => (byId.get(a.id!)!.type === "WON" ? -1 : 1) - (byId.get(b.id!)!.type === "WON" ? -1 : 1));
    return [...opens, ...ends].map((d, i) => {
      const prev = d.id ? byId.get(d.id) : undefined;
      return { ...build({ ...d, id: d.id ?? newId(prefix), name: d.name.trim() }, prev), order: i + 1 };
    });
  }

  async updateStages(drafts: StageDraft[], reassign: Reassign): Promise<Stage[]> {
    const next = this.planStages(this.data.stages, drafts, reassign, "stg", (d, prev) => ({ id: d.id!, name: d.name, order: 0, type: prev?.type ?? "OPEN" }));
    const ids = new Set(next.map((s) => s.id));
    const removed = this.data.stages.filter((s) => !ids.has(s.id));
    for (const s of removed) {
      const inUse = this.data.leads.some((l) => l.stageId === s.id);
      if (inUse && !reassign[s.id]) throw new RangeError(`Choose where the leads in ${s.name} go`);
    }
    for (const l of this.data.leads) if (reassign[l.stageId] && !ids.has(l.stageId)) l.stageId = reassign[l.stageId];
    for (const v of this.data.savedViews) {
      if (v.filters.stageIds) v.filters.stageIds = [...new Set(v.filters.stageIds.map((id) => (ids.has(id) ? id : reassign[id])).filter(Boolean))];
    }
    this.data.stages = next;
    this.changed();
    return this.listStages();
  }

  async updateOpportunityStages(drafts: StageDraft[], reassign: Reassign): Promise<OpportunityStage[]> {
    for (const d of drafts) {
      if (d.probability !== undefined && (!Number.isInteger(d.probability) || d.probability < 1 || d.probability > 99)) {
        throw new RangeError("Open stage probabilities need to be whole numbers from 1 to 99");
      }
    }
    const next = this.planStages(this.data.opportunityStages, drafts, reassign, "ost", (d, prev) => {
      const type = prev?.type ?? "OPEN";
      const probability = type === "WON" ? 100 : type === "LOST" ? 0 : (d.probability ?? prev?.probability ?? 50);
      return { id: d.id!, name: d.name, order: 0, type, probability };
    });
    const byId = new Map(next.map((s) => [s.id, s]));
    for (const s of this.data.opportunityStages) {
      if (!byId.has(s.id) && this.data.opportunities.some((o) => o.stageId === s.id) && !reassign[s.id]) {
        throw new RangeError(`Choose where the applications in ${s.name} go`);
      }
    }
    for (const o of this.data.opportunities) {
      const prev = this.data.opportunityStages.find((s) => s.id === o.stageId);
      const target = byId.get(o.stageId) ?? byId.get(reassign[o.stageId]);
      if (!target) continue;
      // New default probability applies to applications in the stage; moved applications take the new stage's.
      if (target.id !== o.stageId || prev?.probability !== target.probability) o.probability = target.probability;
      o.stageId = target.id;
    }
    this.data.opportunityStages = next;
    this.changed();
    return this.listOpportunityStages();
  }

  async updatePrograms(drafts: ProgramDraft[]): Promise<Program[]> {
    const names = new Set<string>();
    for (const d of drafts) {
      const n = d.name.trim();
      if (!n || n.length > 80) throw new RangeError("Programme names need 1 to 80 characters");
      if (names.has(n.toLowerCase())) throw new RangeError(`Two programmes are called “${n}”`);
      names.add(n.toLowerCase());
      if (!ProgramLevel.options.includes(d.level)) throw new RangeError(`Unknown level ${d.level}`);
      if (!Number.isInteger(d.fee) || d.fee < 0 || d.fee > 100_000_000) throw new RangeError(`Enter a fee in whole rupees for ${n}`);
      if (d.id && !this.data.programs.some((p) => p.id === d.id)) throw new NotFoundError(`Unknown programme ${d.id}`);
    }
    const kept = new Set(drafts.map((d) => d.id).filter(Boolean));
    for (const p of this.data.programs) {
      if (kept.has(p.id)) continue;
      const leads = this.data.leads.filter((l) => l.programId === p.id).length;
      const apps = this.data.opportunities.filter((o) => o.programId === p.id).length;
      if (leads || apps) throw new RangeError(`${p.name} can't be removed: ${leads} leads and ${apps} applications use it`);
    }
    this.data.programs = drafts.map((d) => ({ id: d.id ?? newId("prg"), name: d.name.trim(), level: d.level, fee: d.fee }));
    this.changed();
    return this.listPrograms();
  }

  async updateSources(drafts: SourceDraft[], reassign: Reassign): Promise<string[]> {
    const current = this.data.settings.sources;
    const names = drafts.map((d) => d.name.trim());
    if (!names.length) throw new RangeError("Keep at least one source");
    const seen = new Set<string>();
    for (const n of names) {
      if (!n || n.length > 60) throw new RangeError("Source names need 1 to 60 characters");
      if (seen.has(n.toLowerCase())) throw new RangeError(`Two sources are called “${n}”`);
      seen.add(n.toLowerCase());
    }
    for (const d of drafts) if (d.from !== null && !current.includes(d.from)) throw new NotFoundError(`Unknown source ${d.from}`);
    // Old name → new name, for renamed and removed sources.
    const map = new Map<string, string>();
    for (const d of drafts) if (d.from !== null) map.set(d.from, d.name.trim());
    for (const old of current) {
      if (map.has(old)) continue;
      const to = reassign[old];
      if (to !== undefined && !names.includes(to)) throw new RangeError(`Choose a kept source for leads from ${old}`);
      if (this.data.leads.some((l) => l.source === old) && to === undefined) throw new RangeError(`Choose where the leads from ${old} go`);
      if (to !== undefined) map.set(old, to);
    }
    for (const l of this.data.leads) {
      const to = map.get(l.source);
      if (to !== undefined) l.source = to;
    }
    const { assignment, scoring } = this.data.settings;
    assignment.rules = assignment.rules
      .map((r) => (r.field === "source" ? { ...r, value: map.get(r.value) ?? r.value } : r))
      .filter((r) => r.field !== "source" || names.includes(r.value));
    const points: Record<string, number> = {};
    for (const n of names) {
      const from = drafts.find((d) => d.name.trim() === n)?.from;
      points[n] = (from ? scoring.quality.source[from] : undefined) ?? scoring.quality.source[n] ?? 0;
    }
    scoring.quality.source = points;
    for (const v of this.data.savedViews) {
      if (v.filters.sources) v.filters.sources = [...new Set(v.filters.sources.map((s) => map.get(s) ?? s).filter((s) => names.includes(s)))];
    }
    this.data.settings.sources = names;
    this.recalculateScores();
    this.changed();
    return [...names];
  }

  async updateCustomFields(drafts: CustomFieldDraft[]): Promise<CustomField[]> {
    const current = new Map(this.data.settings.customFields.map((f) => [f.id, f]));
    const labels = new Set<string>();
    const next: CustomField[] = drafts.map((d) => {
      const label = d.label.trim();
      if (!label || label.length > 40) throw new RangeError("Field names need 1 to 40 characters");
      if (labels.has(label.toLowerCase())) throw new RangeError(`Two fields are called “${label}”`);
      labels.add(label.toLowerCase());
      const prev = d.id ? current.get(d.id) : undefined;
      if (d.id && !prev) throw new NotFoundError(`Unknown field ${d.id}`);
      if (prev && prev.type !== d.type) throw new RangeError(`The type of ${prev.label} can't change once created`);
      const options = d.type === "SELECT" ? [...new Set(d.options.map((o) => o.trim()).filter(Boolean))] : [];
      if (d.type === "SELECT" && !options.length) throw new RangeError(`Add at least one choice for ${label}`);
      if (options.some((o) => o.length > 60)) throw new RangeError("Choices need 60 characters or fewer");
      return { id: d.id ?? newId("fld"), label, type: d.type, options, showInGrid: d.showInGrid };
    });
    if (next.length > 30) throw new RangeError("Use 30 custom fields or fewer");
    const byId = new Map(next.map((f) => [f.id, f]));
    for (const l of this.data.leads) {
      for (const [id, v] of Object.entries(l.customFields)) {
        const f = byId.get(id);
        if (!f || (f.type === "SELECT" && typeof v === "string" && !f.options.includes(v))) delete l.customFields[id];
      }
    }
    for (const v of this.data.savedViews) v.columns = v.columns.filter((c) => !c.startsWith("cf:") || byId.has(c.slice(3)));
    this.data.settings.customFields = next;
    this.changed();
    return structuredClone(next);
  }

  // --- Saved views ---------------------------------------------------------------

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
