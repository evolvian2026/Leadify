"use client";

import { Suspense, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronLeft, ListPlus, Mail, Pencil, Phone, StickyNote, Trash2 } from "lucide-react";
import { ActivityComposer, type ComposerHandle, type LoggableType } from "@/components/lead/activity-composer";
import { ApplicationsPanel } from "@/components/lead/applications-panel";
import { HistoryPanel } from "@/components/lead/history-panel";
import { formatValue } from "@/lib/custom-fields";
import { TASK_TYPE_LABELS } from "@/components/lead/task-meta";
import { TasksPanel, type TasksHandle } from "@/components/lead/tasks-panel";
import { Timeline } from "@/components/lead/timeline";
import { useLeadForm } from "@/components/leads/lead-form";
import { LoadingBlock, NoAccess, PageHeader } from "@/components/page";
import { useSignedIn } from "@/components/session-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { Tabs } from "@/components/ui/tabs";
import { errorMessage, useToast } from "@/components/ui/toast";
import { assignableUsers, can } from "@/lib/auth/permissions";
import { useAsync } from "@/lib/hooks";
import { cn, dueLabel, formatDate, formatDateTime, timeAgo } from "@/lib/utils";

type Tab = "activity" | "tasks" | "applications" | "history";

function Score({ label, value }: { label: string; value: number }) {
  const tone = value >= 70 ? "bg-emerald-500" : value >= 40 ? "bg-amber-500" : "bg-zinc-400";
  return (
    <div>
      <div className="flex items-baseline justify-between text-xs text-zinc-500">
        <span>{label}</span>
        <span className="text-sm font-semibold text-zinc-900 tabular-nums dark:text-zinc-100">{value}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-zinc-100 dark:bg-zinc-800">
        <div className={cn("h-full rounded-full", tone)} style={{ width: `${value}%` }} />
      </div>
    </div>
  );
}

function LeadView() {
  const id = useSearchParams().get("id") ?? "";
  const { repo, users, user, version } = useSignedIn();
  const { openEdit } = useLeadForm();
  const toast = useToast();
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("activity");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const composer = useRef<ComposerHandle>(null);
  const tasksPanel = useRef<TasksHandle>(null);

  const data = useAsync(async () => {
    const lead = await repo.getLead(id);
    if (!lead) return { lead: null } as const;
    const [stages, programs, oppStages, activities, tasks, opportunities, changes, settings] = await Promise.all([
      repo.listStages(),
      repo.listPrograms(),
      repo.listOpportunityStages(),
      repo.listActivities(id),
      repo.listTasks({ leadId: id }),
      repo.listOpportunities({ leadId: id }),
      repo.listFieldChanges(id),
      repo.getSettings(),
    ]);
    return { lead, stages, programs, oppStages, activities, tasks, opportunities, changes, fields: settings.customFields };
  }, [repo, id, version]);

  if (!data) return <LoadingBlock label="Loading student…" className="h-[32rem]" />;
  if (!data.lead) {
    return (
      <>
        <PageHeader title="Lead" />
        <NoAccess />
      </>
    );
  }
  const { lead, stages, programs, oppStages, activities, tasks, opportunities, changes, fields } = data;
  const userMap = new Map(users.map((u) => [u.id, u]));
  const stageMap = new Map(stages.map((s) => [s.id, s]));
  const programMap = new Map(programs.map((p) => [p.id, p]));
  const stage = stageMap.get(lead.stageId);
  const owner = lead.ownerId ? userMap.get(lead.ownerId) : undefined;
  const openTasks = tasks.filter((t) => t.status === "OPEN").sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const nextTask = openTasks[0];
  const now = new Date();

  const startActivity = (t: LoggableType) => {
    setTab("activity");
    setTimeout(() => composer.current?.start(t), 0);
  };
  const startTask = () => {
    setTab("tasks");
    setTimeout(() => tasksPanel.current?.start(), 0);
  };

  const changeStage = async (stageId: string) => {
    try {
      await repo.updateLead(lead.id, { stageId });
      toast(`Stage changed to ${stageMap.get(stageId)?.name}`);
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const details: [string, React.ReactNode][] = [
    ["Qualification", lead.qualification],
    ["Programme", lead.programId ? programMap.get(lead.programId)?.name : "Not decided"],
    ["Intake", lead.intake || "Not decided"],
    ["Source", lead.source],
    ["Owner", owner?.name ?? <span className="text-zinc-400 italic">Unassigned</span>],
    ["Created", formatDate(lead.createdAt)],
    ["Last activity", lead.lastActivityAt ? timeAgo(lead.lastActivityAt) : "Never"],
    ...fields.map((f): [string, React.ReactNode] => [f.label, formatValue(f, lead.customFields[f.id]) || <span className="text-zinc-400">—</span>]),
  ];

  const quick: { label: string; icon: typeof Phone; onClick: () => void }[] = [
    { label: "Log call", icon: Phone, onClick: () => startActivity("CALL") },
    { label: "Add note", icon: StickyNote, onClick: () => startActivity("NOTE") },
    { label: "Log email", icon: Mail, onClick: () => startActivity("EMAIL") },
    { label: "Log meeting", icon: CalendarDays, onClick: () => startActivity("MEETING") },
    { label: "Add task", icon: ListPlus, onClick: startTask },
  ];

  return (
    <>
      <Link href="/leads" className="mb-3 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
        <ChevronLeft className="h-4 w-4" aria-hidden /> Leads
      </Link>
      <PageHeader
        title={`${lead.firstName} ${lead.lastName}`}
        description={
          <span className="inline-flex flex-wrap items-center gap-2">
            <Badge tone={stage?.type === "WON" ? "success" : stage?.type === "LOST" ? "danger" : "brand"}>{stage?.name}</Badge>
            <span>{owner ? `Owned by ${owner.name}` : "Unassigned"}</span>
          </span>
        }
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => openEdit(lead)}>
              <Pencil className="h-4 w-4" aria-hidden /> Edit
            </Button>
            {can(user, "lead.delete") && (
              <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(true)} className="text-red-600 dark:text-red-400">
                <Trash2 className="h-4 w-4" aria-hidden /> Delete
              </Button>
            )}
          </div>
        }
      />

      <div className="mb-6 flex flex-wrap items-center gap-2" role="toolbar" aria-label="Quick actions">
        {quick.map(({ label, icon: Icon, onClick }) => (
          <Button key={label} variant="secondary" size="sm" onClick={onClick}>
            <Icon className="h-4 w-4" aria-hidden /> {label}
          </Button>
        ))}
        <div className="ml-auto flex items-center gap-2 text-sm text-zinc-500">
          <label htmlFor="lead-stage">Stage</label>
          <select
            id="lead-stage"
            value={lead.stageId}
            onChange={(e) => changeStage(e.target.value)}
            className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
          >
            {stages.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <aside className="min-w-0 space-y-4 lg:col-span-1">
          <Card className="space-y-3 p-4 text-sm">
            <h2 className="font-semibold">Contact</h2>
            <p className="flex items-center gap-2">
              <Phone className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
              {lead.phone ? (
                <a href={`tel:${lead.phone.replace(/\s/g, "")}`} className="text-indigo-600 hover:underline dark:text-indigo-300">
                  {lead.phone}
                </a>
              ) : (
                <span className="text-zinc-400">No phone</span>
              )}
            </p>
            <p className="flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden />
              {lead.email ? (
                <a href={`mailto:${lead.email}`} className="truncate text-indigo-600 hover:underline dark:text-indigo-300">
                  {lead.email}
                </a>
              ) : (
                <span className="text-zinc-400">No email</span>
              )}
            </p>
            <p className="text-zinc-600 dark:text-zinc-400">{[lead.city, lead.state].filter(Boolean).join(", ") || "Location not known"}</p>
          </Card>

          <Card className="space-y-3 p-4">
            <h2 className="text-sm font-semibold">Scores</h2>
            <Score label="Quality" value={lead.qualityScore} />
            <Score label="Engagement (last 30 days)" value={lead.engagementScore} />
          </Card>

          <Card className="p-4 text-sm">
            <h2 className="mb-2 font-semibold">Next task</h2>
            {nextTask ? (
              <div>
                <p className="font-medium">{nextTask.title}</p>
                <p className={cn("mt-0.5 text-xs", new Date(nextTask.dueAt) < now ? "font-medium text-red-600 dark:text-red-400" : "text-zinc-500")}>
                  {TASK_TYPE_LABELS[nextTask.type]} · {dueLabel(nextTask.dueAt, now)} · {formatDateTime(nextTask.dueAt)}
                </p>
                {openTasks.length > 1 && (
                  <button type="button" onClick={() => setTab("tasks")} className="mt-2 text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300">
                    {openTasks.length - 1} more open
                  </button>
                )}
              </div>
            ) : (
              <p className="text-zinc-500">
                No open tasks.{" "}
                <button type="button" onClick={startTask} className="font-medium text-indigo-600 hover:underline dark:text-indigo-300">
                  Add one
                </button>
              </p>
            )}
          </Card>

          <Card className="p-4 text-sm">
            <h2 className="mb-3 font-semibold">Details</h2>
            <dl className="space-y-2">
              {details.map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4">
                  <dt className="text-zinc-500">{k}</dt>
                  <dd className="text-right">{v}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </aside>

        <Card className="min-w-0 p-4 lg:col-span-2">
          <Tabs
            label="Lead sections"
            value={tab}
            onChange={setTab}
            tabs={[
              { id: "activity", label: "Activity", count: activities.length },
              { id: "tasks", label: "Tasks", count: openTasks.length },
              { id: "applications", label: "Applications", count: opportunities.length },
              { id: "history", label: "History", count: changes.length },
            ]}
          >
            {tab === "activity" && (
              <div className="space-y-6">
                <ActivityComposer ref={composer} repo={repo} leadId={lead.id} />
                <Timeline activities={activities} users={userMap} />
              </div>
            )}
            {tab === "tasks" && (
              <TasksPanel
                ref={tasksPanel}
                repo={repo}
                leadId={lead.id}
                tasks={tasks}
                users={userMap}
                assignees={assignableUsers(user, users)}
                me={user}
              />
            )}
            {tab === "applications" && (
              <ApplicationsPanel
                lead={lead}
                opportunities={opportunities}
                stages={[...oppStages].sort((a, b) => a.order - b.order)}
                programs={programMap}
                users={userMap}
              />
            )}
            {tab === "history" && <HistoryPanel lead={lead} changes={changes} users={userMap} stages={stageMap} programs={programMap} fields={fields} />}
          </Tabs>
        </Card>
      </div>

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        size="sm"
        title={`Delete ${lead.firstName} ${lead.lastName}?`}
        description="Their activities, tasks and applications are deleted too. This can’t be undone."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-500"
              onClick={async () => {
                try {
                  await repo.deleteLeads([lead.id]);
                  toast("Lead deleted");
                  router.push("/leads");
                } catch (e) {
                  toast(errorMessage(e), "error");
                }
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-zinc-600 dark:text-zinc-400">This removes the student from Leadify.</p>
      </Dialog>
    </>
  );
}

export default function LeadViewPage() {
  return (
    <Suspense>
      <LeadView />
    </Suspense>
  );
}
