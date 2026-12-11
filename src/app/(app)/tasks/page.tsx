"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarDays, CheckCheck, ChevronLeft, ChevronRight, List, Plus, Search, X } from "lucide-react";
import { PRIORITY_LABELS, TASK_TYPE_LABELS } from "@/components/lead/task-meta";
import { PageHeader } from "@/components/page";
import { useSignedIn } from "@/components/session-provider";
import { RescheduleMenu } from "@/components/tasks/reschedule-menu";
import { TaskCalendar, type CalendarMode } from "@/components/tasks/task-calendar";
import { useTaskForm } from "@/components/tasks/task-form";
import { TaskRow } from "@/components/tasks/task-row";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { MultiSelect } from "@/components/ui/multi-select";
import { errorMessage, useToast } from "@/components/ui/toast";
import { assignableUsers, can } from "@/lib/auth/permissions";
import { addDays, BUCKET_LABELS, dueBucket, groupByBucket, moveToDay, sameDay, startOfDay, startOfWeek, type DueBucket } from "@/lib/tasks";
import type { Lead, Task } from "@/lib/types";
import { cn, formatNumber } from "@/lib/utils";

type Status = "OPEN" | "DONE" | "ALL";
interface Filters {
  status: Status;
  due: DueBucket | null;
  types?: string[];
  priorities?: string[];
  assigneeIds?: string[];
  search: string;
}
interface ViewState {
  view: "list" | "calendar";
  calMode: CalendarMode;
  filters: Filters;
}

const DEFAULT: ViewState = { view: "list", calMode: "month", filters: { status: "OPEN", due: null, search: "" } };
const DONE_PAGE = 100;
const key = (userId: string) => `leadify.tasks.view.${userId}`;

export default function TasksPage() {
  const { repo, user, users, version } = useSignedIn();
  const { openCreate, openEdit } = useTaskForm();
  const toast = useToast();

  const [state, setState] = useState<ViewState | null>(null);
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [leads, setLeads] = useState<Map<string, Lead>>(new Map());
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState(() => new Date());
  const [selectedDay, setSelectedDay] = useState<Date | null>(() => startOfDay(new Date()));
  const [doneShown, setDoneShown] = useState(DONE_PAGE);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let saved: ViewState | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(key(user.id)) ?? "null");
    } catch {
      /* ignore */
    }
    setState(saved ? { ...DEFAULT, ...saved, filters: { ...DEFAULT.filters, ...saved.filters } } : DEFAULT);
  }, [user.id]);
  useEffect(() => {
    if (state) localStorage.setItem(key(user.id), JSON.stringify(state));
  }, [state, user.id]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([repo.listTasks(), repo.listLeads({ pageSize: Number.MAX_SAFE_INTEGER })]).then(([t, l]) => {
      if (cancelled) return;
      setTasks(t.map((x) => ({ ...x }))); // copies, so in-place updates in the data layer re-render
      setLeads(new Map(l.rows.map((x) => [x.id, x])));
      setNow(new Date());
    });
    return () => {
      cancelled = true;
    };
  }, [repo, version]);

  // Keep "overdue" and "today" accurate while the page stays open.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  const assignees = useMemo(() => assignableUsers(user, users), [user, users]);
  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  if (!state || !tasks) {
    return (
      <>
        <PageHeader title="Tasks" description="Loading…" />
        <Card className="h-96 animate-pulse" />
      </>
    );
  }
  const f = state.filters;
  const setFilters = (patch: Partial<Filters>) => {
    setState((s) => (s ? { ...s, filters: { ...s.filters, ...patch } } : s));
    setSelected(new Set());
    setDoneShown(DONE_PAGE);
  };
  const setView = (patch: Partial<ViewState>) => setState((s) => (s ? { ...s, ...patch } : s));

  // Filters other than status and due date.
  const term = f.search.trim().toLowerCase();
  const base = tasks.filter((t) => {
    if (f.types && !f.types.includes(t.type)) return false;
    if (f.priorities && !f.priorities.includes(t.priority)) return false;
    if (f.assigneeIds && !f.assigneeIds.includes(t.assigneeId)) return false;
    if (term) {
      const l = leads.get(t.leadId);
      const hay = `${t.title} ${l ? `${l.firstName} ${l.lastName}` : ""}`.toLowerCase();
      if (!hay.includes(term)) return false;
    }
    return true;
  });
  const open = base.filter((t) => t.status === "OPEN");
  const counts: Record<DueBucket, number> = { overdue: 0, today: 0, tomorrow: 0, next7: 0, later: 0 };
  for (const t of open) counts[dueBucket(t.dueAt, now)]++;
  const doneToday = base.filter((t) => t.status === "DONE" && t.completedAt && sameDay(new Date(t.completedAt), now)).length;

  const byStatus = f.status === "ALL" ? base : base.filter((t) => t.status === f.status);
  const listed = f.status !== "DONE" && f.due ? byStatus.filter((t) => t.status === "OPEN" && dueBucket(t.dueAt, now) === f.due) : byStatus;
  const openListed = listed.filter((t) => t.status === "OPEN");
  const doneListed = listed.filter((t) => t.status === "DONE").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));

  const run = async (fn: () => Promise<unknown>, message: string) => {
    try {
      await fn();
      toast(message);
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };
  const toggle = (t: Task) => {
    const completing = t.status === "OPEN";
    run(() => repo.setTaskStatus(t.id, completing ? "DONE" : "OPEN"), completing ? "Task completed" : "Task reopened");
  };
  const reschedule = (t: Task, at: Date) => run(() => repo.updateTask(t.id, { dueAt: at.toISOString() }), "Task rescheduled");
  const bulk = async (label: string, fn: (id: string) => Promise<unknown>) => {
    const ids = [...selected];
    try {
      for (const id of ids) await fn(id);
      toast(`${label}: ${ids.length} ${ids.length === 1 ? "task" : "tasks"}`);
      setSelected(new Set());
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const showAssignee = user.role !== "REP";
  const row = (t: Task, selectable: boolean) => (
    <TaskRow
      key={t.id}
      task={t}
      lead={leads.get(t.leadId)}
      assignee={userMap.get(t.assigneeId)}
      showAssignee={showAssignee}
      selected={selected.has(t.id)}
      onSelect={
        selectable
          ? () =>
              setSelected((s) => {
                const n = new Set(s);
                if (n.has(t.id)) n.delete(t.id);
                else n.add(t.id);
                return n;
              })
          : undefined
      }
      onToggle={() => toggle(t)}
      onReschedule={(at) => reschedule(t, at)}
      onEdit={() => openEdit(t)}
      now={now}
    />
  );

  const chips: { id: DueBucket; tone: string }[] = [
    { id: "overdue", tone: "text-red-600 dark:text-red-400" },
    { id: "today", tone: "text-indigo-600 dark:text-indigo-300" },
    { id: "tomorrow", tone: "" },
    { id: "next7", tone: "" },
    { id: "later", tone: "" },
  ];

  const calendarTasks = byStatus;
  const dayTasks = selectedDay ? calendarTasks.filter((t) => sameDay(new Date(t.dueAt), selectedDay)).sort((a, b) => a.dueAt.localeCompare(b.dueAt)) : [];
  const step = (dir: number) => setAnchor((a) => (state.calMode === "month" ? new Date(a.getFullYear(), a.getMonth() + dir, 1) : addDays(a, 7 * dir)));
  const calTitle =
    state.calMode === "month"
      ? anchor.toLocaleDateString("en-IN", { month: "long", year: "numeric" })
      : `${startOfWeek(anchor).toLocaleDateString("en-IN", { day: "numeric", month: "short" })} – ${addDays(startOfWeek(anchor), 6).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}`;

  const segmented = (items: { id: string; label: string; icon?: typeof List }[], value: string, onChange: (v: string) => void, label: string) => (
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

  return (
    <>
      <PageHeader
        title="Tasks"
        description={user.role === "REP" ? "Your calls, follow-ups, counselling sessions and visits" : "Tasks across the leads you can see"}
        actions={
          <Button size="sm" onClick={() => openCreate()}>
            <Plus className="h-4 w-4" aria-hidden /> New task
          </Button>
        }
      />

      <section aria-label="Task summary" className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {chips.map(({ id, tone }) => (
          <button
            key={id}
            type="button"
            aria-pressed={f.due === id && f.status !== "DONE"}
            onClick={() => {
              setFilters({ due: f.due === id ? null : id, status: f.status === "DONE" ? "OPEN" : f.status });
              setView({ view: "list" });
            }}
            className={cn(
              "rounded-lg border bg-white p-3 text-left transition-colors hover:border-indigo-300 dark:bg-zinc-900",
              f.due === id && f.status !== "DONE" ? "border-indigo-500 ring-1 ring-indigo-500" : "border-zinc-200 dark:border-zinc-800",
            )}
          >
            <span className="block text-xs text-zinc-500">{BUCKET_LABELS[id]}</span>
            <span className={cn("mt-0.5 block text-xl font-semibold tabular-nums", counts[id] > 0 && tone)}>{formatNumber(counts[id])}</span>
          </button>
        ))}
        <div className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
          <span className="block text-xs text-zinc-500">Done today</span>
          <span className="mt-0.5 block text-xl font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">{formatNumber(doneToday)}</span>
        </div>
      </section>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {segmented(
            [
              { id: "list", label: "List", icon: List },
              { id: "calendar", label: "Calendar", icon: CalendarDays },
            ],
            state.view,
            (v) => setView({ view: v as ViewState["view"] }),
            "View",
          )}
          {segmented(
            [
              { id: "OPEN", label: "Open" },
              { id: "DONE", label: "Done" },
              { id: "ALL", label: "All" },
            ],
            f.status,
            (v) => setFilters({ status: v as Status, due: v === "DONE" ? null : f.due }),
            "Status",
          )}
        </div>
        {f.due && state.view === "list" && f.status !== "DONE" && (
          <button
            type="button"
            onClick={() => setFilters({ due: null })}
            className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200"
          >
            Due: {BUCKET_LABELS[f.due]} <X className="h-3 w-3" aria-label="Clear due filter" />
          </button>
        )}
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden />
          <input
            type="search"
            value={f.search}
            onChange={(e) => setFilters({ search: e.target.value })}
            placeholder="Search task or student"
            aria-label="Search tasks by title or student"
            className="h-8 w-full rounded-md border border-zinc-200 bg-white pr-2 pl-8 text-sm placeholder:text-zinc-400 focus:border-indigo-500 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900"
          />
        </div>
        <MultiSelect
          label="Type"
          options={Object.entries(TASK_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
          value={f.types}
          onChange={(types) => setFilters({ types })}
        />
        <MultiSelect
          label="Priority"
          options={Object.entries(PRIORITY_LABELS).map(([value, label]) => ({ value, label }))}
          value={f.priorities}
          onChange={(priorities) => setFilters({ priorities })}
        />
        {can(user, "lead.assign") && (
          <>
            <MultiSelect
              label="Assignee"
              options={assignees.map((u) => ({ value: u.id, label: u.id === user.id ? `${u.name} (you)` : u.name }))}
              value={f.assigneeIds}
              onChange={(assigneeIds) => setFilters({ assigneeIds })}
            />
            <button
              type="button"
              aria-pressed={f.assigneeIds?.length === 1 && f.assigneeIds[0] === user.id}
              onClick={() => setFilters({ assigneeIds: f.assigneeIds?.length === 1 && f.assigneeIds[0] === user.id ? undefined : [user.id] })}
              className="h-8 rounded-md px-2 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-300"
            >
              Only mine
            </button>
          </>
        )}
      </div>

      {state.view === "list" ? (
        <>
          {selected.size > 0 && (
            <div
              role="region"
              aria-label="Bulk actions"
              className="mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm dark:border-indigo-500/30 dark:bg-indigo-500/10"
            >
              <span className="font-medium text-indigo-900 dark:text-indigo-100">{selected.size} selected</span>
              <Button variant="secondary" size="sm" onClick={() => bulk("Completed", (id) => repo.setTaskStatus(id, "DONE"))}>
                <CheckCheck className="h-4 w-4" aria-hidden /> Mark done
              </Button>
              <RescheduleMenu label="Reschedule" onPick={(at) => bulk("Rescheduled", (id) => repo.updateTask(id, { dueAt: at.toISOString() }))} />
              <button type="button" onClick={() => setSelected(new Set())} className="ml-auto text-indigo-700 hover:underline dark:text-indigo-200">
                Clear selection
              </button>
            </div>
          )}
          <Card>
            {openListed.length === 0 && doneListed.length === 0 && (
              <div className="px-4 py-12 text-center text-sm text-zinc-500">
                {f.status === "DONE" ? "No completed tasks match." : f.due ? `No ${BUCKET_LABELS[f.due].toLowerCase()} tasks.` : "No open tasks. Nice work."}
              </div>
            )}
            {groupByBucket(openListed, now).map((g) => {
              const allSel = g.tasks.every((t) => selected.has(t.id));
              return (
                <section key={g.bucket} aria-labelledby={`bucket-${g.bucket}`}>
                  <div className="flex items-center gap-3 border-b border-zinc-100 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/60">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-indigo-600"
                      checked={allSel}
                      onChange={() =>
                        setSelected((s) => {
                          const n = new Set(s);
                          g.tasks.forEach((t) => (allSel ? n.delete(t.id) : n.add(t.id)));
                          return n;
                        })
                      }
                      aria-label={`Select all ${BUCKET_LABELS[g.bucket].toLowerCase()} tasks`}
                    />
                    <h2 id={`bucket-${g.bucket}`} className={cn("text-xs font-semibold tracking-wide uppercase", g.bucket === "overdue" ? "text-red-600 dark:text-red-400" : "text-zinc-500")}>
                      {BUCKET_LABELS[g.bucket]} <span className="font-normal tabular-nums">({g.tasks.length})</span>
                    </h2>
                  </div>
                  <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">{g.tasks.map((t) => row(t, true))}</ul>
                </section>
              );
            })}
            {doneListed.length > 0 && (
              <section aria-labelledby="bucket-done">
                <div className="border-b border-zinc-100 bg-zinc-50 px-3 py-2 dark:border-zinc-800 dark:bg-zinc-900/60">
                  <h2 id="bucket-done" className="text-xs font-semibold tracking-wide text-zinc-500 uppercase">
                    Completed <span className="font-normal tabular-nums">({doneListed.length})</span>
                  </h2>
                </div>
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">{doneListed.slice(0, doneShown).map((t) => row(t, false))}</ul>
                {doneListed.length > doneShown && (
                  <button type="button" onClick={() => setDoneShown((n) => n + DONE_PAGE)} className="w-full border-t border-zinc-100 py-2 text-sm font-medium text-indigo-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-indigo-300 dark:hover:bg-zinc-800">
                    Show more ({formatNumber(doneListed.length - doneShown)} left)
                  </button>
                )}
              </section>
            )}
          </Card>
        </>
      ) : (
        <div className="space-y-4">
          <Card className="p-3">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1">
                <Button variant="secondary" size="icon" className="h-8 w-8" onClick={() => step(-1)} aria-label={`Previous ${state.calMode}`}>
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Button variant="secondary" size="icon" className="h-8 w-8" onClick={() => step(1)} aria-label={`Next ${state.calMode}`}>
                  <ChevronRight className="h-4 w-4" />
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    setAnchor(new Date());
                    setSelectedDay(startOfDay(new Date()));
                  }}
                >
                  Today
                </Button>
                <h2 className="ml-2 text-base font-semibold" aria-live="polite">
                  {calTitle}
                </h2>
              </div>
              {segmented(
                [
                  { id: "month", label: "Month" },
                  { id: "week", label: "Week" },
                ],
                state.calMode,
                (v) => setView({ calMode: v as CalendarMode }),
                "Calendar range",
              )}
            </div>
            <TaskCalendar
              mode={state.calMode}
              anchor={anchor}
              tasks={calendarTasks}
              leads={leads}
              selectedDay={selectedDay}
              onSelectDay={setSelectedDay}
              onMove={(t, day) => reschedule(t, moveToDay(t.dueAt, day))}
              onAdd={(day) => {
                const d = new Date(day);
                d.setHours(10, 0, 0, 0);
                openCreate({ dueAt: d });
              }}
              now={now}
            />
            <p className="mt-2 text-xs text-zinc-500">Drag a task to another day to reschedule it. Click a day to see its tasks.</p>
          </Card>
          {selectedDay && (
            <Card>
              <div className="flex items-center justify-between border-b border-zinc-100 px-3 py-2 dark:border-zinc-800">
                <h2 className="text-sm font-semibold">
                  {selectedDay.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}{" "}
                  <span className="font-normal text-zinc-500">({dayTasks.length})</span>
                </h2>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const d = new Date(selectedDay);
                    d.setHours(10, 0, 0, 0);
                    openCreate({ dueAt: d });
                  }}
                >
                  <Plus className="h-4 w-4" aria-hidden /> Add task
                </Button>
              </div>
              {dayTasks.length ? (
                <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">{dayTasks.map((t) => row(t, false))}</ul>
              ) : (
                <p className="px-3 py-6 text-center text-sm text-zinc-500">No tasks on this day.</p>
              )}
            </Card>
          )}
        </div>
      )}
    </>
  );
}
