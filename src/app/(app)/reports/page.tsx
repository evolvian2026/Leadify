"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Download } from "lucide-react";
import { FilterRow } from "@/components/dashboard/filter-row";
import { PageHeader } from "@/components/page";
import { useSignedIn } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { downloadCsv, toCsv } from "@/lib/csv";
import type { DashboardInput } from "@/lib/dashboard";
import { useAsync } from "@/lib/hooks";
import {
  buildReport,
  formatCell,
  REPORT_IDS,
  REPORT_PRESET_LABELS,
  REPORT_PRESETS,
  REPORT_TITLES,
  reportCsvRows,
  sortRows,
  type ReportFilters,
  type ReportId,
} from "@/lib/reports";
import { cn } from "@/lib/utils";

const DEFAULT: ReportFilters = { preset: "30d", teamId: "all", ownerId: "all" };

function ReportsView() {
  const { user, repo, version } = useSignedIn();
  const requested = useSearchParams().get("report") as ReportId | null;
  const [report, setReport] = useState<ReportId>("sources");
  useEffect(() => {
    if (requested && REPORT_IDS.includes(requested)) setReport(requested);
  }, [requested]);
  const [filters, setFilters] = useState<ReportFilters>(DEFAULT);
  const [sort, setSort] = useState<{ key: string; dir: "asc" | "desc" } | null>(null);

  const raw = useAsync(async () => {
    const [leads, activities, tasks, opportunities, stages, opportunityStages, programs, users, teams] = await Promise.all([
      repo.listLeads({ pageSize: Number.MAX_SAFE_INTEGER }),
      repo.listRecentActivities({}),
      repo.listTasks({}),
      repo.listOpportunities(),
      repo.listStages(),
      repo.listOpportunityStages(),
      repo.listPrograms(),
      repo.listUsers(),
      repo.listTeams(),
    ]);
    const input: DashboardInput = { leads: leads.rows, activities, tasks, opportunities, stages, opportunityStages, programs, users };
    return { input, teams };
  }, [repo, version]);

  const table = useMemo(
    () => (raw ? buildReport(report, raw.input, filters, new Date(), user) : null),
    [raw, report, filters, user],
  );
  const rows = table ? (sort ? sortRows(table.rows, sort.key, sort.dir) : table.rows) : [];

  const changeReport = (id: ReportId) => {
    setReport(id);
    setSort(null);
  };
  const toggleSort = (key: string) =>
    setSort((s) => (s?.key === key ? (s.dir === "desc" ? { key, dir: "asc" } : null) : { key, dir: "desc" }));

  const exportCsv = () => {
    if (!table) return;
    const day = new Date().toISOString().slice(0, 10);
    downloadCsv(`leadify-${report}-${filters.preset}-${day}.csv`, toCsv(reportCsvRows({ ...table, rows })));
  };

  const helps = table?.columns.filter((c) => c.help) ?? [];
  const tableLabel = `${REPORT_TITLES[report]}, ${REPORT_PRESET_LABELS[filters.preset].toLowerCase()}`;

  return (
    <>
      <PageHeader
        title="Reports"
        description="Admissions performance, ready to export."
        actions={
          <Button variant="secondary" onClick={exportCsv} disabled={!table || !table.rows.length}>
            <Download className="h-4 w-4" aria-hidden /> Export CSV
          </Button>
        }
      />
      <FilterRow
        label="Report filters"
        presets={REPORT_PRESETS.map((id) => ({ id, label: REPORT_PRESET_LABELS[id] }))}
        filters={filters}
        onChange={setFilters}
        users={raw?.input.users ?? []}
        teams={raw?.teams ?? []}
        role={user.role}
        teamId={user.teamId}
      />
      <Tabs label="Reports" tabs={REPORT_IDS.map((id) => ({ id, label: REPORT_TITLES[id] }))} value={report} onChange={changeReport}>
        <Card className="mt-4 overflow-hidden p-0">
          {!table ? (
            <p className="p-6 text-sm text-zinc-500" role="status">Loading…</p>
          ) : !table.rows.length ? (
            <p className="p-6 text-sm text-zinc-500">Nothing to report for this period and these filters.</p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full text-sm">
                <caption className="sr-only">{tableLabel}</caption>
                <thead className="border-b border-zinc-200 bg-zinc-50 text-left text-xs font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
                  <tr>
                    {table.columns.map((c) => {
                      const active = sort?.key === c.key;
                      const numeric = c.format !== "text";
                      return (
                        <th
                          key={c.key}
                          scope="col"
                          aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                          className={cn("whitespace-nowrap px-3 py-2", numeric && "text-right")}
                        >
                          <button
                            type="button"
                            onClick={() => toggleSort(c.key)}
                            className={cn("inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100", active && "text-zinc-900 dark:text-zinc-100")}
                          >
                            {c.label}
                            {active && (sort.dir === "asc" ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />)}
                          </button>
                        </th>
                      );
                    })}
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {rows.map((r, i) => (
                    <tr key={`${r.name}-${i}`} className="hover:bg-zinc-50 dark:hover:bg-zinc-900/40">
                      {table.columns.map((c, j) =>
                        j === 0 ? (
                          <th key={c.key} scope="row" className="whitespace-nowrap px-3 py-2 text-left font-medium text-zinc-900 dark:text-zinc-100">
                            {formatCell(r[c.key], c.format)}
                          </th>
                        ) : (
                          <td key={c.key} className={cn("whitespace-nowrap px-3 py-2 tabular-nums text-zinc-700 dark:text-zinc-300", c.format !== "text" && "text-right")}>
                            {formatCell(r[c.key], c.format)}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
                {table.totals && (
                  <tfoot className="border-t-2 border-zinc-200 bg-zinc-50 font-semibold dark:border-zinc-700 dark:bg-zinc-900/60">
                    <tr>
                      {table.columns.map((c, j) =>
                        j === 0 ? (
                          <th key={c.key} scope="row" className="whitespace-nowrap px-3 py-2 text-left text-zinc-900 dark:text-zinc-100">
                            {formatCell(table.totals![c.key], c.format)}
                          </th>
                        ) : (
                          <td key={c.key} className={cn("whitespace-nowrap px-3 py-2 tabular-nums text-zinc-900 dark:text-zinc-100", c.format !== "text" && "text-right")}>
                            {c.format === "text" && !table.totals![c.key] ? "" : formatCell(table.totals![c.key], c.format)}
                          </td>
                        ),
                      )}
                    </tr>
                  </tfoot>
                )}
              </table>
            </div>
          )}
        </Card>
        {helps.length > 0 && (
          <dl className="mt-3 grid gap-x-6 gap-y-1 text-xs text-zinc-500 sm:grid-cols-2 dark:text-zinc-400">
            {helps.map((c) => (
              <div key={c.key} className="flex gap-1">
                <dt className="font-medium text-zinc-600 dark:text-zinc-300">{c.label}:</dt>
                <dd>{c.help}</dd>
              </div>
            ))}
          </dl>
        )}
      </Tabs>
    </>
  );
}

export default function ReportsPage() {
  return (
    <Suspense>
      <ReportsView />
    </Suspense>
  );
}
