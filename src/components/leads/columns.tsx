import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { fieldColumnId, formatValue } from "@/lib/custom-fields";
import type { CustomField, Lead, LeadFilters, Program, Stage, User } from "@/lib/types";
import { cn, formatDate, timeAgo } from "@/lib/utils";

export interface ColumnContext {
  stages: Map<string, Stage>;
  programs: Map<string, Program>;
  users: Map<string, User>;
  /** Where new leads start; shown with the brand colour. */
  firstOpenStageId?: string;
}

export interface Column {
  id: string;
  label: string;
  /** Field to sort by; omitted when the column isn't sortable. */
  sortKey?: keyof Lead;
  render: (lead: Lead, ctx: ColumnContext) => ReactNode;
  className?: string;
}

function ScoreCell({ value }: { value: number }) {
  const tone = value >= 70 ? "bg-emerald-500" : value >= 40 ? "bg-amber-500" : "bg-zinc-400";
  return (
    <span className="flex items-center gap-2" title={`${value} / 100`}>
      <span className="h-1.5 w-12 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <span className={cn("block h-full rounded-full", tone)} style={{ width: `${value}%` }} />
      </span>
      <span className="w-6 text-right tabular-nums">{value}</span>
    </span>
  );
}

function stageTone(stage: Stage | undefined, firstOpen?: string) {
  return stage?.type === "WON" ? "success" : stage?.type === "LOST" ? "danger" : stage && stage.id === firstOpen ? "brand" : "neutral";
}

const muted = <span className="text-zinc-400">—</span>;

/** The name column is rendered by the grid itself (link + checkbox) and is always shown. */
export const COLUMNS: Column[] = [
  { id: "phone", label: "Phone", render: (l) => l.phone ?? muted, className: "whitespace-nowrap" },
  { id: "email", label: "Email", sortKey: "email", render: (l) => l.email ?? muted },
  {
    id: "stage",
    label: "Stage",
    render: (l, c) => {
      const s = c.stages.get(l.stageId);
      return <Badge tone={stageTone(s, c.firstOpenStageId)}>{s?.name ?? "—"}</Badge>;
    },
  },
  {
    id: "owner",
    label: "Owner",
    render: (l, c) => (l.ownerId ? (c.users.get(l.ownerId)?.name ?? "—") : <span className="text-zinc-400 italic">Unassigned</span>),
    className: "whitespace-nowrap",
  },
  { id: "program", label: "Programme", render: (l, c) => (l.programId ? c.programs.get(l.programId)?.name : muted), className: "whitespace-nowrap" },
  { id: "intake", label: "Intake", render: (l) => l.intake || muted, className: "whitespace-nowrap" },
  { id: "source", label: "Source", sortKey: "source", render: (l) => l.source, className: "whitespace-nowrap" },
  { id: "qualification", label: "Qualification", sortKey: "qualification", render: (l) => l.qualification, className: "whitespace-nowrap" },
  { id: "city", label: "City", sortKey: "city", render: (l) => l.city || muted, className: "whitespace-nowrap" },
  { id: "state", label: "State", sortKey: "state", render: (l) => l.state || muted, className: "whitespace-nowrap" },
  { id: "quality", label: "Quality", sortKey: "qualityScore", render: (l) => <ScoreCell value={l.qualityScore} /> },
  { id: "engagement", label: "Engagement", sortKey: "engagementScore", render: (l) => <ScoreCell value={l.engagementScore} /> },
  { id: "created", label: "Created", sortKey: "createdAt", render: (l) => formatDate(l.createdAt), className: "whitespace-nowrap" },
  { id: "updated", label: "Updated", sortKey: "updatedAt", render: (l) => timeAgo(l.updatedAt), className: "whitespace-nowrap" },
  {
    id: "lastActivity",
    label: "Last activity",
    sortKey: "lastActivityAt",
    render: (l) => (l.lastActivityAt ? timeAgo(l.lastActivityAt) : <span className="text-zinc-400">Never</span>),
    className: "whitespace-nowrap",
  },
];

export const COLUMN_IDS = new Set(COLUMNS.map((c) => c.id));

/** One grid column per custom field, after the built-in ones. */
export function customColumns(fields: CustomField[]): Column[] {
  return fields.map((f) => ({
    id: fieldColumnId(f.id),
    label: f.label,
    render: (l) => formatValue(f, l.customFields[f.id]) || muted,
    className: f.type === "NUMBER" ? "whitespace-nowrap text-right tabular-nums" : "whitespace-nowrap",
  }));
}

export function defaultColumns(user: User): string[] {
  const cols = ["phone", "stage", "owner", "program", "source", "quality", "created"];
  return user.role === "REP" ? cols.filter((c) => c !== "owner") : cols;
}

export interface ViewDefinition {
  id: string;
  name: string;
  filters: LeadFilters;
  columns: string[];
  sortBy: keyof Lead;
  sortDir: "asc" | "desc";
  builtIn: boolean;
  shared?: boolean;
  ownerId?: string;
}

/** Ready-made views every user gets. */
export function builtInViews(user: User, openStageIds: string[]): ViewDefinition[] {
  const base = { columns: defaultColumns(user), sortBy: "createdAt" as const, sortDir: "desc" as const, builtIn: true };
  const views: ViewDefinition[] = [{ ...base, id: "builtin:all", name: "All leads", filters: {} }];
  if (user.role === "REP") views.push({ ...base, id: "builtin:mine-open", name: "My open leads", filters: { stageIds: openStageIds } });
  views.push({ ...base, id: "builtin:new-week", name: "New this week", filters: { createdWithinDays: 7 } });
  if (user.role !== "REP") views.push({ ...base, id: "builtin:unassigned", name: "Unassigned", filters: { ownerIds: [null] } });
  views.push({
    ...base,
    id: "builtin:hot",
    name: "High quality, still open",
    filters: { minQuality: 70, stageIds: openStageIds },
    sortBy: "qualityScore",
  });
  views.push({
    ...base,
    id: "builtin:stale",
    name: "Longest since last contact",
    filters: { stageIds: openStageIds },
    columns: [...base.columns.filter((c) => c !== "created"), "lastActivity"],
    sortBy: "lastActivityAt",
    sortDir: "asc",
  });
  return views;
}
