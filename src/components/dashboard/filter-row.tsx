"use client";

import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/input";
import type { Team, User } from "@/lib/types";
import { cn } from "@/lib/utils";

/** One row of filters above everything it scopes: date range, then team (admins) and counsellor (managers and admins). */
export function FilterRow<F extends { preset: string; teamId: string; ownerId: string }>({
  presets,
  filters,
  onChange,
  users,
  teams,
  role,
  teamId,
  label = "Dashboard filters",
}: {
  label?: string;
  presets: { id: F["preset"]; label: string }[];
  filters: F;
  onChange: (f: F) => void;
  users: User[];
  teams: Team[];
  role: User["role"];
  teamId: string | null;
}) {
  const visibleTeam =
    role === "MANAGER"
      ? teamId
      : filters.teamId === "all"
        ? null
        : filters.teamId;
  const counsellors = users
    .filter(
      (u) => u.role === "REP" && (!visibleTeam || u.teamId === visibleTeam),
    )
    .sort(
      (a, b) =>
        Number(b.active) - Number(a.active) || a.name.localeCompare(b.name),
    );

  return (
    <div
      role="group"
      aria-label={label}
      className="mb-4 flex flex-wrap items-center gap-3"
    >
      <div
        role="radiogroup"
        aria-label="Date range"
        className="inline-flex rounded-lg border border-zinc-200 bg-white p-0.5 dark:border-zinc-800 dark:bg-zinc-900"
      >
        {presets.map(({ id: p, label }) => {
          const active = filters.preset === p;
          return (
            <button
              key={p}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange({ ...filters, preset: p })}
              className={cn(
                "rounded-md px-3 py-1.5 text-sm font-medium",
                active
                  ? "bg-indigo-600 text-white"
                  : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800",
              )}
            >
              {label}
            </button>
          );
        })}
      </div>

      {role === "ADMIN" && (
        <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          Team
          <Select
            aria-label="Team"
            className="w-auto"
            value={filters.teamId}
            onChange={(e) => {
              const next = e.target.value;
              const owner = users.find((u) => u.id === filters.ownerId);
              // Keep the counsellor only if they belong to the new team.
              const keep =
                filters.ownerId === "all" ||
                (owner && (next === "all" || owner.teamId === next));
              onChange({
                ...filters,
                teamId: next,
                ownerId: keep ? filters.ownerId : "all",
              });
            }}
          >
            <option value="all">All teams</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </label>
      )}

      {role !== "REP" && (
        <label className="flex items-center gap-2 text-sm text-zinc-600 dark:text-zinc-400">
          Counsellor
          <Select
            aria-label="Counsellor"
            className="w-auto"
            value={filters.ownerId}
            onChange={(e) => onChange({ ...filters, ownerId: e.target.value })}
          >
            <option value="all">
              {visibleTeam ? "Everyone in the team" : "Everyone"}
            </option>
            <option value="unassigned">Unassigned leads</option>
            {counsellors.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
                {u.active ? "" : " (inactive)"}
              </option>
            ))}
          </Select>
        </label>
      )}

      {(filters.ownerId !== "all" || filters.teamId !== "all") && (
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            onChange({ ...filters, teamId: "all", ownerId: "all" })
          }
        >
          Clear
        </Button>
      )}
    </div>
  );
}
