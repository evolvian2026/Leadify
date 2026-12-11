import type { CustomField, CustomFieldType, CustomValue } from "./types";

export const FIELD_TYPE_LABELS: Record<CustomFieldType, string> = {
  TEXT: "Text",
  NUMBER: "Number",
  DATE: "Date",
  SELECT: "Pick from a list",
  CHECKBOX: "Yes / no",
};

/** Grid column id for a custom field. */
export const fieldColumnId = (id: string) => `cf:${id}`;
export const isFieldColumn = (col: string) => col.startsWith("cf:");

/**
 * Checks and normalises one value for a field. Empty input becomes null.
 * Text from CSV or form inputs is converted (numbers, yes/no, dates, list choices matched case-insensitively).
 */
export function cleanValue(field: CustomField, value: unknown): { value: CustomValue } | { error: string } {
  if (value === null || value === undefined || (typeof value === "string" && value.trim() === "")) {
    return { value: field.type === "CHECKBOX" ? false : null };
  }
  switch (field.type) {
    case "TEXT": {
      const v = String(value).trim();
      return v.length > 500 ? { error: `${field.label}: use 500 characters or fewer` } : { value: v };
    }
    case "NUMBER": {
      const n = typeof value === "number" ? value : Number(String(value).replace(/[,\s₹]/g, ""));
      return Number.isFinite(n) ? { value: n } : { error: `${field.label} must be a number` };
    }
    case "DATE": {
      const v = String(value).trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(new Date(`${v}T00:00:00`).getTime())) return { value: v };
      const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v); // DD/MM/YYYY, as written in India
      if (m) {
        const iso = `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
        const d = new Date(`${iso}T00:00:00`);
        if (!Number.isNaN(d.getTime()) && d.getDate() === Number(m[1])) return { value: iso };
      }
      return { error: `${field.label} must be a date (YYYY-MM-DD or DD/MM/YYYY)` };
    }
    case "SELECT": {
      const v = String(value).trim().toLowerCase();
      const match = field.options.find((o) => o.toLowerCase() === v);
      return match ? { value: match } : { error: `${field.label}: “${String(value)}” isn't one of the choices` };
    }
    case "CHECKBOX": {
      if (typeof value === "boolean") return { value };
      const v = String(value).trim().toLowerCase();
      if (["yes", "y", "true", "1"].includes(v)) return { value: true };
      if (["no", "n", "false", "0"].includes(v)) return { value: false };
      return { error: `${field.label} must be yes or no` };
    }
  }
}

/** Cleans a set of values against the field definitions; unknown fields are errors. */
export function cleanValues(fields: CustomField[], values: Record<string, unknown>): { values: Record<string, CustomValue>; errors: string[] } {
  const byId = new Map(fields.map((f) => [f.id, f]));
  const out: Record<string, CustomValue> = {};
  const errors: string[] = [];
  for (const [id, raw] of Object.entries(values)) {
    const field = byId.get(id);
    if (!field) {
      errors.push(`Unknown field ${id}`);
      continue;
    }
    const r = cleanValue(field, raw);
    if ("error" in r) errors.push(r.error);
    else out[id] = r.value;
  }
  return { values: out, errors };
}

/** How a value reads in the grid, the lead page and CSV exports. */
export function formatValue(field: CustomField, value: CustomValue | undefined): string {
  if (value === null || value === undefined || value === "") return "";
  if (field.type === "CHECKBOX") return value ? "Yes" : "No";
  if (field.type === "NUMBER" && typeof value === "number") return value.toLocaleString("en-IN");
  if (field.type === "DATE" && typeof value === "string") {
    const d = new Date(`${value}T00:00:00`);
    return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  }
  return String(value);
}
