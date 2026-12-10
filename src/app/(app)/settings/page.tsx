"use client";

import { useSignedIn } from "@/components/session-provider";
import { ComingSoon, NoAccess, PageHeader } from "@/components/page";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { canManageSettings, ROLE_LABELS } from "@/lib/auth/permissions";
import { useAsync } from "@/lib/hooks";

export default function SettingsPage() {
  const { user, users, repo } = useSignedIn();
  const teams = useAsync(() => repo.listTeams(), [repo]);

  if (!canManageSettings(user)) {
    return (
      <>
        <PageHeader title="Settings" />
        <NoAccess>Only admins can change settings.</NoAccess>
      </>
    );
  }
  const teamName = Object.fromEntries((teams ?? []).map((t) => [t.id, t.name]));

  return (
    <>
      <PageHeader title="Settings" description="Users and teams" />
      <Card className="mb-4 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-zinc-500">
            <tr className="border-b border-zinc-100 dark:border-zinc-800">
              <th className="px-4 py-2 font-medium">User</th>
              <th className="px-4 py-2 font-medium">Role</th>
              <th className="px-4 py-2 font-medium">Team</th>
              <th className="px-4 py-2 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {users.map((u) => (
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
                <td className="px-4 py-2">{ROLE_LABELS[u.role]}</td>
                <td className="px-4 py-2">{u.teamId ? teamName[u.teamId] : "All teams"}</td>
                <td className="px-4 py-2">{u.active ? <Badge tone="success">Active</Badge> : <Badge>Inactive</Badge>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <ComingSoon milestone="M9">
        Editing users and teams, lead and application stages, programmes, lead sources, custom fields, and assignment and scoring rules.
      </ComingSoon>
    </>
  );
}
