import { inScope, ownerScope, type OwnerScope } from "../auth/permissions";
import type { Task, User } from "../types";
import type { LeadQuery, Repository } from "./repository";

/**
 * Wraps a Repository and applies the viewer's role rules to every read, so
 * screens can never receive data the user isn't allowed to see. The AWS API
 * will enforce the same rules on the server.
 */
export class ScopedRepository implements Repository {
  private scopePromise: Promise<OwnerScope> | null = null;

  constructor(
    private readonly inner: Repository,
    readonly viewer: User,
  ) {}

  private scope(): Promise<OwnerScope> {
    this.scopePromise ??= this.inner.listUsers().then((users) => ownerScope(this.viewer, users));
    return this.scopePromise;
  }

  private async visibleLeadIds(): Promise<Set<string> | "ALL"> {
    const scope = await this.scope();
    if (scope === "ALL") return "ALL";
    const { rows } = await this.inner.listLeads({ ownerIds: [...scope], pageSize: Number.MAX_SAFE_INTEGER });
    return new Set(rows.map((l) => l.id));
  }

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

  async listOpportunities(filter: { ownerId?: string; leadId?: string } = {}) {
    const scope = await this.scope();
    const opps = await this.inner.listOpportunities(filter);
    return scope === "ALL" ? opps : opps.filter((o) => scope.has(o.ownerId));
  }

  async counts() {
    const all = await this.inner.counts();
    const visible = await this.visibleLeadIds();
    if (visible === "ALL") return all;
    const [tasks, opportunities] = await Promise.all([this.listTasks(), this.listOpportunities()]);
    let activities = 0;
    for (const id of visible) activities += (await this.inner.listActivities(id)).length;
    return { ...all, leads: visible.size, tasks: tasks.length, opportunities: opportunities.length, activities };
  }
}

export function scoped(inner: Repository, viewer: User): ScopedRepository {
  return new ScopedRepository(inner, viewer);
}
