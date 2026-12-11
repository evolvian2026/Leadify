"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/page";
import { useSignedIn } from "@/components/session-provider";
import { AssignmentSettings } from "@/components/settings/assignment-settings";
import { ScoringSettings } from "@/components/settings/scoring-settings";
import { UsersSettings } from "@/components/settings/users-settings";
import { Card } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { openLeadCounts } from "@/lib/assignment";
import { can } from "@/lib/auth/permissions";
import { useAsync } from "@/lib/hooks";

type Tab = "users" | "assignment" | "scoring";
const TABS: Tab[] = ["users", "assignment", "scoring"];

function SettingsView() {
  const { user, repo, version } = useSignedIn();
  const requested = useSearchParams().get("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>("users");
  useEffect(() => {
    if (requested && TABS.includes(requested)) setTab(requested);
  }, [requested]);

  const data = useAsync(async () => {
    const [teams, settings, stages, leads] = await Promise.all([
      repo.listTeams(),
      repo.getSettings(),
      repo.listStages(),
      repo.listLeads({ pageSize: Number.MAX_SAFE_INTEGER }),
    ]);
    const open = new Set(stages.filter((s) => s.type === "OPEN").map((s) => s.id));
    return {
      teams,
      settings,
      leads: leads.rows,
      openCounts: openLeadCounts(leads.rows, open),
      unassigned: leads.rows.filter((l) => !l.ownerId && open.has(l.stageId)).map((l) => l.id),
      // Remount editors when saved settings change, so drafts start from the latest values.
      key: JSON.stringify(settings),
    };
  }, [repo, version]);

  if (!can(user, "settings.manage")) {
    return (
      <>
        <PageHeader title="Settings" />
        <NoAccess>Only admins can change settings.</NoAccess>
      </>
    );
  }

  return (
    <>
      <PageHeader title="Settings" description="Users, lead assignment and scoring" />
      {!data ? (
        <Card className="h-96 animate-pulse" />
      ) : (
        <Tabs
          label="Settings sections"
          value={tab}
          onChange={(t) => {
            setTab(t);
            window.history.replaceState(null, "", `?tab=${t}`);
          }}
          tabs={[
            { id: "users", label: "Users and limits" },
            { id: "assignment", label: "Lead assignment" },
            { id: "scoring", label: "Lead scoring" },
          ]}
        >
          {tab === "users" && <UsersSettings teams={data.teams} settings={data.settings} openCounts={data.openCounts} />}
          {tab === "assignment" && (
            <AssignmentSettings
              key={data.key}
              teams={data.teams}
              assignment={data.settings.assignment}
              openCounts={data.openCounts}
              unassigned={data.unassigned}
            />
          )}
          {tab === "scoring" && <ScoringSettings key={JSON.stringify(data.settings.scoring)} scoring={data.settings.scoring} leads={data.leads} />}
        </Tabs>
      )}
      <p className="mt-6 text-xs text-zinc-500">Editing users, teams, stages, programmes and custom fields arrives in M9.</p>
    </>
  );
}

export default function SettingsPage() {
  return (
    <Suspense>
      <SettingsView />
    </Suspense>
  );
}
