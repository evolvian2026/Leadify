import type { Role } from "./types";
import type { DashboardFilters, RangePreset } from "./dashboard";
import { RANGE_PRESETS } from "./dashboard";

/** Widths on the 12-column grid (wide screens; phones stack everything). */
export const WIDGET_SIZES = [4, 6, 8, 12] as const;
export type WidgetSize = (typeof WIDGET_SIZES)[number];
export const SIZE_LABELS: Record<WidgetSize, string> = {
  4: "Third",
  6: "Half",
  8: "Two thirds",
  12: "Full width",
};

export const WIDGET_IDS = [
  "kpis",
  "trend",
  "funnel",
  "stages",
  "sources",
  "leaderboard",
  "overdue",
  "pipeline",
  "programmes",
  "activity",
  "tasks",
] as const;
export type WidgetId = (typeof WIDGET_IDS)[number];

export interface WidgetDef {
  title: string;
  /** Who can add it. Counsellors only see their own work, so team widgets are hidden from them. */
  roles: Role[];
  minSize: WidgetSize;
}

const ALL: Role[] = ["ADMIN", "MANAGER", "REP"];
const MANAGERS: Role[] = ["ADMIN", "MANAGER"];

export const WIDGETS: Record<WidgetId, WidgetDef> = {
  kpis: { title: "Key numbers", roles: ALL, minSize: 8 },
  trend: { title: "Enquiry trend", roles: ALL, minSize: 6 },
  funnel: { title: "Enquiry to enrolment funnel", roles: ALL, minSize: 4 },
  stages: { title: "Leads by stage", roles: ALL, minSize: 4 },
  sources: { title: "Leads by source", roles: ALL, minSize: 4 },
  leaderboard: { title: "Counsellor leaderboard", roles: MANAGERS, minSize: 8 },
  overdue: {
    title: "Overdue tasks by counsellor",
    roles: MANAGERS,
    minSize: 4,
  },
  pipeline: { title: "Applications pipeline", roles: ALL, minSize: 4 },
  programmes: { title: "Enrolments by programme", roles: ALL, minSize: 4 },
  activity: { title: "Activity", roles: ALL, minSize: 6 },
  tasks: { title: "Tasks due today", roles: ALL, minSize: 4 },
};

export interface LayoutItem {
  id: WidgetId;
  size: WidgetSize;
}

const COUNSELLOR_LAYOUT: LayoutItem[] = [
  { id: "kpis", size: 12 },
  { id: "tasks", size: 6 },
  { id: "stages", size: 6 },
  { id: "activity", size: 8 },
  { id: "funnel", size: 4 },
  { id: "pipeline", size: 6 },
  { id: "programmes", size: 6 },
];

const MANAGER_LAYOUT: LayoutItem[] = [
  { id: "kpis", size: 12 },
  { id: "trend", size: 8 },
  { id: "funnel", size: 4 },
  { id: "leaderboard", size: 12 },
  { id: "sources", size: 6 },
  { id: "overdue", size: 6 },
  { id: "pipeline", size: 6 },
  { id: "programmes", size: 6 },
];

export function defaultLayout(role: Role): LayoutItem[] {
  return structuredClone(role === "REP" ? COUNSELLOR_LAYOUT : MANAGER_LAYOUT);
}

export function defaultFilters(role: Role): DashboardFilters {
  return {
    preset: role === "REP" ? "7d" : "30d",
    teamId: "all",
    ownerId: "all",
  };
}

export function allowedWidgets(role: Role): WidgetId[] {
  return WIDGET_IDS.filter((id) => WIDGETS[id].roles.includes(role));
}

function isSize(v: unknown): v is WidgetSize {
  return (WIDGET_SIZES as readonly unknown[]).includes(v);
}

/** Cleans a saved layout: drops unknown, duplicate and forbidden widgets and fixes bad sizes. */
export function normalizeLayout(saved: unknown, role: Role): LayoutItem[] {
  if (!Array.isArray(saved)) return defaultLayout(role);
  const allowed = new Set(allowedWidgets(role));
  const seen = new Set<WidgetId>();
  const out: LayoutItem[] = [];
  for (const item of saved) {
    const id = (item as { id?: unknown })?.id as WidgetId;
    if (!allowed.has(id) || seen.has(id)) continue;
    seen.add(id);
    const size = (item as { size?: unknown }).size;
    out.push({ id, size: clampSize(isSize(size) ? size : 6, id) });
  }
  return out;
}

export function clampSize(size: WidgetSize, id: WidgetId): WidgetSize {
  return Math.max(size, WIDGETS[id].minSize) as WidgetSize;
}

/** The allowed width nearest to a column count, respecting the widget's minimum. */
export function snapSize(columns: number, id: WidgetId): WidgetSize {
  let best: WidgetSize = WIDGET_SIZES[0];
  for (const s of WIDGET_SIZES)
    if (Math.abs(s - columns) < Math.abs(best - columns)) best = s;
  return clampSize(best, id);
}

export function moveWidget(
  layout: LayoutItem[],
  id: WidgetId,
  toIndex: number,
): LayoutItem[] {
  const from = layout.findIndex((w) => w.id === id);
  if (from < 0) return layout;
  const next = [...layout];
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(toIndex, next.length)), 0, item);
  return next;
}

export function resizeWidget(
  layout: LayoutItem[],
  id: WidgetId,
  size: WidgetSize,
): LayoutItem[] {
  return layout.map((w) =>
    w.id === id ? { ...w, size: clampSize(size, id) } : w,
  );
}

export function removeWidget(layout: LayoutItem[], id: WidgetId): LayoutItem[] {
  return layout.filter((w) => w.id !== id);
}

export function addWidget(layout: LayoutItem[], id: WidgetId): LayoutItem[] {
  if (layout.some((w) => w.id === id)) return layout;
  return [...layout, { id, size: clampSize(6, id) }];
}

/** Cleans saved filters; managers can't pick a team, counsellors can't pick anything but dates. */
export function normalizeFilters(saved: unknown, role: Role): DashboardFilters {
  const base = defaultFilters(role);
  if (!saved || typeof saved !== "object") return base;
  const s = saved as Partial<Record<keyof DashboardFilters, unknown>>;
  const preset = (RANGE_PRESETS as readonly unknown[]).includes(s.preset)
    ? (s.preset as RangePreset)
    : base.preset;
  if (role === "REP") return { ...base, preset };
  return {
    preset,
    teamId: role === "ADMIN" && typeof s.teamId === "string" ? s.teamId : "all",
    ownerId: typeof s.ownerId === "string" ? s.ownerId : "all",
  };
}

export const layoutKey = (userId: string) =>
  `leadify.dashboard.layout.${userId}`;
export const filtersKey = (userId: string) =>
  `leadify.dashboard.filters.${userId}`;
