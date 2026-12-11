"use client";

import { useState } from "react";
import { useSignedIn } from "@/components/session-provider";
import { PageHeader } from "@/components/page";
import { CustomiseButton, Dashboard } from "@/components/dashboard/dashboard";
import { Badge } from "@/components/ui/badge";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { useAsync } from "@/lib/hooks";
import { greeting } from "@/lib/utils";

export default function HomePage() {
  const { user, repo } = useSignedIn();
  const [editing, setEditing] = useState(false);
  const teamName = useAsync(async () => (await repo.listTeams()).find((t) => t.id === user.teamId)?.name, [repo, user.teamId]);

  const scopeText =
    user.role === "ADMIN" ? "All teams" : user.role === "MANAGER" ? `${teamName ?? "Your team"} and unassigned leads` : "Your leads";

  return (
    <>
      <PageHeader
        title={`${greeting()}, ${user.name.split(" ")[0]}`}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone="brand">{ROLE_LABELS[user.role]}</Badge>
            <span>Showing: {scopeText}</span>
          </span>
        }
        actions={<CustomiseButton editing={editing} onClick={() => setEditing(!editing)} />}
      />
      <Dashboard editing={editing} setEditing={setEditing} />
    </>
  );
}
