"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { ACTIVITY_META } from "@/components/lead/activity-meta";
import { TASK_TYPE_LABELS } from "@/components/lead/task-meta";
import { PageHeader } from "@/components/page";
import { useSignedIn } from "@/components/session-provider";
import { Card } from "@/components/ui/card";
import { Tabs } from "@/components/ui/tabs";
import { WorkPanel } from "@/components/workspace/work-panel";
import { useAsync } from "@/lib/hooks";
import { formatInr, formatNumber, formatDate, cn, dueLabel, timeAgo, formatTime } from "@/lib/utils";
import { startOfDay } from "@/lib/tasks";
import {
  ACTIVITY_QUEUES,
  APPLICATION_QUEUES,
  LEAD_QUEUES,
  TASK_QUEUES,
  activityQueues,
  applicationQueues,
  dayProgress,
  leadQueues,
  openStageIds,
  sortApplications,
  sortLeads,
  sortTasks,
  taskQueue,
  type ActivityQueue,
  type ApplicationQueue,
  type LeadQueue,
  type QueueTab,
  type TaskQueue,
} from "@/lib/workspace";
import { isPastClose } from "@/lib/pipeline";
import { isPlainShortcut } from "@/lib/keyboard";

interface Item {
  key: string;
  leadId: string;
  taskId?: string;
  title: string;
  sub: string;
  meta?: string;
  urgent?: boolean;
  /** No longer matches the queue (for example, just contacted); kept until you move on. */
  handled?: boolean;
}

interface ViewState {
  tab: QueueTab;
  leads: LeadQueue;
  tasks: TaskQueue;
  activities: ActivityQueue;
  applications: ApplicationQueue;
  onlyMine: boolean;
}
const DEFAULT: ViewState = { tab: "tasks", leads: "never", tasks: "overdue", activities: "today", applications: "overdue", onlyMine: false };
const SHOW = 150;
const key = (userId: string) => `leadify.workspace.view.${userId}`;

export default function WorkspacePage() {
  const { repo, user, users, version } = useSignedIn();
  const [state, setState] = useState<ViewState | null>(null);
  const [selected, setSelected] = useState<{ key: string; item: Item; index: number } | null>(null);
  const [mobilePanel, setMobilePanel] = useState(false);
  const [shown, setShown] = useState(SHOW);
  const isRep = user.role === "REP";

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

  const data = useAsync(async () => {
    const weekAgo = new Date(startOfDay(new Date()).getTime() - 6 * 86_400_000).toISOString();
    const [leads, stages, tasks, opps, oppStages, programs, activities] = await Promise.all([
      repo.listLeads({ pageSize: Number.MAX_SAFE_INTEGER }),
      repo.listStages(),
      repo.listTasks(),
      repo.listOpportunities(),
      repo.listOpportunityStages(),
      repo.listPrograms(),
      repo.listRecentActivities({ since: weekAgo }),
    ]);
    return {
      leads: new Map(leads.rows.map((l) => [l.id, { ...l }])),
      open: openStageIds(stages),
      tasks,
      opps,
      oppStages: new Map(oppStages.map((s) => [s.id, s])),
      programs: new Map(programs.map((p) => [p.id, p])),
      activities,
      loadedAt: new Date(),
    };
  }, [repo, version]);

  const userMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);

  // Every queue's items and counts, from one pass over the data.
  const queues = useMemo(() => {
    if (!data || !state) return null;
    const now = data.loadedAt;
    const mine = (ownerId: string | null) => !state.onlyMine || ownerId === user.id;
    const name = (leadId: string) => {
      const l = data.leads.get(leadId);
      return l ? `${l.firstName} ${l.lastName}` : null;
    };

    const leadLists = Object.fromEntries(Object.keys(LEAD_QUEUES).map((k) => [k, [] as typeof leadArr])) as Record<LeadQueue, typeof leadArr>;
    const leadArr = [...data.leads.values()];
    for (const l of leadArr) {
      if (!mine(l.ownerId)) continue;
      for (const q of leadQueues(l, data.open, now)) leadLists[q].push(l);
    }

    const taskLists = Object.fromEntries(Object.keys(TASK_QUEUES).map((k) => [k, [] as typeof data.tasks])) as Record<TaskQueue, typeof data.tasks>;
    for (const t of data.tasks) {
      if (isRep ? t.assigneeId !== user.id : !mine(t.assigneeId)) continue;
      if (!data.leads.has(t.leadId)) continue;
      const q = taskQueue(t, now);
      if (q) taskLists[q].push(t);
    }

    const actLists = Object.fromEntries(Object.keys(ACTIVITY_QUEUES).map((k) => [k, [] as typeof data.activities])) as Record<
      ActivityQueue,
      typeof data.activities
    >;
    for (const a of data.activities) {
      if ((isRep || state.onlyMine) && a.createdById !== user.id) continue;
      if (a.type === "SYSTEM") continue;
      for (const q of activityQueues(a, now)) actLists[q].push(a);
    }

    const appLists = Object.fromEntries(Object.keys(APPLICATION_QUEUES).map((k) => [k, [] as typeof data.opps])) as Record<
      ApplicationQueue,
      typeof data.opps
    >;
    for (const o of data.opps) {
      if (!mine(o.ownerId)) continue;
      for (const q of applicationQueues(o, data.oppStages.get(o.stageId), now)) appLists[q].push(o);
    }

    const items = (): Item[] => {
      switch (state.tab) {
        case "leads":
          return sortLeads(leadLists[state.leads], state.leads).map((l) => ({
            key: l.id,
            leadId: l.id,
            title: `${l.firstName} ${l.lastName}`,
            sub: `${l.programId ? (data.programs.get(l.programId)?.name ?? "") : "Programme not decided"} · ${l.source}`,
            meta: l.lastActivityAt ? `Last contact ${timeAgo(l.lastActivityAt, now)}` : `Enquired ${timeAgo(l.createdAt, now)}, not contacted`,
            urgent: state.leads === "never" && new Date(l.createdAt).getTime() < now.getTime() - 86_400_000,
          }));
        case "tasks":
          return sortTasks(taskLists[state.tasks], state.tasks).map((t) => ({
            key: t.id,
            leadId: t.leadId,
            taskId: t.id,
            title: name(t.leadId) ?? "Student",
            sub: `${t.title} · ${TASK_TYPE_LABELS[t.type]}`,
            meta: t.status === "DONE" ? `Done ${formatTime(t.completedAt!)}` : `${dueLabel(t.dueAt, now)} · ${formatTime(t.dueAt)}`,
            urgent: t.status === "OPEN" && new Date(t.dueAt) < now,
          }));
        case "activities":
          return actLists[state.activities].map((a) => ({
            key: a.id,
            leadId: a.leadId,
            title: name(a.leadId) ?? "Student",
            sub: a.type === "STAGE_CHANGE" ? a.notes : `${ACTIVITY_META[a.type].label}${a.outcome ? ` (${a.outcome})` : ""}${a.notes ? ` · ${a.notes}` : ""}`,
            meta: `${state.activities === "today" ? formatTime(a.createdAt) : `${formatDate(a.createdAt)}, ${formatTime(a.createdAt)}`}${
              isRep ? "" : ` · ${userMap.get(a.createdById)?.name ?? ""}`
            }`,
          }));
        case "applications":
          return sortApplications(appLists[state.applications]).map((o) => {
            const s = data.oppStages.get(o.stageId);
            return {
              key: o.id,
              leadId: o.leadId,
              title: name(o.leadId) ?? "Student",
              sub: `${data.programs.get(o.programId)?.name ?? "Programme"} · ${s?.name} · ${formatInr(o.value)}`,
              meta: `Decision ${isPastClose(o, s, now) ? "overdue since" : "by"} ${formatDate(o.expectedCloseDate)}`,
              urgent: isPastClose(o, s, now),
            };
          });
      }
    };

    const counts = {
      leads: Object.fromEntries(Object.entries(leadLists).map(([k, v]) => [k, v.length])) as Record<LeadQueue, number>,
      tasks: Object.fromEntries(Object.entries(taskLists).map(([k, v]) => [k, v.length])) as Record<TaskQueue, number>,
      activities: Object.fromEntries(Object.entries(actLists).map(([k, v]) => [k, v.length])) as Record<ActivityQueue, number>,
      applications: Object.fromEntries(Object.entries(appLists).map(([k, v]) => [k, v.length])) as Record<ApplicationQueue, number>,
    };
    return { items: items(), counts, progress: dayProgress(data.activities, data.tasks, user.id, new Date()) };
  }, [data, state, user.id, isRep, userMap]);

  // Keep the item being worked on in the list even after it stops matching
  // (for example a never-contacted student who was just called), until you move on.
  const items = useMemo(() => {
    const list = queues?.items ?? [];
    if (!selected || list.some((i) => i.key === selected.key)) return list;
    const held = { ...selected.item, handled: true };
    const at = Math.min(selected.index, list.length);
    return [...list.slice(0, at), held, ...list.slice(at)];
  }, [queues, selected]);

  // Remember where the item sits in the queue itself (not counting a held item), so it can be held in place later.
  const select = useCallback(
    (item: Item, displayIndex: number) => {
      const index = displayIndex - (items.slice(0, displayIndex).some((x) => x.handled) ? 1 : 0);
      setSelected({ key: item.key, item, index });
      setMobilePanel(true);
    },
    [items],
  );

  const current = selected ? items.findIndex((i) => i.key === selected.key) : -1;
  const go = useCallback(
    (delta: number) => {
      const i = current + delta;
      if (i >= 0 && i < items.length) {
        select(items[i], i);
        document.getElementById(`ws-item-${items[i].key}`)?.scrollIntoView({ block: "nearest" });
      }
    },
    [current, items, select],
  );

  // Keyboard: j / k for next and previous (the work panel handles c, n and t).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPlainShortcut(e)) return;
      if (e.key === "j") go(1);
      else if (e.key === "k") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go]);

  if (!state || !queues || !data) {
    return (
      <>
        <PageHeader title="Workspace" description="Loading your day…" />
        <Card className="h-96 animate-pulse" />
      </>
    );
  }

  const setQueue = (patch: Partial<ViewState>) => {
    setState((s) => (s ? { ...s, ...patch } : s));
    setSelected(null);
    setShown(SHOW);
  };
  const chips: Record<QueueTab, { labels: Record<string, string>; value: string; set: (v: string) => void; counts: Record<string, number> }> = {
    leads: {
      labels: isRep ? Object.fromEntries(Object.entries(LEAD_QUEUES).filter(([k]) => k !== "unassigned")) : LEAD_QUEUES,
      value: state.leads,
      set: (v) => setQueue({ leads: v as LeadQueue }),
      counts: queues.counts.leads,
    },
    tasks: { labels: TASK_QUEUES, value: state.tasks, set: (v) => setQueue({ tasks: v as TaskQueue }), counts: queues.counts.tasks },
    activities: {
      labels: ACTIVITY_QUEUES,
      value: state.activities,
      set: (v) => setQueue({ activities: v as ActivityQueue }),
      counts: queues.counts.activities,
    },
    applications: {
      labels: APPLICATION_QUEUES,
      value: state.applications,
      set: (v) => setQueue({ applications: v as ApplicationQueue }),
      counts: queues.counts.applications,
    },
  };
  const c = chips[state.tab];
  const lead = selected ? data.leads.get(selected.item.leadId) : undefined;
  const p = queues.progress;
  const dayTotal = p.tasksDone + p.tasksRemaining;

  const emptyText: Record<QueueTab, string> = {
    leads: "No students in this queue.",
    tasks: state.tasks === "done" ? "Nothing completed yet today." : "Nothing here. Nice work.",
    activities: "Nothing logged yet.",
    applications: "No applications in this queue.",
  };

  return (
    <>
      <PageHeader title="Workspace" description={isRep ? "Work through your queues one student at a time" : "Your team's queues, one student at a time"} />

      <section aria-label="Today so far" className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Calls today" value={p.calls} />
        <Stat label="Activities logged today" value={p.activities} />
        <div className="col-span-2 rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-baseline justify-between text-xs text-zinc-500">
            <span>Your tasks for today</span>
            <span className="tabular-nums">
              {p.tasksDone} done · {p.tasksRemaining} left
            </span>
          </div>
          <div
            className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800"
            role="progressbar"
            aria-label="Today's tasks done"
            aria-valuemin={0}
            aria-valuemax={dayTotal}
            aria-valuenow={p.tasksDone}
          >
            <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: dayTotal ? `${(p.tasksDone / dayTotal) * 100}%` : "0%" }} />
          </div>
          <p className="mt-1.5 text-xs text-zinc-500">{dayTotal === 0 ? "No tasks due today." : p.tasksRemaining === 0 ? "All done for today." : "Overdue tasks count as today's."}</p>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[minmax(18rem,24rem)_1fr]">
        <Card className={cn("min-w-0 p-3", mobilePanel && lead && "hidden lg:block")}>
          <Tabs
            label="Queues"
            value={state.tab}
            onChange={(tab) => setQueue({ tab })}
            tabs={[
              { id: "tasks", label: "Tasks", count: queues.counts.tasks.overdue + queues.counts.tasks.today },
              { id: "leads", label: "Leads", count: queues.counts.leads.never },
              { id: "applications", label: "Applications", count: queues.counts.applications.overdue },
              { id: "activities", label: "Activities" },
            ]}
          >
            <div role="radiogroup" aria-label="Queue" className="mb-3 flex flex-wrap gap-1.5">
              {Object.entries(c.labels).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={c.value === id}
                  onClick={() => c.set(id)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
                    c.value === id
                      ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200"
                      : "border-zinc-200 text-zinc-600 hover:border-zinc-300 dark:border-zinc-700 dark:text-zinc-300",
                  )}
                >
                  {label}
                  <span className="tabular-nums opacity-70">{formatNumber(c.counts[id] ?? 0)}</span>
                </button>
              ))}
            </div>
            {!isRep && (
              <label className="mb-2 flex items-center gap-2 text-xs text-zinc-600 dark:text-zinc-400">
                <input type="checkbox" className="h-3.5 w-3.5 accent-indigo-600" checked={state.onlyMine} onChange={(e) => setQueue({ onlyMine: e.target.checked })} />
                Only mine
              </label>
            )}
            {items.length === 0 ? (
              <p className="px-2 py-10 text-center text-sm text-zinc-500">{emptyText[state.tab]}</p>
            ) : (
              <ul aria-label={`${c.labels[c.value]} queue`} className="-mx-1 max-h-[calc(100vh-24rem)] min-h-64 overflow-y-auto">
                {items.slice(0, shown).map((item, i) => {
                  const active = selected?.key === item.key;
                  return (
                    <li key={item.key}>
                      <button
                        id={`ws-item-${item.key}`}
                        type="button"
                        aria-current={active ? "true" : undefined}
                        onClick={() => select(item, i)}
                        className={cn(
                          "flex w-full items-start gap-2 rounded-md px-2 py-2 text-left text-sm",
                          active ? "bg-indigo-50 dark:bg-indigo-500/15" : "hover:bg-zinc-50 dark:hover:bg-zinc-800/60",
                          item.handled && "opacity-60",
                        )}
                      >
                        <span className="min-w-0 flex-1">
                          <span className={cn("block truncate font-medium", item.handled && "line-through")}>{item.title}</span>
                          <span className="block truncate text-xs text-zinc-500">{item.sub}</span>
                          {item.meta && (
                            <span className={cn("block truncate text-xs", item.urgent ? "font-medium text-red-600 dark:text-red-400" : "text-zinc-500")}>{item.meta}</span>
                          )}
                        </span>
                        {item.handled ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" aria-label="Handled" />
                        ) : (
                          item.urgent && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-red-500" aria-hidden />
                        )}
                      </button>
                    </li>
                  );
                })}
                {items.length > shown && (
                  <li>
                    <button type="button" onClick={() => setShown((n) => n + SHOW)} className="w-full py-2 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300">
                      Show more ({formatNumber(items.length - shown)} left)
                    </button>
                  </li>
                )}
              </ul>
            )}
          </Tabs>
        </Card>

        <Card className={cn("min-w-0", !(mobilePanel && lead) && "hidden lg:block")}>
          {lead ? (
            <WorkPanel
              lead={lead}
              highlightTaskId={selected?.item.taskId}
              position={{ index: Math.max(current, 0), total: items.length }}
              onPrev={current > 0 ? () => go(-1) : undefined}
              onNext={current >= 0 && current < items.length - 1 ? () => go(1) : undefined}
              onBack={() => setMobilePanel(false)}
            />
          ) : (
            <div className="flex h-full min-h-80 flex-col items-center justify-center gap-2 p-8 text-center text-sm text-zinc-500">
              <p className="font-medium text-zinc-700 dark:text-zinc-300">Pick someone from the queue to start</p>
              <p>
                Log calls and notes, plan the next task and move applications without leaving this screen. Use <Kbd>j</Kbd> and <Kbd>k</Kbd> to move
                through the queue, and <Kbd>c</Kbd>, <Kbd>n</Kbd> or <Kbd>t</Kbd> to log a call, add a note or add a task.
              </p>
              {items.length > 0 && (
                <button type="button" onClick={() => select(items[0], 0)} className="mt-2 font-medium text-indigo-600 hover:underline dark:text-indigo-300">
                  Start with {items[0].title}
                </button>
              )}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-3 dark:border-zinc-800 dark:bg-zinc-900">
      <span className="block text-xs text-zinc-500">{label}</span>
      <span className="mt-0.5 block text-xl font-semibold tabular-nums">{formatNumber(value)}</span>
    </div>
  );
}

function Kbd({ children }: { children: string }) {
  return <kbd className="rounded border border-zinc-300 bg-zinc-50 px-1 font-mono text-xs dark:border-zinc-600 dark:bg-zinc-800">{children}</kbd>;
}
