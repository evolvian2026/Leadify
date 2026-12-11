"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { leadHref } from "@/components/shell/global-search";
import { Badge } from "@/components/ui/badge";
import {
  FUNNEL_LABELS,
  PREVIOUS_LABELS,
  formatHours,
  percentChange,
  resolveRange,
  type DashboardData,
  type DashboardFilters,
  type Kpi,
} from "@/lib/dashboard";
import type { WidgetId } from "@/lib/dashboard-layout";
import { formatInrShort } from "@/lib/pipeline";
import type { Lead, Task } from "@/lib/types";
import { cn, formatTime } from "@/lib/utils";
import {
  BarList,
  DataTable,
  Empty,
  LineChart,
  Meter,
  StackedColumns,
  type TableSpec,
} from "./charts";

export interface WidgetContent {
  subtitle?: string;
  body: ReactNode;
  table?: ReactNode;
  action?: ReactNode;
}

export interface WidgetContext {
  data: DashboardData;
  filters: DashboardFilters;
  isRep: boolean;
  leadsById: Map<string, Lead>;
  onCompleteTask: (task: Task) => void;
  onPickCounsellor: (userId: string) => void;
}

const cap = (t: string) => t[0].toUpperCase() + t.slice(1);
const pct = (n: number, d: number) =>
  d ? `${Math.round((n / d) * 100)}%` : "–";
const table = (spec: TableSpec, caption: string) => (
  <DataTable spec={spec} caption={caption} />
);

// --- Stat tiles ------------------------------------------------------------------

interface TileDef {
  label: string;
  kpi: Kpi;
  format: (v: number | null) => string;
  /** Speed to lead improves as it falls. */
  lowerIsBetter?: boolean;
  href?: string;
}

function Delta({
  kpi,
  lowerIsBetter,
  period,
}: {
  kpi: Kpi;
  lowerIsBetter?: boolean;
  period: string;
}) {
  const change = percentChange(kpi.value, kpi.previous);
  if (change === null)
    return <p className="mt-1 text-xs text-zinc-500">No {period} to compare</p>;
  const good = change === 0 ? null : change > 0 !== !!lowerIsBetter;
  const Icon = change > 0 ? ArrowUpRight : change < 0 ? ArrowDownRight : Minus;
  return (
    <p className="mt-1 flex items-center gap-1 text-xs">
      <span
        className="inline-flex items-center gap-0.5 font-medium"
        style={{
          color:
            good === null
              ? "var(--viz-ink-2)"
              : good
                ? "var(--viz-up)"
                : "var(--viz-down)",
        }}
      >
        <Icon aria-hidden className="h-3.5 w-3.5" />
        {change > 0 ? "+" : ""}
        {change}%
      </span>
      <span className="text-zinc-500">vs {period}</span>
    </p>
  );
}

function tiles(d: DashboardData): TileDef[] {
  const n = (v: number | null) => (v ?? 0).toLocaleString("en-IN");
  return [
    {
      label: "New enquiries",
      kpi: d.kpis.enquiries,
      format: n,
      href: "/leads",
    },
    {
      label: "Applications started",
      kpi: d.kpis.applications,
      format: n,
      href: "/applications",
    },
    { label: "Enrolments", kpi: d.kpis.enrolments, format: n },
    {
      label: "Calls, emails, meetings and notes",
      kpi: d.kpis.activities,
      format: n,
    },
    {
      label: "Speed to lead (median)",
      kpi: d.kpis.speedToLead,
      format: formatHours,
      lowerIsBetter: true,
    },
  ];
}

// --- Task list ---------------------------------------------------------------------

function TaskList({ ctx }: { ctx: WidgetContext }) {
  const { dueToday, overdueNow } = ctx.data;
  return (
    <div>
      {dueToday.length === 0 ? (
        <Empty>Nothing due today.</Empty>
      ) : (
        <ul className="-mx-1 max-h-72 divide-y divide-zinc-100 overflow-auto dark:divide-zinc-800">
          {dueToday.map((t) => {
            const lead = ctx.leadsById.get(t.leadId);
            return (
              <li key={t.id} className="flex items-start gap-3 px-1 py-2">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={false}
                  aria-label={`Complete task: ${t.title}`}
                  title="Mark as done"
                  onClick={() => ctx.onCompleteTask(t)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded-full border border-zinc-300 hover:border-emerald-500 dark:border-zinc-600"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium">{t.title}</p>
                  <p className="truncate text-xs text-zinc-500">
                    {formatTime(t.dueAt)}
                    {lead && (
                      <>
                        {" · "}
                        <Link
                          href={leadHref(lead.id)}
                          className="hover:underline"
                        >
                          {lead.firstName} {lead.lastName}
                        </Link>
                      </>
                    )}
                  </p>
                </div>
                {t.priority === "HIGH" && <Badge tone="danger">High</Badge>}
              </li>
            );
          })}
        </ul>
      )}
      {overdueNow > 0 && (
        <Link
          href="/tasks"
          className="mt-2 inline-block text-xs font-medium text-red-600 hover:underline dark:text-red-400"
        >
          {overdueNow} overdue {overdueNow === 1 ? "task" : "tasks"} also need
          attention
        </Link>
      )}
    </div>
  );
}

// --- Leaderboard ---------------------------------------------------------------------

function Leaderboard({ ctx }: { ctx: WidgetContext }) {
  const rows = ctx.data.leaderboard;
  if (!rows.length) return <Empty>No counsellors in this view.</Empty>;
  const top = Math.max(1, ...rows.map((r) => r.enrolments));
  return (
    <div className="relative -mx-2 overflow-x-auto">
      <table className="w-full min-w-[36rem] text-sm">
        <caption className="sr-only">
          Counsellors ranked by enrolments, then applications
        </caption>
        <thead className="text-xs text-zinc-500">
          <tr>
            <th scope="col" className="w-8 px-2 py-1.5 text-right font-medium">
              #
            </th>
            <th scope="col" className="px-2 py-1.5 text-left font-medium">
              Counsellor
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              Enquiries
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              Activities
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              Applications
            </th>
            <th
              scope="col"
              className="px-2 py-1.5 text-left font-medium"
              colSpan={2}
            >
              Enrolments
            </th>
            <th scope="col" className="px-2 py-1.5 text-right font-medium">
              First response
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {rows.map((r, i) => (
            <tr key={r.userId}>
              <td className="px-2 py-1.5 text-right text-zinc-500 tabular-nums">
                {i + 1}
              </td>
              <td className="px-2 py-1.5">
                <button
                  type="button"
                  onClick={() => ctx.onPickCounsellor(r.userId)}
                  className="text-left font-medium hover:underline"
                  title={`Show only ${r.name}`}
                >
                  {r.name}
                </button>
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {r.enquiries.toLocaleString("en-IN")}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {r.activities.toLocaleString("en-IN")}
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {r.applications.toLocaleString("en-IN")}
              </td>
              <td className="w-8 py-1.5 pl-2 text-right font-semibold tabular-nums">
                {r.enrolments}
              </td>
              <td className="w-28 px-2 py-1.5">
                <Meter
                  value={r.enrolments}
                  max={top}
                  label={`${r.name}: ${r.enrolments} enrolments`}
                />
              </td>
              <td className="px-2 py-1.5 text-right tabular-nums">
                {formatHours(r.firstResponseHours)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// --- Content per widget ----------------------------------------------------------

export function widgetContent(id: WidgetId, ctx: WidgetContext): WidgetContent {
  const { data: d, filters } = ctx;
  const period = PREVIOUS_LABELS[filters.preset];
  const my = ctx.isRep ? "your " : "";
  const unit = resolveRange(filters.preset).bucket;

  switch (id) {
    case "kpis": {
      const list = tiles(d);
      return {
        body: (
          <ul className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 xl:grid-cols-5">
            {list.map((t) => (
              <li key={t.label} className="min-w-0">
                <p className="truncate text-xs text-zinc-500" title={t.label}>
                  {t.href ? (
                    <Link href={t.href} className="hover:underline">
                      {t.label}
                    </Link>
                  ) : (
                    t.label
                  )}
                </p>
                <p className="mt-0.5 text-2xl font-semibold">
                  {t.format(t.kpi.value)}
                </p>
                <Delta
                  kpi={t.kpi}
                  lowerIsBetter={t.lowerIsBetter}
                  period={period}
                />
              </li>
            ))}
          </ul>
        ),
        table: table(
          {
            columns: [
              { label: "Measure" },
              { label: "This period", numeric: true },
              { label: "Previous", numeric: true },
              { label: "Change", numeric: true },
            ],
            rows: list.map((t) => {
              const c = percentChange(t.kpi.value, t.kpi.previous);
              return [
                t.label,
                t.format(t.kpi.value),
                t.format(t.kpi.previous),
                c === null ? "–" : `${c > 0 ? "+" : ""}${c}%`,
              ];
            }),
          },
          "Key numbers for the period and the one before",
        ),
      };
    }

    case "trend": {
      const prevLabel = `${period[0].toUpperCase()}${period.slice(1)}`;
      return {
        subtitle: `New enquiries per ${unit}`,
        body: d.trend.some((p) => p.value + p.previous > 0) ? (
          <LineChart
            points={d.trend}
            currentLabel="This period"
            previousLabel={prevLabel}
            label={`New enquiries per ${unit}, this period and the ${period}`}
          />
        ) : (
          <Empty>No enquiries in this period or the one before.</Empty>
        ),
        table: table(
          {
            columns: [
              { label: unit === "week" ? "Week from" : "Day" },
              { label: "Enquiries", numeric: true },
              { label: prevLabel, numeric: true },
            ],
            rows: d.trend.map((p) => [p.label, p.value, p.previous]),
          },
          "Enquiries per period",
        ),
      };
    }

    case "funnel": {
      const first = d.funnel[0]?.value ?? 0;
      return {
        subtitle: cap(`${my}enquiries in the period, by how far they got`),
        body: first ? (
          <BarList
            label="Enquiry to enrolment funnel"
            rows={d.funnel.map((s) => ({
              id: s.label,
              label: s.label,
              value: s.value,
            }))}
            detail={(r, i) => [
              { value: r.value.toLocaleString("en-IN"), label: "leads" },
              { value: pct(r.value, first), label: "of enquiries" },
              ...(i > 0
                ? [
                    {
                      value: pct(r.value, d.funnel[i - 1].value),
                      label: `of ${FUNNEL_LABELS[i - 1].toLowerCase()}`,
                    },
                  ]
                : []),
            ]}
          />
        ) : (
          <Empty />
        ),
        table: table(
          {
            columns: [
              { label: "Step" },
              { label: "Leads", numeric: true },
              { label: "Of enquiries", numeric: true },
              { label: "Of previous step", numeric: true },
            ],
            rows: d.funnel.map((s, i) => [
              s.label,
              s.value,
              pct(s.value, first),
              i ? pct(s.value, d.funnel[i - 1].value) : "–",
            ]),
          },
          "Enquiry to enrolment funnel",
        ),
      };
    }

    case "stages":
    case "sources": {
      const rows = id === "stages" ? d.byStage : d.bySource;
      const total = rows.reduce((n, r) => n + r.value, 0);
      const what = id === "stages" ? "current stage" : "source";
      return {
        subtitle: cap(`${my}enquiries in the period, by ${what}`),
        body: total ? (
          <BarList
            label={`Leads by ${what}`}
            rows={rows}
            detail={(r) => [
              { value: r.value.toLocaleString("en-IN"), label: "leads" },
              {
                value: pct(r.value, total),
                label: "of the period's enquiries",
              },
            ]}
          />
        ) : (
          <Empty />
        ),
        table: table(
          {
            columns: [
              { label: id === "stages" ? "Stage" : "Source" },
              { label: "Leads", numeric: true },
              { label: "Share", numeric: true },
            ],
            rows: rows.map((r) => [r.label, r.value, pct(r.value, total)]),
          },
          `Leads by ${what}`,
        ),
      };
    }

    case "leaderboard":
      return {
        subtitle:
          "Ranked by enrolments, then applications. Pick a name to see only their numbers.",
        body: <Leaderboard ctx={ctx} />,
      };

    case "overdue":
      return {
        subtitle: "Open tasks due in the period that are now late",
        body: d.overdueByCounsellor.length ? (
          <BarList
            label="Overdue tasks by counsellor"
            rows={d.overdueByCounsellor}
            detail={(r) => [{ value: String(r.value), label: "overdue tasks" }]}
          />
        ) : (
          <Empty>No overdue tasks. Nice.</Empty>
        ),
        table: table(
          {
            columns: [
              { label: "Counsellor" },
              { label: "Overdue tasks", numeric: true },
            ],
            rows: d.overdueByCounsellor.map((r) => [r.label, r.value]),
          },
          "Overdue tasks by counsellor",
        ),
        action: (
          <Link
            href="/tasks"
            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300"
          >
            Tasks
          </Link>
        ),
      };

    case "pipeline": {
      const rows = d.pipeline.map((s) => ({
        id: s.id,
        label: s.label,
        value: s.value,
      }));
      const count = d.pipeline.reduce((n, s) => n + s.count, 0);
      return {
        subtitle: `Fee value of ${ctx.isRep ? "your " : ""}applications started in the period, by stage now`,
        body: count ? (
          <BarList
            label="Applications pipeline value by stage"
            rows={rows}
            format={formatInrShort}
            detail={(r, i) => [
              { value: formatInrShort(r.value), label: "fee value" },
              {
                value: String(d.pipeline[i].count),
                label:
                  d.pipeline[i].count === 1 ? "application" : "applications",
              },
            ]}
          />
        ) : (
          <Empty>No open applications started in this period.</Empty>
        ),
        table: table(
          {
            columns: [
              { label: "Stage" },
              { label: "Applications", numeric: true },
              { label: "Fee value", numeric: true },
            ],
            rows: d.pipeline.map((s) => [
              s.label,
              s.count,
              formatInrShort(s.value),
            ]),
          },
          "Applications pipeline by stage",
        ),
        action: (
          <Link
            href="/applications"
            className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300"
          >
            Pipeline
          </Link>
        ),
      };
    }

    case "programmes":
      return {
        subtitle: cap(`${my}enrolments in the period`),
        body: d.enrolmentsByProgram.length ? (
          <BarList
            label="Enrolments by programme"
            rows={d.enrolmentsByProgram}
            detail={(r) => [{ value: String(r.value), label: "enrolments" }]}
          />
        ) : (
          <Empty>No enrolments in this period.</Empty>
        ),
        table: table(
          {
            columns: [
              { label: "Programme" },
              { label: "Enrolments", numeric: true },
            ],
            rows: d.enrolmentsByProgram.map((r) => [r.label, r.value]),
          },
          "Enrolments by programme",
        ),
      };

    case "activity": {
      const series = [
        { key: "CALL" as const, label: "Calls", color: "var(--viz-1)" },
        { key: "EMAIL" as const, label: "Emails", color: "var(--viz-2)" },
        { key: "MEETING" as const, label: "Meetings", color: "var(--viz-3)" },
      ];
      return {
        subtitle: `Calls, emails and meetings logged per ${unit}`,
        body: d.activityByType.some((p) => p.CALL + p.EMAIL + p.MEETING > 0) ? (
          <StackedColumns
            points={d.activityByType}
            series={series}
            label={`Calls, emails and meetings per ${unit}`}
          />
        ) : (
          <Empty>No calls, emails or meetings logged in this period.</Empty>
        ),
        table: table(
          {
            columns: [
              { label: unit === "week" ? "Week from" : "Day" },
              ...series.map((s) => ({ label: s.label, numeric: true })),
              { label: "Total", numeric: true },
            ],
            rows: d.activityByType.map((p) => [
              p.label,
              p.CALL,
              p.EMAIL,
              p.MEETING,
              p.CALL + p.EMAIL + p.MEETING,
            ]),
          },
          "Activity per period",
        ),
      };
    }

    case "tasks":
      return {
        subtitle: "Today, whatever the date range",
        body: <TaskList ctx={ctx} />,
        action: (
          <Link
            href="/tasks"
            className={cn(
              "text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300",
            )}
          >
            All tasks
          </Link>
        ),
      };
  }
}
