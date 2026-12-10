"use client";

import Link from "next/link";
import { useSignedIn } from "@/components/session-provider";
import { PageHeader } from "@/components/page";
import { leadHref } from "@/components/shell/global-search";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { useAsync } from "@/lib/hooks";
import { formatDate, formatNumber, greeting, startOfDay } from "@/lib/utils";

const DAY_MS = 86_400_000;

export default function HomePage() {
  const { user, repo, version } = useSignedIn();

  const data = useAsync(async () => {
    const [leads, stages, tasks, opps, oppStages, teams] = await Promise.all([
      repo.listLeads({ pageSize: Number.MAX_SAFE_INTEGER, sortBy: "createdAt", sortDir: "desc" }),
      repo.listStages(),
      repo.listTasks({ status: "OPEN" }),
      repo.listOpportunities(),
      repo.listOpportunityStages(),
      repo.listTeams(),
    ]);
    const now = new Date();
    const today = startOfDay(now);
    const tomorrow = new Date(today.getTime() + DAY_MS);
    const openStage = new Set(stages.filter((s) => s.type === "OPEN").map((s) => s.id));
    const openOpp = new Set(oppStages.filter((s) => s.type === "OPEN").map((s) => s.id));
    const wonOpp = new Set(oppStages.filter((s) => s.type === "WON").map((s) => s.id));
    const stageName = Object.fromEntries(stages.map((s) => [s.id, s.name]));
    const weekAgo = now.getTime() - 7 * DAY_MS;
    return {
      kpis: [
        { label: "Open leads", value: leads.rows.filter((l) => openStage.has(l.stageId)).length },
        { label: "New enquiries (7 days)", value: leads.rows.filter((l) => new Date(l.createdAt).getTime() >= weekAgo).length },
        { label: "Tasks due today", value: tasks.filter((t) => new Date(t.dueAt) >= now && new Date(t.dueAt) < tomorrow).length },
        { label: "Overdue tasks", value: tasks.filter((t) => new Date(t.dueAt) < now).length, alert: true },
        { label: "Open applications", value: opps.filter((o) => openOpp.has(o.stageId)).length },
        { label: "Enrolled", value: opps.filter((o) => wonOpp.has(o.stageId)).length },
      ],
      recent: leads.rows.slice(0, 6).map((l) => ({ ...l, stageName: stageName[l.stageId] })),
      teamName: teams.find((t) => t.id === user.teamId)?.name,
    };
  }, [repo, user, version]);

  const scopeText =
    user.role === "ADMIN" ? "All teams" : user.role === "MANAGER" ? `${data?.teamName ?? "Your team"} and unassigned leads` : "Your leads";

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
      />

      <section aria-label="Key numbers" className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-6">
        {(data?.kpis ?? Array.from({ length: 6 }, () => null)).map((k, i) => (
          <Card key={k?.label ?? i} className="p-4">
            {k ? (
              <>
                <p className="text-sm text-zinc-500">{k.label}</p>
                <p
                  className={`mt-1 text-2xl font-semibold tabular-nums ${k.alert && k.value > 0 ? "text-red-600 dark:text-red-400" : ""}`}
                >
                  {formatNumber(k.value)}
                </p>
              </>
            ) : (
              <div className="h-14 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
            )}
          </Card>
        ))}
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="flex items-center justify-between border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
            <h2 className="text-sm font-semibold">Latest enquiries</h2>
            <Link href="/leads" className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-300">
              View all
            </Link>
          </div>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {data?.recent.map((l) => (
              <li key={l.id}>
                <Link href={leadHref(l.id)} className="flex items-center justify-between gap-4 px-4 py-3 hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">
                      {l.firstName} {l.lastName}
                    </span>
                    <span className="block text-xs text-zinc-500">
                      {l.source} · {formatDate(l.createdAt)}
                    </span>
                  </span>
                  <Badge>{l.stageName}</Badge>
                </Link>
              </li>
            ))}
            {data && data.recent.length === 0 && <li className="px-4 py-6 text-sm text-zinc-500">No leads yet.</li>}
          </ul>
        </Card>
        <Card className="p-4 text-sm">
          <h2 className="font-semibold">Dashboards are on the way</h2>
          <p className="mt-2 text-zinc-600 dark:text-zinc-400">
            In M8 this page becomes a customisable dashboard: charts for leads by source and stage, the enquiry-to-enrolment funnel,
            {user.role === "REP" ? " and your own activity." : " a counsellor leaderboard and speed-to-lead."}
          </p>
        </Card>
      </div>
    </>
  );
}
