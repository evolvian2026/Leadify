import type { Activity, Dataset, Lead, Opportunity, Program, Stage, Task, Team, User, OpportunityStage } from "../types";

export interface Page<T> {
  rows: T[];
  total: number;
}

export interface LeadQuery {
  search?: string;
  ownerIds?: (string | null)[];
  stageIds?: string[];
  sources?: string[];
  sortBy?: keyof Lead;
  sortDir?: "asc" | "desc";
  page?: number; // 1-based
  pageSize?: number;
}

/**
 * The app talks to data only through this interface. Today it is backed by
 * in-browser data (static hosting on GitHub Pages); later an HTTP adapter will
 * call the AWS backend with the same contract.
 */
export interface Repository {
  listUsers(): Promise<User[]>;
  listTeams(): Promise<Team[]>;
  listStages(): Promise<Stage[]>;
  listPrograms(): Promise<Program[]>;
  listOpportunityStages(): Promise<OpportunityStage[]>;
  listLeads(query?: LeadQuery): Promise<Page<Lead>>;
  getLead(id: string): Promise<Lead | null>;
  listActivities(leadId: string): Promise<Activity[]>;
  listTasks(filter?: { assigneeId?: string; leadId?: string; status?: Task["status"] }): Promise<Task[]>;
  listOpportunities(filter?: { ownerId?: string; leadId?: string }): Promise<Opportunity[]>;
  /** Totals per entity; used by the setup check page and tests. */
  counts(): Promise<Record<keyof Dataset, number>>;
}
