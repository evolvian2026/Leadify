import { ArrowRight } from "lucide-react";
import { formatValue } from "@/lib/custom-fields";
import type { CustomField, FieldChange, Lead, Program, Stage, User } from "@/lib/types";
import { formatDateTime } from "@/lib/utils";

const FIELD_LABELS: Record<string, string> = {
  firstName: "First name",
  lastName: "Last name",
  email: "Email",
  phone: "Phone",
  city: "City",
  state: "State",
  qualification: "Qualification",
  programId: "Programme",
  intake: "Intake",
  source: "Source",
  stageId: "Stage",
  ownerId: "Owner",
};

/** Field-by-field change history of a lead, newest first, ending with its creation. */
export function HistoryPanel({
  lead,
  changes,
  users,
  stages,
  programs,
  fields = [],
}: {
  fields?: CustomField[];
  lead: Lead;
  changes: FieldChange[];
  users: Map<string, User>;
  stages: Map<string, Stage>;
  programs: Map<string, Program>;
}) {
  const fieldDef = (field: string) => (field.startsWith("cf:") ? fields.find((f) => f.id === field.slice(3)) : undefined);
  const show = (field: string, v: FieldChange["from"]) => {
    const def = fieldDef(field);
    if (def && v !== null && v !== "") return def.type === "CHECKBOX" ? String(v) : formatValue(def, v);
    if (v === null || v === "") return <span className="text-zinc-400 italic">{field === "ownerId" ? "Unassigned" : "empty"}</span>;
    if (field === "stageId") return stages.get(String(v))?.name ?? String(v);
    if (field === "ownerId") return users.get(String(v))?.name ?? String(v);
    if (field === "programId") return programs.get(String(v))?.name ?? String(v);
    return String(v);
  };

  return (
    <div>
      <ol className="divide-y divide-zinc-100 dark:divide-zinc-800">
        {changes.map((c) => (
          <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 text-sm">
            <span className="flex flex-wrap items-center gap-x-2">
              <span className="font-medium">{FIELD_LABELS[c.field] ?? fieldDef(c.field)?.label ?? "Removed field"}</span>
              <span className="text-zinc-600 dark:text-zinc-400">{show(c.field, c.from)}</span>
              <ArrowRight className="h-3.5 w-3.5 text-zinc-400" aria-label="changed to" />
              <span>{show(c.field, c.to)}</span>
            </span>
            <span className="text-xs text-zinc-500">
              {users.get(c.changedById)?.name ?? "Someone"} · {formatDateTime(c.changedAt)}
            </span>
          </li>
        ))}
        <li className="flex flex-wrap items-baseline justify-between gap-x-4 py-3 text-sm">
          <span className="font-medium">Lead created</span>
          <span className="text-xs text-zinc-500">
            Source: {lead.source} · {formatDateTime(lead.createdAt)}
          </span>
        </li>
      </ol>
      {changes.length === 0 && (
        <p className="mt-2 text-xs text-zinc-500">No field has been changed since this lead was created (or since history tracking began).</p>
      )}
    </div>
  );
}
