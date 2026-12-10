import type { Dataset, Lead } from "../types";
import type { LeadQuery, Page, Repository } from "./repository";

function compare(a: unknown, b: unknown): number {
  if (a === b) return 0;
  if (a === null || a === undefined) return 1;
  if (b === null || b === undefined) return -1;
  return a < b ? -1 : 1;
}

/** Repository over an in-memory dataset. */
export class MemoryRepository implements Repository {
  constructor(private readonly data: Dataset) {}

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
    const { search, ownerIds, stageIds, sources, sortBy = "createdAt", sortDir = "desc", page = 1, pageSize = 50 } = q;
    const term = search?.trim().toLowerCase();
    let rows = this.data.leads.filter(
      (l) =>
        (!ownerIds || ownerIds.includes(l.ownerId)) &&
        (!stageIds || stageIds.includes(l.stageId)) &&
        (!sources || sources.includes(l.source)) &&
        (!term ||
          `${l.firstName} ${l.lastName}`.toLowerCase().includes(term) ||
          l.email?.includes(term) ||
          l.phone?.replace(/\s/g, "").includes(term.replace(/\s/g, ""))),
    );
    const dir = sortDir === "asc" ? 1 : -1;
    rows = [...rows].sort((a, b) => dir * compare(a[sortBy], b[sortBy]));
    const start = (page - 1) * pageSize;
    return { rows: rows.slice(start, start + pageSize), total: rows.length };
  }

  async getLead(id: string) {
    return this.data.leads.find((l) => l.id === id) ?? null;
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
    const d = this.data;
    return {
      users: d.users.length,
      teams: d.teams.length,
      stages: d.stages.length,
      programs: d.programs.length,
      leads: d.leads.length,
      activities: d.activities.length,
      tasks: d.tasks.length,
      opportunityStages: d.opportunityStages.length,
      opportunities: d.opportunities.length,
    };
  }
}
