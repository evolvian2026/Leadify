"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { User } from "@/lib/types";
import { UserDialog } from "./user-dialog";
import { useSignedIn } from "@/components/session-provider";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { errorMessage, useToast } from "@/components/ui/toast";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import type { Settings, Team } from "@/lib/types";
import { cn, formatNumber } from "@/lib/utils";

/** Users with their open-lead load, limit, and whether automatic assignment includes them. */
export function UsersSettings({ teams, settings, openCounts }: { teams: Team[]; settings: Settings; openCounts: Map<string, number> }) {
  const { users, repo } = useSignedIn();
  const toast = useToast();
  const [limits, setLimits] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<User | "new" | null>(null);
  const teamName = Object.fromEntries(teams.map((t) => [t.id, t.name]));
  const paused = new Set(settings.assignment.pausedUserIds);

  const saveLimit = async (userId: string, current: number) => {
    const raw = limits[userId];
    if (raw === undefined || Number(raw) === current) return;
    try {
      await repo.setUserCapacity(userId, Number(raw));
      toast("Lead limit updated");
      setLimits((l) => {
        const next = { ...l };
        delete next[userId];
        return next;
      });
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  const togglePaused = async (userId: string) => {
    const next = paused.has(userId) ? settings.assignment.pausedUserIds.filter((id) => id !== userId) : [...settings.assignment.pausedUserIds, userId];
    try {
      await repo.updateAssignmentSettings({ pausedUserIds: next });
      toast(paused.has(userId) ? "Back in automatic assignment" : "Paused from automatic assignment");
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const order = [...users].sort((a, b) => (a.teamId ?? "").localeCompare(b.teamId ?? "") || a.role.localeCompare(b.role) || a.name.localeCompare(b.name));

  return (
    <Card className="relative overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
        <div>
          <h2 className="text-sm font-semibold">Users</h2>
          <p className="text-xs text-zinc-500">
            {users.filter((u) => u.active).length} active of {users.length}
          </p>
        </div>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" aria-hidden /> Add user
        </Button>
      </div>
      {editing && <UserDialog user={editing === "new" ? null : editing} teams={teams} onClose={() => setEditing(null)} />}
      <table className="w-full text-sm">
        <caption className="sr-only">Users</caption>
        <thead className="text-left text-xs text-zinc-500">
          <tr className="border-b border-zinc-100 dark:border-zinc-800">
            <th scope="col" className="px-4 py-2 font-medium">User</th>
            <th scope="col" className="px-4 py-2 font-medium">Role</th>
            <th scope="col" className="px-4 py-2 font-medium">Team</th>
            <th scope="col" className="px-4 py-2 font-medium">Status</th>
            <th scope="col" className="px-4 py-2 font-medium">Open leads</th>
            <th scope="col" className="px-4 py-2 font-medium">Lead limit</th>
            <th scope="col" className="px-4 py-2 font-medium">Automatic assignment</th>
            <th scope="col" className="px-4 py-2 font-medium">
              <span className="sr-only">Edit</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {order.map((u) => {
            const open = openCounts.get(u.id) ?? 0;
            const rep = u.role === "REP";
            const pct = Math.min(100, (open / u.maxOpenLeads) * 100);
            const full = open >= u.maxOpenLeads;
            return (
              <tr key={u.id}>
                <td className="px-4 py-2">
                  <span className="flex items-center gap-3">
                    <Avatar name={u.name} />
                    <span>
                      <span className="block font-medium">{u.name}</span>
                      <span className="block text-xs text-zinc-500">{u.email}</span>
                    </span>
                  </span>
                </td>
                <td className="px-4 py-2 whitespace-nowrap">{ROLE_LABELS[u.role]}</td>
                <td className="px-4 py-2 whitespace-nowrap">{u.teamId ? teamName[u.teamId] : "All teams"}</td>
                <td className="px-4 py-2">{u.active ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>}</td>
                <td className="px-4 py-2 whitespace-nowrap">
                  {rep ? (
                    <div className="w-32">
                      <span className={cn("text-xs tabular-nums", full && "font-medium text-red-600 dark:text-red-400")}>
                        {formatNumber(open)} of {formatNumber(u.maxOpenLeads)}
                        {full && " · full"}
                      </span>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
                        <div className={cn("h-full rounded-full", full ? "bg-red-500" : pct > 80 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  ) : (
                    <span className="text-xs text-zinc-500 tabular-nums">{formatNumber(open)}</span>
                  )}
                </td>
                <td className="px-4 py-2">
                  {rep ? (
                    <input
                      type="number"
                      min={1}
                      max={5000}
                      aria-label={`Lead limit for ${u.name}`}
                      value={limits[u.id] ?? String(u.maxOpenLeads)}
                      onChange={(e) => setLimits((l) => ({ ...l, [u.id]: e.target.value }))}
                      onBlur={() => saveLimit(u.id, u.maxOpenLeads)}
                      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                      className="h-8 w-20 rounded-md border border-zinc-200 bg-white px-2 text-sm tabular-nums dark:border-zinc-700 dark:bg-zinc-900"
                    />
                  ) : (
                    <span className="text-xs text-zinc-400">—</span>
                  )}
                </td>
                <td className="px-4 py-2">
                  {rep ? (
                    u.active ? (
                      <label className="inline-flex items-center gap-2 text-xs">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-indigo-600"
                          checked={!paused.has(u.id)}
                          onChange={() => togglePaused(u.id)}
                          aria-label={`Include ${u.name} in automatic assignment`}
                        />
                        {paused.has(u.id) ? "Paused" : "Included"}
                      </label>
                    ) : (
                      <span className="text-xs text-zinc-500">Skipped (inactive)</span>
                    )
                  ) : (
                    <span className="text-xs text-zinc-400">—</span>
                  )}
                </td>
                <td className="px-2 py-2">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditing(u)} aria-label={`Edit ${u.name}`} title="Edit">
                    <Pencil className="h-4 w-4" />
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </Card>
  );
}
