"use client";

import { useState } from "react";
import type { Activity, ActivityType, User } from "@/lib/types";
import { cn, dayLabel, formatTime } from "@/lib/utils";
import { ACTIVITY_META } from "./activity-meta";

const FILTERS: { id: string; label: string; types: ActivityType[] | null }[] = [
  { id: "all", label: "All", types: null },
  { id: "calls", label: "Calls", types: ["CALL"] },
  { id: "emails", label: "Emails", types: ["EMAIL"] },
  { id: "meetings", label: "Meetings", types: ["MEETING"] },
  { id: "notes", label: "Notes", types: ["NOTE"] },
  { id: "system", label: "Changes", types: ["STAGE_CHANGE", "SYSTEM"] },
];

const PAGE = 30;

/** Activities grouped by day, newest first, with a type filter. */
export function Timeline({ activities, users }: { activities: Activity[]; users: Map<string, User> }) {
  const [filter, setFilter] = useState("all");
  const [shown, setShown] = useState(PAGE);
  const types = FILTERS.find((f) => f.id === filter)?.types;
  const list = types ? activities.filter((a) => types.includes(a.type)) : activities;
  const visible = list.slice(0, shown);

  const groups: { day: string; items: Activity[] }[] = [];
  for (const a of visible) {
    const day = dayLabel(a.createdAt);
    if (groups.at(-1)?.day === day) groups.at(-1)!.items.push(a);
    else groups.push({ day, items: [a] });
  }

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-1" role="group" aria-label="Filter activities">
        {FILTERS.map((f) => {
          const n = f.types ? activities.filter((a) => f.types!.includes(a.type)).length : activities.length;
          return (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => {
                setFilter(f.id);
                setShown(PAGE);
              }}
              className={cn(
                "rounded-full border px-2.5 py-0.5 text-xs font-medium",
                filter === f.id
                  ? "border-indigo-200 bg-indigo-50 text-indigo-700 dark:border-indigo-500/30 dark:bg-indigo-500/10 dark:text-indigo-200"
                  : "border-zinc-200 text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-400 dark:hover:bg-zinc-800",
              )}
            >
              {f.label} <span className="tabular-nums opacity-70">{n}</span>
            </button>
          );
        })}
      </div>

      {groups.length === 0 && <p className="py-8 text-center text-sm text-zinc-500">Nothing here yet.</p>}

      <ol className="space-y-6">
        {groups.map((g) => (
          <li key={g.day}>
            <h3 className="mb-2 text-xs font-semibold tracking-wide text-zinc-500 uppercase">{g.day}</h3>
            <ol className="relative space-y-4 border-l border-zinc-200 pl-6 dark:border-zinc-800">
              {g.items.map((a) => {
                const meta = ACTIVITY_META[a.type];
                const Icon = meta.icon;
                const by = users.get(a.createdById)?.name ?? "Someone";
                const system = a.type === "STAGE_CHANGE" || a.type === "SYSTEM";
                return (
                  <li key={a.id} className="relative">
                    <span className={cn("absolute top-0 -left-[37px] flex h-6 w-6 items-center justify-center rounded-full ring-4 ring-white dark:ring-zinc-900", meta.tone)}>
                      <Icon className="h-3.5 w-3.5" aria-hidden />
                    </span>
                    <div className="flex flex-wrap items-baseline gap-x-2 text-sm">
                      <span className="font-medium">{system ? a.notes : meta.label}</span>
                      {a.outcome && <span className="text-zinc-600 dark:text-zinc-400">· {a.outcome}</span>}
                      <span className="text-xs text-zinc-500">
                        {formatTime(a.createdAt)} · {by}
                      </span>
                    </div>
                    {!system && a.notes && <p className="mt-1 text-sm whitespace-pre-line text-zinc-700 dark:text-zinc-300">{a.notes}</p>}
                  </li>
                );
              })}
            </ol>
          </li>
        ))}
      </ol>

      {list.length > shown && (
        <button
          type="button"
          onClick={() => setShown((n) => n + PAGE)}
          className="mt-4 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-300"
        >
          Show older activity ({list.length - shown} more)
        </button>
      )}
    </div>
  );
}
