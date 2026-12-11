"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { NoAccess, PageHeader } from "@/components/page";
import { useSignedIn } from "@/components/session-provider";
import { AssignmentSettings } from "@/components/settings/assignment-settings";
import { ScoringSettings } from "@/components/settings/scoring-settings";
import { CustomFieldsSettings } from "@/components/settings/custom-fields-settings";
import { ProgramsSettings } from "@/components/settings/programs-settings";
import { SourcesSettings } from "@/components/settings/sources-settings";
import { StagesSettings } from "@/components/settings/stages-settings";
import { TeamsSettings } from "@/components/settings/teams-settings";
import { UsersSettings } from "@/components/settings/users-settings";
import { Card } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { openLeadCounts } from "@/lib/assignment";
import { can } from "@/lib/auth/permissions";
import { useAsync } from "@/lib/hooks";

const TAB_LABELS = {
  users: "Users and teams",
  stages: "Lead stages",
  applications: "Application stages",
  programmes: "Programmes",
  sources: "Lead sources",
  fields: "Custom fields",
  assignment: "Lead assignment",
  scoring: "Lead scoring",
} as const;
type Tab = keyof typeof TAB_LABELS;
const TABS = Object.keys(TAB_LABELS) as Tab[];

function countBy<T>(rows: T[], key: (r: T) => string | null | undefined): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = key(r);
    if (k != null) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return m;
}

function SettingsView() {
  const { user, repo, version } = useSignedIn();
  const requested = useSearchParams().get("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>("users");
  useEffect(() => {
    if (requested && TABS.includes(requested)) setTab(requested);
  }, [requested]);

  const data = useAsync(async () => {
    const [teams, settings, stages, leads, oppStages, programs, opps] = await Promise.all([
      repo.listTeams(),
      repo.getSettings(),
      repo.listStages(),
      repo.listLeads({ pageSize: Number.MAX_SAFE_INTEGER }),
      repo.listOpportunityStages(),
      repo.listPrograms(),
      repo.listOpportunities(),
    ]);
    const leadsByProgram = countBy(leads.rows, (l) => l.programId);
    const appsByProgram = countBy(opps, (o) => o.programId);
    const open = new Set(stages.filter((s) => s.type === "OPEN").map((s) => s.id));
    return {
      teams,
      settings,
      stages,
      oppStages,
      programs,
      leads: leads.rows,
      stageCounts: countBy(leads.rows, (l) => l.stageId),
      oppStageCounts: countBy(opps, (o) => o.stageId),
      sourceCounts: countBy(leads.rows, (l) => l.source),
      fieldCounts: new Map(
        settings.customFields.map((f) => [f.id, leads.rows.filter((l) => l.customFields[f.id] !== undefined && l.customFields[f.id] !== null && l.customFields[f.id] !== false && l.customFields[f.id] !== "").length]),
      ),
      programUsage: new Map(programs.map((p) => [p.id, { leads: leadsByProgram.get(p.id) ?? 0, apps: appsByProgram.get(p.id) ?? 0 }])),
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
      <PageHeader title="Settings" description="Users, teams, stages, programmes, sources, custom fields, assignment and scoring" />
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
          tabs={TABS.map((id) => ({ id, label: TAB_LABELS[id] }))}
        >
          {tab === "users" && (
            <div className="space-y-4">
              <TeamsSettings teams={data.teams} openCounts={data.openCounts} />
              <UsersSettings teams={data.teams} settings={data.settings} openCounts={data.openCounts} />
            </div>
          )}
          {tab === "stages" && <StagesSettings key={JSON.stringify(data.stages)} kind="lead" stages={data.stages} counts={data.stageCounts} />}
          {tab === "applications" && (
            <StagesSettings key={JSON.stringify(data.oppStages)} kind="application" stages={data.oppStages} counts={data.oppStageCounts} />
          )}
          {tab === "programmes" && <ProgramsSettings key={JSON.stringify(data.programs)} programs={data.programs} usage={data.programUsage} />}
          {tab === "sources" && <SourcesSettings key={JSON.stringify(data.settings.sources)} sources={data.settings.sources} counts={data.sourceCounts} />}
          {tab === "fields" && (
            <CustomFieldsSettings key={JSON.stringify(data.settings.customFields)} fields={data.settings.customFields} counts={data.fieldCounts} />
          )}
          {tab === "assignment" && (
            <AssignmentSettings
              key={data.key}
              teams={data.teams}
              assignment={data.settings.assignment}
              openCounts={data.openCounts}
              unassigned={data.unassigned}
              sources={data.settings.sources}
            />
          )}
          {tab === "scoring" && <ScoringSettings
              key={JSON.stringify([data.settings.scoring, data.settings.sources])}
              scoring={data.settings.scoring}
              leads={data.leads}
              sources={data.settings.sources}
            />}
        </Tabs>
      )}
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
