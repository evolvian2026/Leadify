import { Faker, base, en, en_IN } from "@faker-js/faker";
import { engagementScore, qualityScore } from "./scoring";
import {
  CALL_OUTCOMES,
  DEFAULT_SETTINGS,
  LEAD_SOURCES,
  LOST_REASONS,
  QUALIFICATIONS,
  type Activity,
  type ActivityType,
  type Dataset,
  type Lead,
  type Opportunity,
  type OpportunityStage,
  type Program,
  type Stage,
  type Task,
  type Team,
  type User,
} from "./types";

export interface SeedOptions {
  seed?: number;
  leads?: number;
  /** Reference "now"; fixed by default so the data is reproducible. */
  now?: Date;
}

export const DEFAULT_NOW = new Date("2026-12-10T09:00:00.000Z");
const DAY_MS = 86_400_000;

const id = (prefix: string, n: number) => `${prefix}_${String(n).padStart(5, "0")}`;

export const STAGES: Stage[] = [
  { id: "stg_new", name: "New Enquiry", order: 1, type: "OPEN" },
  { id: "stg_contacted", name: "Contacted", order: 2, type: "OPEN" },
  { id: "stg_counselling", name: "Counselling Scheduled", order: 3, type: "OPEN" },
  { id: "stg_counselled", name: "Counselled", order: 4, type: "OPEN" },
  { id: "stg_application", name: "Application Started", order: 5, type: "OPEN" },
  { id: "stg_enrolled", name: "Enrolled", order: 6, type: "WON" },
  { id: "stg_lost", name: "Not Interested", order: 7, type: "LOST" },
];

export const OPPORTUNITY_STAGES: OpportunityStage[] = [
  { id: "ost_started", name: "Application Started", order: 1, type: "OPEN", probability: 20 },
  { id: "ost_docs", name: "Documents Submitted", order: 2, type: "OPEN", probability: 40 },
  { id: "ost_review", name: "Under Review", order: 3, type: "OPEN", probability: 55 },
  { id: "ost_offer", name: "Offer Issued", order: 4, type: "OPEN", probability: 75 },
  { id: "ost_fee", name: "Fee Pending", order: 5, type: "OPEN", probability: 90 },
  { id: "ost_enrolled", name: "Enrolled", order: 6, type: "WON", probability: 100 },
  { id: "ost_lost", name: "Lost", order: 7, type: "LOST", probability: 0 },
];

export const PROGRAMS: Program[] = [
  { id: "prg_bba", name: "BBA", level: "UG", fee: 450_000 },
  { id: "prg_bcom", name: "B.Com (Hons)", level: "UG", fee: 320_000 },
  { id: "prg_bca", name: "BCA", level: "UG", fee: 400_000 },
  { id: "prg_btech_cse", name: "B.Tech Computer Science", level: "UG", fee: 1_200_000 },
  { id: "prg_bdes", name: "B.Des", level: "UG", fee: 900_000 },
  { id: "prg_mba", name: "MBA", level: "PG", fee: 1_400_000 },
  { id: "prg_mca", name: "MCA", level: "PG", fee: 600_000 },
  { id: "prg_msc_ds", name: "M.Sc Data Science", level: "PG", fee: 550_000 },
  { id: "prg_dip_dm", name: "Diploma in Digital Marketing", level: "DIPLOMA", fee: 120_000 },
  { id: "prg_cert_ai", name: "Certificate in Applied AI", level: "CERTIFICATE", fee: 80_000 },
];

const INTAKES = ["Jan 2027", "Jul 2027", "Jan 2028"];

const NOTES = [
  "Student wants to compare fees with two other colleges before deciding.",
  "Parents will join the next counselling session.",
  "Interested in the scholarship test; shared the dates.",
  "Asked about hostel availability and fees.",
  "Waiting for Class 12 board results.",
  "Prefers a weekend call after 5 pm.",
  "Needs an education loan; shared the partner bank details.",
  "Keen on placements; sent last year's placement report.",
  "Considering the online option because of a job.",
  "Asked whether lateral entry is possible.",
];



const startOfLocalDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

/** Builds a reproducible education-CRM sample dataset. */
export function generateDataset(opts: SeedOptions = {}): Dataset {
  const { seed = 42, leads: leadCount = 2000, now = DEFAULT_NOW } = opts;
  const f = new Faker({ locale: [en_IN, en, base] });
  f.seed(seed);

  const iso = (d: Date) => d.toISOString();
  const between = (from: Date, to: Date) => f.date.between({ from, to });

  // --- Users and teams -------------------------------------------------------
  const users: User[] = [];
  const mkUser = (role: User["role"], teamId: string | null): User => {
    const n = users.length + 1;
    const first = f.person.firstName();
    const last = f.person.lastName();
    const u: User = {
      id: id("usr", n),
      name: `${first} ${last}`,
      email: `${first}.${last}.${n}@leadify.test`.toLowerCase().replace(/[^a-z0-9.@]/g, ""),
      role,
      teamId,
      active: true,
      maxOpenLeads: role === "REP" ? 250 : 50,
    };
    users.push(u);
    return u;
  };

  mkUser("ADMIN", null);
  const teamDefs = [
    { id: "team_ug", name: "UG Admissions" },
    { id: "team_pg", name: "PG & Executive Admissions" },
  ];
  const teams: Team[] = teamDefs.map((t) => ({ ...t, managerId: mkUser("MANAGER", t.id).id }));
  const repsByTeam: Record<string, User[]> = {};
  for (const t of teams) repsByTeam[t.id] = Array.from({ length: 5 }, () => mkUser("REP", t.id));
  users[users.length - 1].active = false; // one inactive counsellor, to exercise assignment rules

  // --- Leads, activities, tasks, opportunities -------------------------------
  const leads: Lead[] = [];
  const activities: Activity[] = [];
  const tasks: Task[] = [];
  const opportunities: Opportunity[] = [];

  const stageWeights = [
    { weight: 22, value: "stg_new" },
    { weight: 20, value: "stg_contacted" },
    { weight: 12, value: "stg_counselling" },
    { weight: 12, value: "stg_counselled" },
    { weight: 10, value: "stg_application" },
    { weight: 8, value: "stg_enrolled" },
    { weight: 16, value: "stg_lost" },
  ];
  const sourceWeights = LEAD_SOURCES.map((value) => ({
    value,
    weight: { Website: 20, "Google Ads": 18, Facebook: 12, Instagram: 12, "Education Portal": 14 }[value as string] ?? 6,
  }));
  const stageOrder = Object.fromEntries(STAGES.map((s) => [s.id, s.order]));

  for (let i = 1; i <= leadCount; i++) {
    const leadId = id("lead", i);
    const createdAt = between(new Date(now.getTime() - 180 * DAY_MS), new Date(now.getTime() - 60_000));
    const stageId = f.helpers.weightedArrayElement(stageWeights);
    const qualification = f.helpers.arrayElement(QUALIFICATIONS);
    const wantsPg = qualification === "Graduate" || qualification === "Postgraduate" || qualification === "Working Professional";
    const teamId = wantsPg ? "team_pg" : "team_ug";
    const levelPrograms = PROGRAMS.filter((p) =>
      wantsPg ? p.level !== "UG" : p.level === "UG" || p.level === "DIPLOMA" || p.level === "CERTIFICATE",
    );
    const program = f.datatype.boolean(0.9) ? f.helpers.arrayElement(levelPrograms) : null;
    const owner = stageId === "stg_new" && f.datatype.boolean(0.15) ? null : f.helpers.arrayElement(repsByTeam[teamId]);
    const first = f.person.firstName();
    const last = f.person.lastName();

    const email = f.datatype.boolean(0.92) ? f.internet.email({ firstName: first, lastName: last }).toLowerCase() : null;
    const lead: Lead = {
      id: leadId,
      firstName: first,
      lastName: last,
      email,
      // Every lead has an email or a phone, as the app requires.
      phone: !email || f.datatype.boolean(0.95) ? `+91 ${f.helpers.fromRegExp(/[6-9][0-9]{4} [0-9]{5}/)}` : null,
      city: f.location.city(),
      state: f.location.state(),
      qualification,
      programId: program?.id ?? null,
      intake: f.helpers.arrayElement(INTAKES),
      source: f.helpers.weightedArrayElement(sourceWeights),
      stageId,
      ownerId: owner?.id ?? null,
      qualityScore: 0,
      engagementScore: 0,
      customFields: {},
      createdAt: iso(createdAt),
      updatedAt: iso(createdAt),
      lastActivityAt: null,
    };

    // Activities: more for leads further down the funnel.
    const leadActivities: Activity[] = [];
    if (owner) {
      const depth = stageOrder[stageId];
      const count = stageId === "stg_new" ? f.number.int({ max: 1 }) : f.number.int({ min: depth, max: depth * 3 });
      const times = Array.from({ length: count }, () => between(createdAt, now)).sort((a, b) => a.getTime() - b.getTime());
      for (const t of times) {
        const type = f.helpers.weightedArrayElement<ActivityType>([
          { weight: 45, value: "CALL" },
          { weight: 20, value: "EMAIL" },
          { weight: 10, value: "MEETING" },
          { weight: 15, value: "NOTE" },
          { weight: 10, value: "STAGE_CHANGE" },
        ]);
        leadActivities.push({
          id: id("act", activities.length + leadActivities.length + 1),
          leadId,
          opportunityId: null,
          type,
          notes:
            type === "CALL"
              ? f.helpers.arrayElement(["Discussed eligibility", "Explained fee structure", "Shared scholarship details", "Follow-up call"])
              : type === "MEETING"
                ? f.helpers.arrayElement(["Counselling session", "Campus visit", "Parent meeting"])
                : type === "EMAIL"
                  ? f.helpers.arrayElement(["Sent brochure", "Sent application link", "Sent fee schedule"])
                  : type === "STAGE_CHANGE"
                    ? "Stage updated"
                    : f.helpers.arrayElement(NOTES),
          outcome: type === "CALL" ? f.helpers.arrayElement(CALL_OUTCOMES) : null,
          createdById: owner.id,
          createdAt: iso(t),
        });
      }
    }
    activities.push(...leadActivities);
    if (leadActivities.length) {
      lead.lastActivityAt = leadActivities[leadActivities.length - 1].createdAt;
      lead.updatedAt = lead.lastActivityAt;
    }

    // Tasks for open leads.
    const stage = STAGES.find((s) => s.id === stageId)!;
    if (owner && stage.type === "OPEN") {
      const n = f.number.int({ min: 0, max: 2 });
      for (let k = 0; k < n; k++) {
        const done = f.datatype.boolean(0.85); // most past-due tasks are completed
        const dueAt = between(new Date(now.getTime() - 10 * DAY_MS), new Date(now.getTime() + 14 * DAY_MS));
        const type = f.helpers.arrayElement(["CALL", "FOLLOW_UP", "COUNSELLING", "CAMPUS_VISIT", "DOCUMENT_CHECK"] as const);
        tasks.push({
          id: id("task", tasks.length + 1),
          leadId,
          title: {
            CALL: "Call student",
            FOLLOW_UP: "Follow up on enquiry",
            COUNSELLING: "Counselling session",
            CAMPUS_VISIT: "Campus visit",
            DOCUMENT_CHECK: "Verify documents",
          }[type],
          type,
          dueAt: iso(dueAt),
          priority: f.helpers.arrayElement(["LOW", "MEDIUM", "HIGH"] as const),
          assigneeId: owner.id,
          status: done && dueAt < now ? "DONE" : "OPEN",
          completedAt: done && dueAt < now ? iso(dueAt) : null,
        });
      }
    }

    // Opportunities (applications) for leads that reached the application stage.
    const reachedApplication = stageId === "stg_application" || stageId === "stg_enrolled";
    const lostAfterApplying = stageId === "stg_lost" && f.datatype.boolean(0.3);
    if (owner && program && (reachedApplication || lostAfterApplying)) {
      const oppStage =
        stageId === "stg_enrolled"
          ? OPPORTUNITY_STAGES.find((s) => s.id === "ost_enrolled")!
          : stageId === "stg_lost"
            ? OPPORTUNITY_STAGES.find((s) => s.id === "ost_lost")!
            : f.helpers.arrayElement(OPPORTUNITY_STAGES.filter((s) => s.type === "OPEN"));
      const oppCreated = between(createdAt, now);
      opportunities.push({
        id: id("opp", opportunities.length + 1),
        leadId,
        programId: program.id,
        stageId: oppStage.id,
        value: program.fee,
        probability: oppStage.probability,
        // Some open applications are already past their expected decision date.
        expectedCloseDate: iso(startOfLocalDay(between(new Date(now.getTime() - 20 * DAY_MS), new Date(now.getTime() + 120 * DAY_MS)))),
        ownerId: owner.id,
        lostReason: oppStage.type === "LOST" ? f.helpers.arrayElement(LOST_REASONS) : null,
        createdAt: iso(oppCreated),
        updatedAt: iso(oppCreated),
      });
    }

    lead.qualityScore = qualityScore(lead);
    lead.engagementScore = engagementScore(leadActivities, now);
    leads.push(lead);
  }

  return {
    users,
    teams,
    stages: STAGES,
    programs: PROGRAMS,
    leads,
    activities,
    tasks,
    opportunityStages: OPPORTUNITY_STAGES,
    opportunities,
    savedViews: [],
    fieldChanges: [],
    settings: structuredClone(DEFAULT_SETTINGS),
  };
}
