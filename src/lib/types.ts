import { z } from "zod";

/** Roles. In the education domain a "rep" is a counsellor. */
export const Role = z.enum(["ADMIN", "MANAGER", "REP"]);
export type Role = z.infer<typeof Role>;

export const User = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string().email(),
  role: Role,
  teamId: z.string().nullable(),
  active: z.boolean(),
  /** Maximum open leads the assignment engine may give this user. */
  maxOpenLeads: z.number().int().positive(),
});
export type User = z.infer<typeof User>;

export const Team = z.object({
  id: z.string(),
  name: z.string(),
  managerId: z.string(),
});
export type Team = z.infer<typeof Team>;

export const StageType = z.enum(["OPEN", "WON", "LOST"]);
export type StageType = z.infer<typeof StageType>;

/** Lead (enquiry) stages, admin-editable. */
export const Stage = z.object({
  id: z.string(),
  name: z.string(),
  order: z.number().int(),
  type: StageType,
});
export type Stage = z.infer<typeof Stage>;

export const ProgramLevel = z.enum(["UG", "PG", "DIPLOMA", "CERTIFICATE"]);
export type ProgramLevel = z.infer<typeof ProgramLevel>;

export const Program = z.object({
  id: z.string(),
  name: z.string(),
  level: ProgramLevel,
  /** Total programme fee in INR. */
  fee: z.number().int().nonnegative(),
});
export type Program = z.infer<typeof Program>;

export const LEAD_SOURCES = [
  "Website",
  "Google Ads",
  "Facebook",
  "Instagram",
  "Education Portal",
  "Education Fair",
  "Referral",
  "Walk-in",
  "School Partnership",
] as const;
export const LeadSource = z.enum(LEAD_SOURCES);
export type LeadSource = z.infer<typeof LeadSource>;

export const QUALIFICATIONS = ["Class 12", "Diploma", "Graduate", "Postgraduate", "Working Professional"] as const;
export const Qualification = z.enum(QUALIFICATIONS);
export type Qualification = z.infer<typeof Qualification>;

/** A prospective student. */
export const Lead = z.object({
  id: z.string(),
  firstName: z.string(),
  lastName: z.string(),
  email: z.string().email().nullable(),
  phone: z.string().nullable(),
  city: z.string(),
  state: z.string(),
  qualification: Qualification,
  programId: z.string().nullable(),
  /** Intended intake, e.g. "Jul 2027". */
  intake: z.string(),
  source: LeadSource,
  stageId: z.string(),
  ownerId: z.string().nullable(),
  qualityScore: z.number().int().min(0).max(100),
  engagementScore: z.number().int().min(0).max(100),
  customFields: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  createdAt: z.string(),
  updatedAt: z.string(),
  lastActivityAt: z.string().nullable(),
});
export type Lead = z.infer<typeof Lead>;

export const ActivityType = z.enum(["CALL", "EMAIL", "MEETING", "NOTE", "STAGE_CHANGE", "SYSTEM"]);
export type ActivityType = z.infer<typeof ActivityType>;

export const Activity = z.object({
  id: z.string(),
  leadId: z.string(),
  opportunityId: z.string().nullable(),
  type: ActivityType,
  notes: z.string(),
  outcome: z.string().nullable(),
  createdById: z.string(),
  createdAt: z.string(),
});
export type Activity = z.infer<typeof Activity>;

export const TaskType = z.enum(["CALL", "FOLLOW_UP", "COUNSELLING", "CAMPUS_VISIT", "DOCUMENT_CHECK"]);
export type TaskType = z.infer<typeof TaskType>;
export const TaskStatus = z.enum(["OPEN", "DONE"]);
export const Priority = z.enum(["LOW", "MEDIUM", "HIGH"]);

export const Task = z.object({
  id: z.string(),
  leadId: z.string(),
  title: z.string(),
  type: TaskType,
  dueAt: z.string(),
  priority: Priority,
  assigneeId: z.string(),
  status: TaskStatus,
  completedAt: z.string().nullable(),
});
export type Task = z.infer<typeof Task>;

/** Opportunity stages (the application / enrolment pipeline). */
export const OpportunityStage = z.object({
  id: z.string(),
  name: z.string(),
  order: z.number().int(),
  type: StageType,
  /** Default win probability, 0–100. */
  probability: z.number().int().min(0).max(100),
});
export type OpportunityStage = z.infer<typeof OpportunityStage>;

/** An application for a programme; value is the fee in INR. */
export const Opportunity = z.object({
  id: z.string(),
  leadId: z.string(),
  programId: z.string(),
  stageId: z.string(),
  value: z.number().int().nonnegative(),
  probability: z.number().int().min(0).max(100),
  expectedCloseDate: z.string(),
  ownerId: z.string(),
  lostReason: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type Opportunity = z.infer<typeof Opportunity>;

/** Fields a user can set when creating or editing a lead. */
export const LeadInput = z
  .object({
    firstName: z.string().trim().min(1, "First name is required").max(80),
    lastName: z.string().trim().max(80).default(""),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(160)
      .pipe(z.union([z.literal(""), z.string().email("Enter a valid email")]))
      .transform((v) => v || null)
      .nullable()
      .default(null),
    phone: z
      .string()
      .trim()
      .max(30)
      .refine((v) => v === "" || /^\+?[0-9 ()-]{7,20}$/.test(v), "Enter a valid phone number")
      .transform((v) => v || null)
      .nullable()
      .default(null),
    city: z.string().trim().max(80).default(""),
    state: z.string().trim().max(80).default(""),
    qualification: Qualification.default("Class 12"),
    programId: z.string().nullable().default(null),
    intake: z.string().trim().max(20).default(""),
    source: LeadSource.default("Website"),
    stageId: z.string().default("stg_new"),
    ownerId: z.string().nullable().default(null),
  })
  .refine((l) => l.email || l.phone, { message: "Add an email or a phone number", path: ["email"] });
export type LeadInput = z.infer<typeof LeadInput>;
export type LeadInputRaw = z.input<typeof LeadInput>;

/** Filters a lead list can be narrowed by; stored in saved views. */
export const LeadFilters = z.object({
  search: z.string().optional(),
  ownerIds: z.array(z.string().nullable()).optional(),
  stageIds: z.array(z.string()).optional(),
  sources: z.array(z.string()).optional(),
  programIds: z.array(z.string()).optional(),
  intakes: z.array(z.string()).optional(),
  qualifications: z.array(z.string()).optional(),
  /** Created within the last N days (relative, so saved views stay current). */
  createdWithinDays: z.number().int().positive().optional(),
  minQuality: z.number().int().min(0).max(100).optional(),
});
export type LeadFilters = z.infer<typeof LeadFilters>;

export const SavedView = z.object({
  id: z.string(),
  ownerId: z.string(),
  name: z.string().trim().min(1).max(60),
  filters: LeadFilters,
  columns: z.array(z.string()),
  sortBy: z.string(),
  sortDir: z.enum(["asc", "desc"]),
  /** Visible to everyone in the owner's team. */
  sharedWithTeam: z.boolean(),
  teamId: z.string().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SavedView = z.infer<typeof SavedView>;

/** Activity types a user can log by hand (the others are recorded by the system). */
export const LOGGABLE_ACTIVITY_TYPES = ["CALL", "EMAIL", "MEETING", "NOTE"] as const;
export const CALL_OUTCOMES = ["Connected", "No answer", "Busy", "Call back later", "Wrong number"] as const;

export const ActivityInput = z
  .object({
    type: z.enum(LOGGABLE_ACTIVITY_TYPES),
    notes: z.string().trim().max(2000).default(""),
    outcome: z.enum(CALL_OUTCOMES).nullable().default(null),
    /** When it happened; defaults to now. Can't be in the future. */
    at: z.string().datetime({ offset: true }).optional(),
  })
  .refine((a) => a.type === "CALL" || a.notes.length > 0, { message: "Add some notes", path: ["notes"] })
  .refine((a) => a.type !== "CALL" || a.outcome !== null, { message: "Choose how the call went", path: ["outcome"] });
export type ActivityInput = z.infer<typeof ActivityInput>;
export type ActivityInputRaw = z.input<typeof ActivityInput>;

export const TaskInput = z.object({
  leadId: z.string(),
  title: z.string().trim().min(1, "Add a title").max(120),
  type: TaskType,
  dueAt: z.string().datetime({ offset: true, message: "Choose a due date" }),
  priority: Priority.default("MEDIUM"),
  /** Defaults to the person creating it. */
  assigneeId: z.string().optional(),
});
export type TaskInput = z.infer<typeof TaskInput>;
export type TaskInputRaw = z.input<typeof TaskInput>;

/** Fields that can be changed on an existing task (edit or reschedule). */
export const TaskPatch = TaskInput.omit({ leadId: true }).partial();
export type TaskPatch = z.infer<typeof TaskPatch>;

/** Common reasons an application is lost; users can also type their own. */
export const LOST_REASONS = ["Chose another institute", "Fee too high", "Not eligible", "Deferred to next year", "No response"] as const;

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");

/** Fields a user sets when starting an application. */
export const OpportunityInput = z.object({
  leadId: z.string().min(1, "Choose a student"),
  programId: z.string().min(1, "Choose a programme"),
  /** Fee in INR; defaults to the programme fee. */
  value: z.number({ error: "Enter the fee" }).int("Use whole rupees").nonnegative("The fee can't be negative").max(100_000_000, "That fee looks too high").optional(),
  /** Expected decision date, YYYY-MM-DD. */
  expectedCloseDate: dateOnly,
  ownerId: z.string().optional(),
});
export type OpportunityInputRaw = z.input<typeof OpportunityInput>;

/** Fields a user can change on an application (stage changes go through moveOpportunity). */
export const OpportunityPatch = z
  .object({
    programId: z.string().min(1, "Choose a programme"),
    value: z.number({ error: "Enter the fee" }).int("Use whole rupees").nonnegative("The fee can't be negative").max(100_000_000, "That fee looks too high"),
    probability: z.number({ error: "Enter a probability" }).int().min(0, "Use 0 to 100").max(100, "Use 0 to 100"),
    expectedCloseDate: dateOnly,
    ownerId: z.string(),
  })
  .partial();
export type OpportunityPatch = z.infer<typeof OpportunityPatch>;

/** One field's change on a lead, for the History tab. Values are stored raw (ids, not names). */
export const FieldChange = z.object({
  id: z.string(),
  leadId: z.string(),
  field: z.string(),
  from: z.union([z.string(), z.number(), z.null()]),
  to: z.union([z.string(), z.number(), z.null()]),
  changedById: z.string(),
  changedAt: z.string(),
});
export type FieldChange = z.infer<typeof FieldChange>;

export const Dataset = z.object({
  users: z.array(User),
  teams: z.array(Team),
  stages: z.array(Stage),
  programs: z.array(Program),
  leads: z.array(Lead),
  activities: z.array(Activity),
  tasks: z.array(Task),
  opportunityStages: z.array(OpportunityStage),
  opportunities: z.array(Opportunity),
  savedViews: z.array(SavedView),
  fieldChanges: z.array(FieldChange),
});
export type Dataset = z.infer<typeof Dataset>;
