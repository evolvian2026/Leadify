"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";
import { Checkbox } from "./input";
import { Popover } from "./popover";

export interface Option {
  value: string;
  label: string;
}

/** A filter button that opens a searchable checklist. An empty selection means "any". */
export function MultiSelect({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Option[];
  value: string[] | undefined;
  onChange: (v: string[] | undefined) => void;
}) {
  const [query, setQuery] = useState("");
  const selected = new Set(value ?? []);
  const shown = options.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase()));
  const summary =
    selected.size === 0 ? null : selected.size === 1 ? options.find((o) => selected.has(o.value))?.label : `${selected.size} selected`;

  const toggle = (v: string) => {
    const s = new Set(selected);
    if (s.has(v)) s.delete(v);
    else s.add(v);
    onChange(s.size ? [...s] : undefined);
  };

  return (
    <Popover
      align="start"
      className="w-64 p-0"
      trigger={(open, toggleOpen) => (
        <button
          type="button"
          onClick={toggleOpen}
          aria-expanded={open}
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-sm whitespace-nowrap",
            selected.size
              ? "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200"
              : "border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800",
          )}
        >
          <span>
            {label}
            {summary && ":"}
          </span>
          {summary && <span className="max-w-32 truncate font-medium">{summary}</span>}
          <ChevronDown className="h-3.5 w-3.5 opacity-60" aria-hidden />
        </button>
      )}
    >
      {() => (
        <div>
          {options.length > 8 && (
            <div className="border-b border-zinc-100 p-2 dark:border-zinc-800">
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={`Search ${label.toLowerCase()}`}
                aria-label={`Search ${label.toLowerCase()}`}
                className="h-8 w-full rounded-md border border-zinc-200 bg-transparent px-2 text-sm focus:border-indigo-500 focus:outline-none dark:border-zinc-700"
              />
            </div>
          )}
          <div className="max-h-64 overflow-y-auto p-1" role="group" aria-label={label}>
            {shown.map((o) => (
              <label key={o.value} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
                <Checkbox checked={selected.has(o.value)} onChange={() => toggle(o.value)} />
                <span className="truncate">{o.label}</span>
              </label>
            ))}
            {shown.length === 0 && <p className="px-2 py-1.5 text-sm text-zinc-500">No matches</p>}
          </div>
          {selected.size > 0 && (
            <div className="border-t border-zinc-100 p-1 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => onChange(undefined)}
                className="w-full rounded-md px-2 py-1.5 text-left text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
              >
                Clear
              </button>
            </div>
          )}
        </div>
      )}
    </Popover>
  );
}
