"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Download, GraduationCap, KanbanSquare, List, Pencil, Plus, Search, X } from "lucide-react";
import { useApplicationForm, usePipelineMeta } from "@/components/applications/application-form";
import { PipelineBoard } from "@/components/applications/pipeline-board";
import { StageMenu } from "@/components/applications/stage-menu";
import { LoadingBlock, PageHeader } from "@/components/page";
import { useSignedIn } from "@/components/session-provider";
import { leadHref } from "@/components/shell/global-search";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { MultiSelect } from "@/components/ui/multi-select";
import { assignableUsers, can } from "@/lib/auth/permissions";
import { downloadCsv, toCsv } from "@/lib/csv";
import { formatInrShort, isPastClose, summarize, weightedValue } from "@/lib/pipeline";
import type { Lead, Opportunity } from "@/lib/types";
import { cn, formatDate, formatInr, formatNumber } from "@/lib/utils";

type Status = "OPEN" | "WON" | "LOST" | "ALL";
type SortKey = "student" | "program" | "stage" | "value" | "probability" | "weighted" | "expectedCloseDate" | "owner" | "updatedAt";
interface ViewState {
  view: "board" | "list";
  status: Status;
  programIds?: string[];
  ownerIds?: string[];
  overdue: boolean;
  search: string;
  sortBy: SortKey;
  sortDir: "asc" | "desc";
}
const DEFAULT: ViewState = { view: "board", status: "OPEN", overdue: false, search: "", sortBy: "expectedCloseDate", sortDir: "asc" };
const PAGE = 100;
const key = (userId: string) => `leadify.applications.view.${userId}`;

export default function ApplicationsPage() {
  const { repo, user, users, version } = useSignedIn();
  const meta = usePipelineMeta();
  const { openCreate, openEdit, move } = useApplicationForm();
  const [state, setState] = useState<ViewState | null>(null);
  const [opps, setOpps] = useState<Opportunity[] | null>(null);
  const [leads, setLeads] = useState<Map<string, Lead>>(new Map());
  const [shown, setShown] = useState(PAGE);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let saved: Partial<ViewState> | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(key(user.id)) ?? "null");
    } catch {
      /* ignore */
    }
    setState({ ...DEFAULT, ...saved });
  }, [user.id]);
  useEffect(() => {
    if (state) localStorage.setItem(key(user.id), JSON.stringify(state));
  }, [state, user.id]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([repo.listOpportunities(), repo.listLeads({ pageSize: Number.MAX_SAFE_INTEGER })]).then(([o, l]) => {
      if (cancelled) return;
      setOpps(o.map((x) => ({ ...x }))); // copies, so in-place updates re-render
      setLeads(new Map(l.rows.map((x) => [x.id, x])));
      setNow(new Date());
    });
    return () => {
      cancelled = true;
    };
  }, [repo, version]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const owners = useMemo(() => assignableUsers(user, users), [user, users]);

  if (!state || !opps || !meta) {
    return (
      <>
        <PageHeader title="Applications" description="Loading…" />
        <LoadingBlock />
      </>
    );
  }
  const { stages, programs } = meta;
  const programMap = new Map(programs.map((p) => [p.id, p]));
  const stageMap = new Map(stages.map((s) => [s.id, s]));
  const set = (patch: Partial<ViewState>) => {
    setState((s) => (s ? { ...s, ...patch } : s));
    setShown(PAGE);
  };
  const studentName = (o: Opportunity) => {
    const l = leads.get(o.leadId);
    return l ? `${l.firstName} ${l.lastName}` : "Student";
  };

  // Filters shared by the board, the list and the summary.
  const term = state.search.trim().toLowerCase();
  const base = opps.filter((o) => {
    if (state.programIds && !state.programIds.includes(o.programId)) return false;
    if (state.ownerIds && !state.ownerIds.includes(o.ownerId)) return false;
    if (term && !`${studentName(o)} ${programMap.get(o.programId)?.name ?? ""}`.toLowerCase().includes(term)) return false;
    return true;
  });
  const summary = summarize(base, stages, now);
  const filtered = base.filter((o) => {
    const s = stageMap.get(o.stageId);
    if (state.overdue && !isPastClose(o, s, now)) return false;
    if (state.view === "list" && state.status !== "ALL" && s?.type !== state.status) return false;
    return true;
  });

  const sortValue = (o: Opportunity): string | number => {
    switch (state.sortBy) {
      case "student":
        return studentName(o).toLowerCase();
      case "program":
        return programMap.get(o.programId)?.name ?? "";
      case "stage":
        return stageMap.get(o.stageId)?.order ?? 0;
      case "owner":
        return userMap.get(o.ownerId)?.name ?? "";
      case "weighted":
        return weightedValue(o);
      default:
        return o[state.sortBy];
    }
  };
  const sorted = [...filtered].sort((a, b) => {
    const x = sortValue(a);
    const y = sortValue(b);
    const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y));
    return state.sortDir === "asc" ? c : -c;
  });

  const exportCsv = () => {
    const rows = sorted.map((o) => {
      const l = leads.get(o.leadId);
      return [
        studentName(o),
        l?.email ?? "",
        l?.phone ?? "",
        programMap.get(o.programId)?.name ?? "",
        stageMap.get(o.stageId)?.name ?? "",
        o.value,
        o.probability,
        weightedValue(o),
        o.expectedCloseDate.slice(0, 10),
        userMap.get(o.ownerId)?.name ?? "",
        o.lostReason ?? "",
        o.createdAt.slice(0, 10),
        o.updatedAt.slice(0, 10),
      ];
    });
    const header = ["Student", "Email", "Phone", "Programme", "Stage", "Fee (INR)", "Probability (%)", "Weighted (INR)", "Expected decision", "Owner", "Reason lost", "Started", "Updated"];
    downloadCsv(`leadify-applications-${new Date().toISOString().slice(0, 10)}.csv`, toCsv([header, ...rows]));
  };

  const sortHeader = (k: SortKey, label: string, right?: boolean) => {
    const active = state.sortBy === k;
    return (
      <th scope="col" aria-sort={active ? (state.sortDir === "asc" ? "ascending" : "descending") : undefined} className={cn("px-3 py-2 font-medium whitespace-nowrap", right && "text-right")}>
        <button
          type="button"
          onClick={() => set({ sortBy: k, sortDir: active && state.sortDir === "asc" ? "desc" : "asc" })}
          className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100"
        >
          {label}
          {active && (state.sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
        </button>
      </th>
    );
  };

  const segmented = <T extends string>(items: { id: T; label: string; icon?: typeof List }[], value: T, onChange: (v: T) => void, label: string) => (
    <div role="radiogroup" aria-label={label} className="inline-flex rounded-md border border-zinc-200 bg-white p-0.5 dark:border-zinc-700 dark:bg-zinc-900">
      {items.map(({ id, label: l, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={value === id}
          onClick={() => onChange(id)}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded px-2.5 text-sm",
            value === id ? "bg-indigo-50 font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200" : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400",
          )}
        >
          {Icon && <Icon className="h-4 w-4" aria-hidden />}
          {l}
        </button>
      ))}
    </div>
  );

  const stat = (label: string, value: string, sub?: string, tone?: string) => (
    <div className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
      <span className="block text-xs text-zinc-500">{label}</span>
      <span className={cn("mt-0.5 block text-xl font-semibold tabular-nums", tone)}>{value}</span>
      {sub && <span className="block text-xs text-zinc-500 tabular-nums">{sub}</span>}
    </div>
  );

  return (
    <>
      <PageHeader
        title="Applications"
        description={user.role === "REP" ? "Your students' applications through to enrolment" : "Applications through to enrolment across the students you can see"}
        actions={
          <div className="flex flex-wrap gap-2">
            {can(user, "lead.export") && (
              <Button variant="secondary" size="sm" onClick={exportCsv} disabled={sorted.length === 0}>
                <Download className="h-4 w-4" aria-hidden /> Export
              </Button>
            )}
            <Button size="sm" onClick={() => openCreate()}>
              <Plus className="h-4 w-4" aria-hidden /> New application
            </Button>
          </div>
        }
      />

      <section aria-label="Pipeline summary" className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {stat("Open applications", formatNumber(summary.open.count))}
        {stat("Pipeline value", formatInrShort(summary.open.value), formatInr(summary.open.value))}
        {stat("Weighted value", formatInrShort(summary.open.weighted), "Fee × probability")}
        {stat(
          "Enrolled this month",
          formatNumber(summary.wonThisMonth.count),
          `${formatInrShort(summary.wonThisMonth.value)}${summary.winRate === null ? "" : ` · ${summary.winRate}% win rate`}`,
          summary.wonThisMonth.count ? "text-emerald-600 dark:text-emerald-400" : undefined,
        )}
        <button
          type="button"
          aria-pressed={state.overdue}
          onClick={() => set({ overdue: !state.overdue })}
          className={cn(
            "rounded-lg border bg-white p-3 text-left transition-colors hover:border-indigo-300 dark:bg-zinc-900",
            state.overdue ? "border-indigo-500 ring-1 ring-indigo-500" : "border-zinc-200 dark:border-zinc-800",
          )}
        >
          <span className="block text-xs text-zinc-500">Decisions overdue</span>
          <span className={cn("mt-0.5 block text-xl font-semibold tabular-nums", summary.overdue > 0 && "text-red-600 dark:text-red-400")}>{formatNumber(summary.overdue)}</span>
          <span className="block text-xs text-zinc-500">{state.overdue ? "Showing only these" : "Click to show only these"}</span>
        </button>
      </section>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {segmented(
          [
            { id: "board", label: "Board", icon: KanbanSquare },
            { id: "list", label: "List", icon: List },
          ],
          state.view,
          (view) => set({ view }),
          "View",
        )}
        {state.view === "list" &&
          segmented<Status>(
            [
              { id: "OPEN", label: "Open" },
              { id: "WON", label: "Enrolled" },
              { id: "LOST", label: "Lost" },
              { id: "ALL", label: "All" },
            ],
            state.status,
            (status) => set({ status }),
            "Status",
          )}
        {state.overdue && (
          <button
            type="button"
            onClick={() => set({ overdue: false })}
            className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200"
          >
            Decision overdue <X className="h-3 w-3" aria-label="Clear overdue filter" />
          </button>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden />
          <input
            type="search"
            value={state.search}
            onChange={(e) => set({ search: e.target.value })}
            placeholder="Search student or programme"
            aria-label="Search applications by student or programme"
            className="h-8 w-full rounded-md border border-zinc-200 bg-white pr-2 pl-8 text-sm placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
        <MultiSelect label="Programme" options={programs.map((p) => ({ value: p.id, label: p.name }))} value={state.programIds} onChange={(programIds) => set({ programIds })} />
        {owners.length > 0 && (
          <MultiSelect
            label="Owner"
            options={owners.map((u) => ({ value: u.id, label: u.id === user.id ? `${u.name} (you)` : u.name }))}
            value={state.ownerIds}
            onChange={(ownerIds) => set({ ownerIds })}
          />
        )}
      </div>

      {opps.length === 0 && (
        <Card className="mb-4">
          <EmptyState
            icon={GraduationCap}
            title="No applications yet"
            actions={
              <Button size="sm" onClick={() => openCreate()}>
                <Plus className="h-4 w-4" aria-hidden /> New application
              </Button>
            }
          >
            Start one when a student decides to apply, here or from their lead page. It then moves through these stages to enrolment.
          </EmptyState>
        </Card>
      )}

      {state.view === "board" ? (
        <>
          <PipelineBoard stages={stages} opps={filtered} leads={leads} programs={programMap} users={userMap} onMove={move} onEdit={openEdit} now={now} />
          <p className="mt-2 text-xs text-zinc-500">Drag a card to another stage, or use its move button. Moving to Lost asks for a reason.</p>
        </>
      ) : (
        <Card className="overflow-hidden">
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm">
              <caption className="sr-only">Applications</caption>
              <thead className="border-b border-zinc-200 bg-zinc-50 text-left text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60">
                <tr>
                  {sortHeader("student", "Student")}
                  {sortHeader("program", "Programme")}
                  {sortHeader("stage", "Stage")}
                  {sortHeader("value", "Fee", true)}
                  {sortHeader("probability", "Prob.", true)}
                  {sortHeader("weighted", "Weighted", true)}
                  {sortHeader("expectedCloseDate", "Decision by")}
                  {user.role !== "REP" && sortHeader("owner", "Owner")}
                  {sortHeader("updatedAt", "Updated")}
                  <th scope="col" className="px-3 py-2">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {sorted.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-3 py-12 text-center text-zinc-500">
                      No applications match.
                    </td>
                  </tr>
                )}
                {sorted.slice(0, shown).map((o) => {
                  const s = stageMap.get(o.stageId);
                  const late = isPastClose(o, s, now);
                  const name = studentName(o);
                  return (
                    <tr key={o.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="px-3 py-2 font-medium whitespace-nowrap">
                        <Link href={leadHref(o.leadId)} className="hover:text-indigo-600 hover:underline dark:hover:text-indigo-300">
                          {name}
                        </Link>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{programMap.get(o.programId)?.name}</td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        <Badge tone={s?.type === "WON" ? "success" : s?.type === "LOST" ? "danger" : "brand"} title={o.lostReason ?? undefined}>
                          {s?.name}
                        </Badge>
                        {o.lostReason && <span className="ml-2 text-xs text-zinc-500">{o.lostReason}</span>}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{formatInr(o.value)}</td>
                      <td className="px-3 py-2 text-right tabular-nums">{o.probability}%</td>
                      <td className="px-3 py-2 text-right whitespace-nowrap tabular-nums">{formatInr(weightedValue(o))}</td>
                      <td className={cn("px-3 py-2 whitespace-nowrap", late && "font-medium text-red-600 dark:text-red-400")}>
                        {s?.type === "OPEN" ? formatDate(o.expectedCloseDate) : "—"}
                        {late && <span className="sr-only"> (overdue)</span>}
                      </td>
                      {user.role !== "REP" && <td className="px-3 py-2 whitespace-nowrap">{userMap.get(o.ownerId)?.name}</td>}
                      <td className="px-3 py-2 whitespace-nowrap text-zinc-500">{formatDate(o.updatedAt)}</td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-0.5">
                          <StageMenu stages={stages} current={o.stageId} onPick={(st) => move(o, st)} label={`Move ${name}'s application`} />
                          <button
                            type="button"
                            onClick={() => openEdit(o)}
                            aria-label={`Edit ${name}'s application`}
                            title="Edit"
                            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="flex items-center justify-between border-t border-zinc-100 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-800">
            <span>
              {formatNumber(Math.min(shown, sorted.length))} of {formatNumber(sorted.length)}
            </span>
            {sorted.length > shown && (
              <button type="button" onClick={() => setShown((n) => n + PAGE)} className="font-medium text-indigo-600 hover:underline dark:text-indigo-300">
                Show more
              </button>
            )}
          </div>
        </Card>
      )}
    </>
  );
}
