import type {
  Activity,
  ActivityInputRaw,
  Dataset,
  FieldChange,
  Lead,
  LeadFilters,
  LeadInputRaw,
  Opportunity,
  OpportunityInputRaw,
  OpportunityPatch,
  OpportunityStage,
  Program,
  SavedView,
  Settings,
  AssignmentSettings,
  ScoringSettings,
  Stage,
  Task,
  TaskInputRaw,
  TaskPatch,
  Team,
  User,
  CustomField,
} from "../types";

export interface Page<T> {
  rows: T[];
  total: number;
}

export type SortDir = "asc" | "desc";

export interface LeadQuery extends LeadFilters {
  sortBy?: keyof Lead;
  sortDir?: SortDir;
  page?: number; // 1-based
  pageSize?: number;
}

/** Fields that can be changed on many leads at once. */
export interface BulkLeadPatch {
  stageId?: string;
  ownerId?: string | null;
}

/** An existing lead that shares an email or phone with the one being entered. */
export interface DuplicateMatch {
  /** Null when the match belongs to someone the user can't see. */
  leadId: string | null;
  name: string;
  ownerId: string | null;
  matchedOn: ("email" | "phone")[];
}

export interface SavedViewInput {
  id?: string;
  name: string;
  filters: LeadFilters;
  columns: string[];
  sortBy: string;
  sortDir: SortDir;
  sharedWithTeam: boolean;
}

/** Result of automatic assignment. */
export interface AssignResult {
  assigned: { leadId: string; ownerId: string; teamId: string }[];
  skipped: { leadId: string; reason: string }[];
}

/** A user as edited in Settings; id null creates one. */
export interface UserDraft {
  id: string | null;
  name: string;
  email: string;
  role: User["role"];
  teamId: string | null;
  active: boolean;
}

export interface TeamDraft {
  id: string | null;
  name: string;
  managerId: string;
}

/**
 * One stage in an edited stage list; id null adds an open stage.
 * Won and Lost stages keep their place at the end and can only be renamed.
 */
export interface StageDraft {
  id: string | null;
  name: string;
  /** Application stages only: default win probability for open stages. */
  probability?: number;
}

/** Where records go when their stage, source or programme is removed: removed key → kept key. */
export type Reassign = Record<string, string>;

export interface ProgramDraft {
  id: string | null;
  name: string;
  level: Program["level"];
  fee: number;
}

/** A lead source in an edited list: `from` is its current name (null for a new one). */
export interface SourceDraft {
  from: string | null;
  name: string;
}

export interface CustomFieldDraft {
  id: string | null;
  label: string;
  type: CustomField["type"];
  options: string[];
  showInGrid: boolean;
}

/** Assignment settings an admin can change (round-robin position is kept by the system). */
export type AssignmentSettingsPatch = Partial<Omit<AssignmentSettings, "lastAssigned">>;

/**
 * Who is making a change; recorded on activities. Optional on the interface
 * because ScopedRepository always supplies its own viewer.
 */
export interface Actor {
  userId: string;
}

export class PermissionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PermissionError";
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

/**
 * The app talks to data only through this interface. Today it is backed by
 * in-browser data (static hosting on GitHub Pages); later an HTTP adapter will
 * call the AWS backend with the same contract.
 */
export interface Repository {
  // Reads
  listUsers(): Promise<User[]>;
  listTeams(): Promise<Team[]>;
  listStages(): Promise<Stage[]>;
  listPrograms(): Promise<Program[]>;
  listOpportunityStages(): Promise<OpportunityStage[]>;
  listLeads(query?: LeadQuery): Promise<Page<Lead>>;
  getLead(id: string): Promise<Lead | null>;
  listActivities(leadId: string): Promise<Activity[]>;
  /** Activities across all leads, newest first, optionally since a time and by one user. */
  listRecentActivities(filter?: { since?: string; createdById?: string; limit?: number }): Promise<Activity[]>;
  listTasks(filter?: { assigneeId?: string; leadId?: string; status?: Task["status"] }): Promise<Task[]>;
  listOpportunities(filter?: { ownerId?: string; leadId?: string }): Promise<Opportunity[]>;
  /** Totals per entity; used by tests and diagnostics. */
  counts(): Promise<Record<keyof Dataset, number>>;
  findDuplicates(input: { email?: string | null; phone?: string | null }, excludeId?: string): Promise<DuplicateMatch[]>;

  // Lead writes
  createLead(input: LeadInputRaw, actor?: Actor): Promise<Lead>;
  updateLead(id: string, patch: Partial<LeadInputRaw>, actor?: Actor): Promise<Lead>;
  bulkUpdateLeads(ids: string[], patch: BulkLeadPatch, actor?: Actor): Promise<number>;
  deleteLeads(ids: string[], actor?: Actor): Promise<number>;
  /** Creates many leads in one change (CSV import). Inputs must already be valid. */
  importLeads(inputs: LeadInputRaw[], actor?: Actor): Promise<Lead[]>;

  // Activities, tasks and history on a lead
  /** Logs a call, email, meeting or note; updates the lead's engagement score and last activity. */
  logActivity(leadId: string, input: ActivityInputRaw, actor?: Actor): Promise<Activity>;
  getTask(id: string): Promise<Task | null>;
  createTask(input: TaskInputRaw, actor?: Actor): Promise<Task>;
  setTaskStatus(id: string, status: Task["status"], actor?: Actor): Promise<Task>;
  /** Edits or reschedules a task. */
  updateTask(id: string, patch: TaskPatch, actor?: Actor): Promise<Task>;
  /** Field changes on a lead, newest first. */
  listFieldChanges(leadId: string): Promise<FieldChange[]>;

  // Applications (opportunities)
  getOpportunity(id: string): Promise<Opportunity | null>;
  /**
   * Starts an application in the first stage. Moves the lead forward to the
   * last open lead stage (Application Started) if it is behind.
   */
  createOpportunity(input: OpportunityInputRaw, actor?: Actor): Promise<Opportunity>;
  updateOpportunity(id: string, patch: OpportunityPatch, actor?: Actor): Promise<Opportunity>;
  /**
   * Moves an application to another stage and resets its probability to the
   * stage's default. Lost needs a reason. Winning it marks the lead enrolled.
   */
  moveOpportunity(id: string, stageId: string, opts?: { lostReason?: string }, actor?: Actor): Promise<Opportunity>;

  // Assignment and scoring
  getSettings(): Promise<Settings>;
  updateAssignmentSettings(patch: AssignmentSettingsPatch, actor?: Actor): Promise<Settings>;
  /** Replaces the scoring rules and recalculates every lead's scores; returns how many changed. */
  updateScoringSettings(scoring: ScoringSettings, actor?: Actor): Promise<{ updated: number }>;
  /** The most open leads automatic assignment may give this counsellor. */
  setUserCapacity(userId: string, maxOpenLeads: number, actor?: Actor): Promise<void>;
  /**
   * Gives unowned leads to counsellors using the routing rules and the
   * assignment method. Leads that already have an owner are skipped.
   * With teamId, every lead goes to that team instead of the routed one.
   */
  autoAssign(leadIds: string[], opts?: { teamId?: string }, actor?: Actor): Promise<AssignResult>;

  // Admin settings (all need settings.manage)
  saveUser(draft: UserDraft, actor?: Actor): Promise<User>;
  saveTeam(draft: TeamDraft, actor?: Actor): Promise<Team>;
  /** Replaces the lead stage list. Leads in a removed stage move as `reassign` says. */
  updateStages(stages: StageDraft[], reassign: Reassign, actor?: Actor): Promise<Stage[]>;
  /** Replaces the application stage list. Applications in a removed stage move as `reassign` says. */
  updateOpportunityStages(stages: StageDraft[], reassign: Reassign, actor?: Actor): Promise<OpportunityStage[]>;
  /** Replaces the programme list. Programmes in use can't be removed. */
  updatePrograms(programs: ProgramDraft[], actor?: Actor): Promise<Program[]>;
  /** Replaces the source list; renames carry over to leads, rules and scoring, and leads of removed sources move as `reassign` says (by new name). */
  updateSources(sources: SourceDraft[], reassign: Reassign, actor?: Actor): Promise<string[]>;
  /** Replaces the custom field list; values of removed fields and of removed choices are cleared. */
  updateCustomFields(fields: CustomFieldDraft[], actor?: Actor): Promise<CustomField[]>;

  // Saved views
  listSavedViews(): Promise<SavedView[]>;
  saveView(input: SavedViewInput, actor?: Actor): Promise<SavedView>;
  deleteView(id: string, actor?: Actor): Promise<void>;

  /** Called after every change; returns an unsubscribe function. */
  subscribe(listener: () => void): () => void;
}
