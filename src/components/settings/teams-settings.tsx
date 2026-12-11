"use client";

import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { useSignedIn } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { errorMessage, useToast } from "@/components/ui/toast";
import type { Team } from "@/lib/types";
import { formatNumber } from "@/lib/utils";

/** Teams with their manager and size; add or rename them and change the manager. */
export function TeamsSettings({ teams, openCounts }: { teams: Team[]; openCounts: Map<string, number> }) {
  const { users } = useSignedIn();
  const [editing, setEditing] = useState<Team | "new" | null>(null);
  const name = (id: string) => users.find((u) => u.id === id)?.name ?? "—";

  return (
    <Card className="relative overflow-x-auto">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
        <div>
          <h2 className="text-sm font-semibold">Teams</h2>
          <p className="text-xs text-zinc-500">Managers see their team&apos;s leads; routing rules send new leads to a team.</p>
        </div>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus className="h-4 w-4" aria-hidden /> Add team
        </Button>
      </div>
      <table className="w-full text-sm">
        <caption className="sr-only">Teams</caption>
        <thead className="text-left text-xs text-zinc-500">
          <tr className="border-b border-zinc-100 dark:border-zinc-800">
            <th scope="col" className="px-4 py-2 font-medium">Team</th>
            <th scope="col" className="px-4 py-2 font-medium">Manager</th>
            <th scope="col" className="px-4 py-2 text-right font-medium">Active counsellors</th>
            <th scope="col" className="px-4 py-2 text-right font-medium">Open leads</th>
            <th scope="col" className="px-4 py-2 font-medium">
              <span className="sr-only">Edit</span>
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {teams.map((t) => {
            const members = users.filter((u) => u.teamId === t.id);
            const reps = members.filter((u) => u.role === "REP" && u.active).length;
            const open = members.reduce((n, u) => n + (openCounts.get(u.id) ?? 0), 0);
            return (
              <tr key={t.id}>
                <td className="px-4 py-2 font-medium">{t.name}</td>
                <td className="px-4 py-2">{name(t.managerId)}</td>
                <td className="px-4 py-2 text-right tabular-nums">{reps}</td>
                <td className="px-4 py-2 text-right tabular-nums">{formatNumber(open)}</td>
                <td className="w-12 px-2 py-2">
                  <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => setEditing(t)} aria-label={`Edit ${t.name}`} title="Edit">
                    <Pencil className="h-4 w-4" />
                  </Button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {editing && <TeamDialog team={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </Card>
  );
}

function TeamDialog({ team, onClose }: { team: Team | null; onClose: () => void }) {
  const { repo, users, teams } = useSignedIn();
  const toast = useToast();
  const [name, setName] = useState(team?.name ?? "");
  // Managers who don't already run another team.
  const managers = users.filter((u) => u.role === "MANAGER" && u.active && !teams.some((t) => t.managerId === u.id && t.id !== team?.id));
  const [managerId, setManagerId] = useState(team?.managerId ?? managers[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await repo.saveTeam({ id: team?.id ?? null, name, managerId });
      toast(team ? "Team updated" : `${name.trim()} added`);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title={team ? `Edit ${team.name}` : "Add a team"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving…" : team ? "Save" : "Add team"}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Team name" required>
          {(p) => <Input {...p} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />}
        </Field>
        <Field
          label="Manager"
          hint={managers.length ? "The manager joins this team." : "Every manager already runs a team. Add a user with the Manager role first."}
        >
          {(p) => (
            <Select {...p} value={managerId} onChange={(e) => setManagerId(e.target.value)} disabled={!managers.length}>
              {managers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {error && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
      </div>
    </Dialog>
  );
}
