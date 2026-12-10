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
});
export type Dataset = z.infer<typeof Dataset>;
