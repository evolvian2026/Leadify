import { cleanValue, fieldColumnId, formatValue, isFieldColumn } from "./custom-fields";
import { LEAD_SOURCES, LeadInput, QUALIFICATIONS, type CustomField, type CustomValue, type Lead, type LeadInputRaw, type Program, type Stage, type User } from "./types";

export interface LeadCsvContext {
  programs: Program[];
  stages: Stage[];
  users: User[];
  /** Current lead sources; defaults to the built-in list. */
  sources?: string[];
  /** Custom fields, exported and importable as extra columns. */
  fields?: CustomField[];
}

// --- Export --------------------------------------------------------------------

export function leadsToRows(leads: Lead[], ctx: LeadCsvContext): (string | number | null)[][] {
  const program = new Map(ctx.programs.map((p) => [p.id, p.name]));
  const stage = new Map(ctx.stages.map((s) => [s.id, s.name]));
  const user = new Map(ctx.users.map((u) => [u.id, u]));
  const header = [
    "First name",
    "Last name",
    "Email",
    "Phone",
    "City",
    "State",
    "Qualification",
    "Programme",
    "Intake",
    "Source",
    "Stage",
    "Owner",
    "Owner email",
    "Quality score",
    "Engagement score",
    "Created",
    "Updated",
    ...(ctx.fields ?? []).map((f) => f.label),
  ];
  return [
    header,
    ...leads.map((l) => {
      const owner = l.ownerId ? user.get(l.ownerId) : undefined;
      return [
        l.firstName,
        l.lastName,
        l.email,
        l.phone,
        l.city,
        l.state,
        l.qualification,
        l.programId ? (program.get(l.programId) ?? "") : "",
        l.intake,
        l.source,
        stage.get(l.stageId) ?? "",
        owner?.name ?? "",
        owner?.email ?? "",
        l.qualityScore,
        l.engagementScore,
        l.createdAt,
        l.updatedAt,
        ...(ctx.fields ?? []).map((f) => formatValue(f, l.customFields[f.id])),
      ];
    }),
  ];
}

// --- Import --------------------------------------------------------------------

export const IMPORT_FIELDS = {
  firstName: "First name",
  lastName: "Last name",
  fullName: "Full name (split into first and last)",
  email: "Email",
  phone: "Phone",
  city: "City",
  state: "State",
  qualification: "Qualification",
  programme: "Programme",
  intake: "Intake",
  source: "Source",
  stage: "Stage",
  ownerEmail: "Owner email",
} as const;
export type ImportField = keyof typeof IMPORT_FIELDS;
/** Column index → field (a built-in one or `cf:<field id>`), or "" to skip the column. */
export type ColumnMapping = (ImportField | `cf:${string}` | "")[];

const ALIASES: Record<ImportField, string[]> = {
  firstName: ["first name", "firstname", "first", "given name"],
  lastName: ["last name", "lastname", "last", "surname", "family name"],
  fullName: ["name", "full name", "student name", "student", "lead name"],
  email: ["email", "email address", "e-mail", "mail"],
  phone: ["phone", "mobile", "mobile number", "phone number", "contact number", "contact", "whatsapp"],
  city: ["city", "town"],
  state: ["state", "region", "province"],
  qualification: ["qualification", "education", "highest qualification"],
  programme: ["programme", "program", "course", "programme of interest", "course interested"],
  intake: ["intake", "session", "batch"],
  source: ["source", "lead source", "channel"],
  stage: ["stage", "status", "lead stage"],
  ownerEmail: ["owner email", "counsellor email", "assigned to email"],
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Guesses which field each column holds from its header. Each field is used once. */
export function autoMap(headers: string[], fields: CustomField[] = []): ColumnMapping {
  const used = new Set<string>();
  return headers.map((h) => {
    const n = norm(h);
    const field = (Object.keys(ALIASES) as ImportField[]).find((f) => !used.has(f) && ALIASES[f].some((a) => norm(a) === n));
    const custom = field ? undefined : fields.find((f) => !used.has(fieldColumnId(f.id)) && norm(f.label) === n);
    const key = field ?? (custom ? fieldColumnId(custom.id) : "");
    if (key) used.add(key);
    return key as ColumnMapping[number];
  });
}

export interface ImportRow {
  /** 1-based line number in the file, counting the header as line 1. */
  line: number;
  input: LeadInputRaw;
}
export interface ImportError {
  line: number;
  message: string;
}

function findBy<T>(list: readonly T[], value: string, key: (t: T) => string): T | undefined {
  const v = norm(value);
  return list.find((x) => norm(key(x)) === v);
}

/** Turns data rows into validated lead inputs, collecting a message for every row that can't be imported. */
export function rowsToInputs(rows: string[][], mapping: ColumnMapping, ctx: LeadCsvContext): { valid: ImportRow[]; errors: ImportError[] } {
  const valid: ImportRow[] = [];
  const errors: ImportError[] = [];

  rows.forEach((cells, i) => {
    const line = i + 2;
    const get = (f: ImportField) => {
      const idx = mapping.indexOf(f);
      return idx >= 0 ? (cells[idx] ?? "").trim() : "";
    };
    const problems: string[] = [];

    let firstName = get("firstName");
    let lastName = get("lastName");
    const full = get("fullName");
    if (!firstName && full) {
      const parts = full.split(/\s+/);
      firstName = parts[0];
      lastName ||= parts.slice(1).join(" ");
    }

    const raw: LeadInputRaw = { firstName, lastName, email: get("email"), phone: get("phone"), city: get("city"), state: get("state") };

    const q = get("qualification");
    if (q) {
      const match = findBy(QUALIFICATIONS, q, (x) => x);
      if (match) raw.qualification = match;
      else problems.push(`Unknown qualification “${q}”`);
    }
    const p = get("programme");
    if (p) {
      const match = findBy(ctx.programs, p, (x) => x.name);
      if (match) raw.programId = match.id;
      else problems.push(`Unknown programme “${p}”`);
    }
    const src = get("source");
    if (src) {
      const match = findBy(ctx.sources ?? LEAD_SOURCES, src, (x) => x);
      if (match) raw.source = match;
      else problems.push(`Unknown source “${src}”`);
    }
    const st = get("stage");
    if (st) {
      const match = findBy(ctx.stages, st, (x) => x.name);
      if (match) raw.stageId = match.id;
      else problems.push(`Unknown stage “${st}”`);
    }
    const oe = get("ownerEmail");
    if (oe) {
      const match = ctx.users.find((u) => u.email.toLowerCase() === oe.toLowerCase());
      if (match) raw.ownerId = match.id;
      else problems.push(`No user with email “${oe}”`);
    }
    const intake = get("intake");
    if (intake) raw.intake = intake;

    const custom: Record<string, CustomValue> = {};
    mapping.forEach((m, idx) => {
      if (!m || !isFieldColumn(m)) return;
      const field = ctx.fields?.find((f) => fieldColumnId(f.id) === m);
      const text = (cells[idx] ?? "").trim();
      if (!field || !text) return;
      const r = cleanValue(field, text);
      if ("error" in r) problems.push(r.error);
      else custom[field.id] = r.value;
    });
    if (Object.keys(custom).length) raw.customFields = custom;

    const parsed = LeadInput.safeParse(raw);
    if (!parsed.success) problems.push(...parsed.error.issues.map((iss) => iss.message));

    if (problems.length) errors.push({ line, message: problems.join("; ") });
    else valid.push({ line, input: raw });
  });

  return { valid, errors };
}

export const MAX_IMPORT_ROWS = 5000;

export function importTemplateCsvRows(): string[][] {
  return [
    ["First name", "Last name", "Email", "Phone", "City", "State", "Qualification", "Programme", "Intake", "Source"],
    ["Asha", "Rao", "asha.rao@example.com", "+91 90000 11111", "Pune", "Maharashtra", "Class 12", "BBA", "Jul 2027", "Website"],
  ];
}
