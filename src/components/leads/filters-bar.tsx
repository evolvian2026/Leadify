"use client";

import { useEffect, useRef, useState } from "react";
import { Search } from "lucide-react";
import { MultiSelect, type Option } from "@/components/ui/multi-select";
import { cn } from "@/lib/utils";
import type { LeadFilters } from "@/lib/types";

const CREATED = [
  { value: "", label: "Any time" },
  { value: "1", label: "Last 24 hours" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
];
const QUALITY = [
  { value: "", label: "Any quality" },
  { value: "40", label: "Quality 40+" },
  { value: "60", label: "Quality 60+" },
  { value: "80", label: "Quality 80+" },
];

function SimpleSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        "h-8 rounded-md border px-2 text-sm",
        value
          ? "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200"
          : "border-zinc-200 bg-white text-zinc-700 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300",
      )}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

export interface FilterOptions {
  stages: Option[];
  owners: Option[] | null;
  sources: Option[];
  programs: Option[];
  intakes: Option[];
  qualifications: Option[];
}

export const UNASSIGNED = "__unassigned__";

export function FiltersBar({ filters, options, onChange }: { filters: LeadFilters; options: FilterOptions; onChange: (f: LeadFilters) => void }) {
  const [search, setSearch] = useState(filters.search ?? "");

  // Keep the box in sync when a view is applied.
  useEffect(() => setSearch(filters.search ?? ""), [filters.search]);

  // Debounce typing. A ref holds the latest filters so other filter changes made meanwhile aren't lost.
  const latest = useRef({ filters, onChange });
  useEffect(() => {
    latest.current = { filters, onChange };
  });
  useEffect(() => {
    const t = setTimeout(() => {
      const { filters: f, onChange: change } = latest.current;
      const next = search.trim() || undefined;
      if (next !== f.search) change({ ...f, search: next });
    }, 250);
    return () => clearTimeout(t);
  }, [search]);

  const set = <K extends keyof LeadFilters>(k: K, v: LeadFilters[K]) => onChange({ ...filters, [k]: v });
  const active =
    Object.entries(filters).filter(([k, v]) => k !== "search" && v !== undefined && (!Array.isArray(v) || v.length > 0)).length +
    (filters.search ? 1 : 0);

  const ownerValue = filters.ownerIds?.map((id) => id ?? UNASSIGNED);

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-64">
        <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Filter by name, email or phone"
          aria-label="Filter leads by name, email or phone"
          className="h-8 w-full rounded-md border border-zinc-200 bg-white pr-2 pl-8 text-sm placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>
      <MultiSelect label="Stage" options={options.stages} value={filters.stageIds} onChange={(v) => set("stageIds", v)} />
      {options.owners && (
        <MultiSelect
          label="Owner"
          options={options.owners}
          value={ownerValue}
          onChange={(v) => set("ownerIds", v?.map((id) => (id === UNASSIGNED ? null : id)))}
        />
      )}
      <MultiSelect label="Source" options={options.sources} value={filters.sources} onChange={(v) => set("sources", v)} />
      <MultiSelect label="Programme" options={options.programs} value={filters.programIds} onChange={(v) => set("programIds", v)} />
      <MultiSelect label="Intake" options={options.intakes} value={filters.intakes} onChange={(v) => set("intakes", v)} />
      <MultiSelect
        label="Qualification"
        options={options.qualifications}
        value={filters.qualifications}
        onChange={(v) => set("qualifications", v)}
      />
      <SimpleSelect
        label="Created"
        value={filters.createdWithinDays ? String(filters.createdWithinDays) : ""}
        options={CREATED}
        onChange={(v) => set("createdWithinDays", v ? Number(v) : undefined)}
      />
      <SimpleSelect
        label="Minimum quality score"
        value={filters.minQuality !== undefined ? String(filters.minQuality) : ""}
        options={QUALITY}
        onChange={(v) => set("minQuality", v ? Number(v) : undefined)}
      />
      {active > 0 && (
        <button
          type="button"
          onClick={() => {
            setSearch("");
            onChange({});
          }}
          className="h-8 px-2 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-300"
        >
          Clear all ({active})
        </button>
      )}
    </div>
  );
}
