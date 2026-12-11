import { can, inScope, ownerScope, type Action, type OwnerScope } from "../auth/permissions";
import type { ActivityInputRaw, Lead, LeadInputRaw, OpportunityInputRaw, OpportunityPatch, ScoringSettings, Task, TaskInputRaw, TaskPatch, User } from "../types";
import {
  PermissionError,
  type AssignmentSettingsPatch,
  type BulkLeadPatch,
  type DuplicateMatch,
  type LeadQuery,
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

/**
 * Wraps a Repository and applies the viewer's role rules to every read and
 * write, so screens can never see or change data the user isn't allowed to.
 * The AWS API will enforce the same rules on the server.
 */
export class ScopedRepository implements Repository {
  constructor(
    private readonly inner: Repository,
    readonly viewer: User,
  ) {}

  private get actor() {
    return { userId: this.viewer.id };
  }

  private scope(): Promise<OwnerScope> {
    // Not cached: admins can move counsellors between teams at any time.
    return this.inner.listUsers().then((users) => ownerScope(this.viewer, users));
  }

  private require(action: Action, message: string) {
    if (!can(this.viewer, action)) throw new PermissionError(message);
  }

  private async requireLeads(ids: string[]) {
    const scope = await this.scope();
    for (const id of ids) {
      const lead = await this.inner.getLead(id);
      if (!lead || !inScope(scope, lead.ownerId)) throw new PermissionError("You can only change leads you can see");
    }
  }

  /** Counsellors always own what they create; managers may only assign within their team. */
  private async resolveOwner(ownerId: string | null | undefined, fallback: string | null): Promise<string | null> {
    if (!can(this.viewer, "lead.assign")) return this.viewer.id;
    const owner = ownerId === undefined ? fallback : ownerId;
    if (!inScope(await this.scope(), owner)) throw new PermissionError("You can only assign leads within your team");
    return owner;
  }

  subscribe(listener: () => void) {
    return this.inner.subscribe(listener);
  }

  // --- Reads -----------------------------------------------------------------

  listUsers() {
    return this.inner.listUsers();
  }
  listTeams() {
    return this.inner.listTeams();
  }
  listStages() {
    return this.inner.listStages();
  }
  listPrograms() {
    return this.inner.listPrograms();
  }
  listOpportunityStages() {
    return this.inner.listOpportunityStages();
  }

  async listLeads(query: LeadQuery = {}) {
    const scope = await this.scope();
    if (scope === "ALL") return this.inner.listLeads(query);
    const ownerIds = query.ownerIds ? query.ownerIds.filter((id) => scope.has(id)) : [...scope];
    return this.inner.listLeads({ ...query, ownerIds });
  }

  async getLead(id: string) {
    const lead = await this.inner.getLead(id);
    if (!lead) return null;
    return inScope(await this.scope(), lead.ownerId) ? lead : null;
  }

  async listActivities(leadId: string) {
    return (await this.getLead(leadId)) ? this.inner.listActivities(leadId) : [];
  }

  async listTasks(filter: { assigneeId?: string; leadId?: string; status?: Task["status"] } = {}) {
    const scope = await this.scope();
    const tasks = await this.inner.listTasks(filter);
    return scope === "ALL" ? tasks : tasks.filter((t) => scope.has(t.assigneeId));
  }

  /** Only activities on leads the viewer can see. */
  async listRecentActivities(filter: { since?: string; createdById?: string; limit?: number } = {}) {
    const scope = await this.scope();
    const rows = await this.inner.listRecentActivities({ ...filter, limit: undefined });
    const visible = new Map<string, boolean>();
    const out = [];
    for (const a of rows) {
      if (!visible.has(a.leadId)) {
        const lead = await this.inner.getLead(a.leadId);
        visible.set(a.leadId, !!lead && inScope(scope, lead.ownerId));
      }
      if (visible.get(a.leadId)) out.push(a);
      if (filter.limit && out.length >= filter.limit) break;
    }
    return out;
  }

  async listOpportunities(filter: { ownerId?: string; leadId?: string } = {}) {
    const scope = await this.scope();
    const opps = await this.inner.listOpportunities(filter);
    return scope === "ALL" ? opps : opps.filter((o) => scope.has(o.ownerId));
  }

  async counts() {
    const all = await this.inner.counts();
    const scope = await this.scope();
    if (scope === "ALL") return all;
    const { rows } = await this.listLeads({ pageSize: Number.MAX_SAFE_INTEGER });
    const [tasks, opportunities, views] = await Promise.all([this.listTasks(), this.listOpportunities(), this.listSavedViews()]);
    let activities = 0;
    for (const l of rows) activities += (await this.inner.listActivities(l.id)).length;
    return { ...all, leads: rows.length, tasks: tasks.length, opportunities: opportunities.length, activities, savedViews: views.length };
  }

  /** Matches outside the viewer's scope are reported without revealing who they are. */
  async findDuplicates(input: { email?: string | null; phone?: string | null }, excludeId?: string): Promise<DuplicateMatch[]> {
    const scope = await this.scope();
    return (await this.inner.findDuplicates(input, excludeId)).map((m) =>
      inScope(scope, m.ownerId) ? m : { ...m, leadId: null, name: "Another student", ownerId: null },
    );
  }

  // --- Lead writes -------------------------------------------------------------

  async createLead(input: LeadInputRaw) {
    this.require("lead.create", "You can't create leads");
    const ownerId = await this.resolveOwner(input.ownerId, null);
    const lead = await this.inner.createLead({ ...input, ownerId }, this.actor);
    if (!lead.ownerId) await this.assignNew([lead]);
    return lead;
  }

  /** New unowned leads go through automatic assignment when it's on. Managers keep them in their team. */
  private async assignNew(leads: Lead[]) {
    const unowned = leads.filter((l) => !l.ownerId).map((l) => l.id);
    if (!unowned.length || !(await this.inner.getSettings()).assignment.enabled) return;
    await this.inner.autoAssign(unowned, this.viewer.role === "MANAGER" && this.viewer.teamId ? { teamId: this.viewer.teamId } : {}, this.actor);
  }

  async updateLead(id: string, patch: Partial<LeadInputRaw>) {
    this.require("lead.edit", "You can't edit leads");
    await this.requireLeads([id]);
    const lead = (await this.inner.getLead(id))!;
    const next = { ...patch };
    if (patch.ownerId !== undefined && patch.ownerId !== lead.ownerId) {
      this.require("lead.assign", "Only managers and admins can reassign leads");
      next.ownerId = await this.resolveOwner(patch.ownerId, lead.ownerId);
    }
    return this.inner.updateLead(id, next, this.actor);
  }

  async bulkUpdateLeads(ids: string[], patch: BulkLeadPatch) {
    this.require("lead.edit", "You can't edit leads");
    await this.requireLeads(ids);
    const next = { ...patch };
    if (patch.ownerId !== undefined) {
      this.require("lead.assign", "Only managers and admins can reassign leads");
      next.ownerId = await this.resolveOwner(patch.ownerId, null);
    }
    return this.inner.bulkUpdateLeads(ids, next, this.actor);
  }

  async deleteLeads(ids: string[]) {
    this.require("lead.delete", "Only managers and admins can delete leads");
    await this.requireLeads(ids);
    return this.inner.deleteLeads(ids, this.actor);
  }

  async importLeads(inputs: LeadInputRaw[]) {
    this.require("lead.import", "Only managers and admins can import leads");
    const scoped = [];
    for (const i of inputs) scoped.push({ ...i, ownerId: await this.resolveOwner(i.ownerId, null) });
    const created = await this.inner.importLeads(scoped, this.actor);
    await this.assignNew(created);
    return created;
  }

  // --- Activities, tasks, history ----------------------------------------------------

  async logActivity(leadId: string, input: ActivityInputRaw) {
    this.require("lead.edit", "You can't log activities");
    await this.requireLeads([leadId]);
    return this.inner.logActivity(leadId, input, this.actor);
  }

  async getTask(id: string) {
    const task = await this.inner.getTask(id);
    if (!task) return null;
    const scope = await this.scope();
    return inScope(scope, task.assigneeId) && (await this.getLead(task.leadId)) ? task : null;
  }

  /** Counsellors' tasks are always their own; managers may give tasks to their team. */
  async createTask(input: TaskInputRaw) {
    this.require("lead.edit", "You can't create tasks");
    await this.requireLeads([input.leadId]);
    let assigneeId = this.viewer.id;
    if (can(this.viewer, "lead.assign") && input.assigneeId) {
      if (!inScope(await this.scope(), input.assigneeId)) throw new PermissionError("You can only give tasks to your team");
      assigneeId = input.assigneeId;
    }
    return this.inner.createTask({ ...input, assigneeId }, this.actor);
  }

  async setTaskStatus(id: string, status: Task["status"]) {
    if (!(await this.getTask(id))) throw new PermissionError("You can only update tasks you can see");
    return this.inner.setTaskStatus(id, status, this.actor);
  }

  /** Counsellors can reschedule and edit their own tasks; only managers and admins can reassign them. */
  async updateTask(id: string, patch: TaskPatch) {
    const task = await this.getTask(id);
    if (!task) throw new PermissionError("You can only update tasks you can see");
    const next = { ...patch };
    if (patch.assigneeId !== undefined && patch.assigneeId !== task.assigneeId) {
      this.require("lead.assign", "Only managers and admins can reassign tasks");
      if (!inScope(await this.scope(), patch.assigneeId)) throw new PermissionError("You can only give tasks to your team");
    } else delete next.assigneeId;
    return this.inner.updateTask(id, next, this.actor);
  }

  // --- Applications ------------------------------------------------------------

  /** An application is visible when its owner is in scope and its lead is visible. */
  async getOpportunity(id: string) {
    const opp = await this.inner.getOpportunity(id);
    if (!opp) return null;
    return inScope(await this.scope(), opp.ownerId) && (await this.getLead(opp.leadId)) ? opp : null;
  }

  /** Counsellors own the applications they start; managers may give them to their team. */
  async createOpportunity(input: OpportunityInputRaw) {
    this.require("lead.edit", "You can't start applications");
    await this.requireLeads([input.leadId]);
    let ownerId = this.viewer.id;
    if (can(this.viewer, "lead.assign")) {
      const lead = (await this.inner.getLead(input.leadId))!;
      ownerId = input.ownerId ?? lead.ownerId ?? this.viewer.id;
      if (!inScope(await this.scope(), ownerId)) throw new PermissionError("You can only give applications to your team");
    }
    return this.inner.createOpportunity({ ...input, ownerId }, this.actor);
  }

  async updateOpportunity(id: string, patch: OpportunityPatch) {
    this.require("lead.edit", "You can't edit applications");
    const opp = await this.getOpportunity(id);
    if (!opp) throw new PermissionError("You can only change applications you can see");
    const next = { ...patch };
    if (patch.ownerId !== undefined && patch.ownerId !== opp.ownerId) {
      this.require("lead.assign", "Only managers and admins can reassign applications");
      if (!inScope(await this.scope(), patch.ownerId)) throw new PermissionError("You can only give applications to your team");
    } else delete next.ownerId;
    return this.inner.updateOpportunity(id, next, this.actor);
  }

  async moveOpportunity(id: string, stageId: string, opts?: { lostReason?: string }) {
    this.require("lead.edit", "You can't move applications");
    if (!(await this.getOpportunity(id))) throw new PermissionError("You can only change applications you can see");
    return this.inner.moveOpportunity(id, stageId, opts, this.actor);
  }

  async listFieldChanges(leadId: string) {
    return (await this.getLead(leadId)) ? this.inner.listFieldChanges(leadId) : [];
  }

  // --- Assignment and scoring ---------------------------------------------------

  getSettings() {
    return this.inner.getSettings();
  }

  async updateAssignmentSettings(patch: AssignmentSettingsPatch) {
    this.require("settings.manage", "Only admins can change assignment settings");
    return this.inner.updateAssignmentSettings(patch, this.actor);
  }

  async updateScoringSettings(scoring: ScoringSettings) {
    this.require("settings.manage", "Only admins can change scoring");
    return this.inner.updateScoringSettings(scoring, this.actor);
  }

  async setUserCapacity(userId: string, maxOpenLeads: number) {
    this.require("settings.manage", "Only admins can change lead limits");
    return this.inner.setUserCapacity(userId, maxOpenLeads, this.actor);
  }

  /** Managers can auto-assign unowned leads they can see, only within their own team. */
  async autoAssign(leadIds: string[], opts: { teamId?: string } = {}) {
    this.require("lead.assign", "Only managers and admins can assign leads");
    await this.requireLeads(leadIds);
    const teamId = this.viewer.role === "MANAGER" ? (this.viewer.teamId ?? undefined) : opts.teamId;
    return this.inner.autoAssign(leadIds, teamId ? { teamId } : {}, this.actor);
  }

  // --- Admin settings ------------------------------------------------------------

  async saveUser(draft: UserDraft) {
    this.require("settings.manage", "Only admins can change users");
    return this.inner.saveUser(draft, this.actor);
  }
  async saveTeam(draft: TeamDraft) {
    this.require("settings.manage", "Only admins can change teams");
    return this.inner.saveTeam(draft, this.actor);
  }
  async updateStages(stages: StageDraft[], reassign: Reassign) {
    this.require("settings.manage", "Only admins can change stages");
    return this.inner.updateStages(stages, reassign, this.actor);
  }
  async updateOpportunityStages(stages: StageDraft[], reassign: Reassign) {
    this.require("settings.manage", "Only admins can change application stages");
    return this.inner.updateOpportunityStages(stages, reassign, this.actor);
  }
  async updatePrograms(programs: ProgramDraft[]) {
    this.require("settings.manage", "Only admins can change programmes");
    return this.inner.updatePrograms(programs, this.actor);
  }
  async updateSources(sources: SourceDraft[], reassign: Reassign) {
    this.require("settings.manage", "Only admins can change lead sources");
    return this.inner.updateSources(sources, reassign, this.actor);
  }
  async updateCustomFields(fields: CustomFieldDraft[]) {
    this.require("settings.manage", "Only admins can change custom fields");
    return this.inner.updateCustomFields(fields, this.actor);
  }

  // --- Saved views -------------------------------------------------------------

  /** Own views, plus views shared with the viewer's team (admins see all shared views). */
  async listSavedViews() {
    return (await this.inner.listSavedViews()).filter(
      (v) =>
        v.ownerId === this.viewer.id ||
        (v.sharedWithTeam && (this.viewer.role === "ADMIN" || (v.teamId !== null && v.teamId === this.viewer.teamId))),
    );
  }

  async saveView(input: SavedViewInput) {
    if (input.sharedWithTeam) this.require("view.share", "Only managers and admins can share views");
    if (input.id) {
      const existing = (await this.inner.listSavedViews()).find((v) => v.id === input.id);
      if (!existing || existing.ownerId !== this.viewer.id) throw new PermissionError("You can only change your own views");
    }
    return this.inner.saveView(input, this.actor);
  }

  async deleteView(id: string) {
    const existing = (await this.inner.listSavedViews()).find((v) => v.id === id);
    if (!existing) return;
    if (existing.ownerId !== this.viewer.id) throw new PermissionError("You can only delete your own views");
    return this.inner.deleteView(id, this.actor);
  }
}

export function scoped(inner: Repository, viewer: User): ScopedRepository {
  return new ScopedRepository(inner, viewer);
}
