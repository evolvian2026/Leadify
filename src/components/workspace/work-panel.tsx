"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, ExternalLink, GraduationCap, ListPlus, Mail, MessageCircle, Phone } from "lucide-react";
import { useApplicationForm } from "@/components/applications/application-form";
import { ActivityComposer, type ComposerHandle } from "@/components/lead/activity-composer";
import { ApplicationsPanel } from "@/components/lead/applications-panel";
import { Timeline } from "@/components/lead/timeline";
import { useSignedIn } from "@/components/session-provider";
import { leadHref } from "@/components/shell/global-search";
import { useTaskForm } from "@/components/tasks/task-form";
import { TaskRow } from "@/components/tasks/task-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { errorMessage, useToast } from "@/components/ui/toast";
import { useAsync } from "@/lib/hooks";
import { isPlainShortcut } from "@/lib/keyboard";
import type { Lead, Task } from "@/lib/types";
import { timeAgo } from "@/lib/utils";

const RECENT = 5;

/** WhatsApp link for an Indian number written in any format. */
function whatsappHref(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
}

/**
 * Everything needed to work one student without leaving the Workspace:
 * contact, stage, quick logging, open tasks, applications and recent activity.
 */
export function WorkPanel({
  lead,
  highlightTaskId,
  position,
  onPrev,
  onNext,
  onBack,
}: {
  lead: Lead;
  highlightTaskId?: string;
  position: { index: number; total: number };
  onPrev?: () => void;
  onNext?: () => void;
  onBack?: () => void;
}) {
  const { repo, users, user, version } = useSignedIn();
  const toast = useToast();
  const taskForm = useTaskForm();
  const appForm = useApplicationForm();
  const composer = useRef<ComposerHandle>(null);

  const data = useAsync(async () => {
    const [stages, programs, oppStages, activities, tasks, opportunities] = await Promise.all([
      repo.listStages(),
      repo.listPrograms(),
      repo.listOpportunityStages(),
      repo.listActivities(lead.id),
      repo.listTasks({ leadId: lead.id }),
      repo.listOpportunities({ leadId: lead.id }),
    ]);
    return { stages, programs, oppStages, activities, tasks: tasks.map((t) => ({ ...t })), opportunities, leadId: lead.id };
  }, [repo, lead.id, version]);

  const userMap = new Map(users.map((u) => [u.id, u]));
  const owner = lead.ownerId ? userMap.get(lead.ownerId) : undefined;
  const now = new Date();
  // Ignore data still loading for the previous student.
  const d = data?.leadId === lead.id ? data : undefined;
  const stage = d?.stages.find((s) => s.id === lead.stageId);
  const program = lead.programId ? d?.programs.find((p) => p.id === lead.programId) : undefined;
  const openTasks = (d?.tasks ?? []).filter((t) => t.status === "OPEN").sort((a, b) => a.dueAt.localeCompare(b.dueAt));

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

  const quick: { label: string; icon: typeof Phone; onClick: () => void; key?: string }[] = [
    { label: "Add task", icon: ListPlus, onClick: () => taskForm.openCreate({ lead }), key: "t" },
    { label: "New application", icon: GraduationCap, onClick: () => appForm.openCreate({ lead }) },
  ];

  // c: log a call, n: add a note, t: add a task.
  const openTask = taskForm.openCreate;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!isPlainShortcut(e)) return;
      if (e.key === "c" || e.key === "n") {
        e.preventDefault();
        composer.current?.start(e.key === "c" ? "CALL" : "NOTE");
      } else if (e.key === "t") {
        e.preventDefault();
        openTask({ lead });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lead, openTask]);

  return (
    <section aria-label={`Working on ${lead.firstName} ${lead.lastName}`} className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 px-4 py-2 dark:border-zinc-800">
        {onBack ? (
          <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 lg:hidden dark:hover:text-zinc-100">
            <ChevronLeft className="h-4 w-4" aria-hidden /> Queue
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-1 text-xs text-zinc-500">
          <span className="tabular-nums" aria-live="polite">
            {position.index + 1} of {position.total}
          </span>
          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onPrev} disabled={!onPrev} aria-label="Previous in queue" title="Previous (k)">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <Button variant="secondary" size="sm" className="h-7" onClick={onNext} disabled={!onNext} title="Next (j)">
            Next <ChevronRight className="h-4 w-4" aria-hidden />
          </Button>
        </div>
      </div>

      <div className="space-y-5 p-4">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold">
              {lead.firstName} {lead.lastName}
            </h2>
            <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-zinc-500">
              {stage && <Badge tone={stage.type === "WON" ? "success" : stage.type === "LOST" ? "danger" : "brand"}>{stage.name}</Badge>}
              <span>{program?.name ?? "Programme not decided"}</span>
              {lead.intake && <span>· {lead.intake}</span>}
              <span>· {owner ? owner.name : "Unassigned"}</span>
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              {lead.source} · {[lead.city, lead.state].filter(Boolean).join(", ") || "Location not known"} · Quality {lead.qualityScore} · Engagement{" "}
              {lead.engagementScore} · Last contact {lead.lastActivityAt ? timeAgo(lead.lastActivityAt, now) : "never"}
            </p>
          </div>
          <Link
            href={leadHref(lead.id)}
            className="inline-flex items-center gap-1 text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-300"
          >
            Full record <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </Link>
        </header>

        <div className="flex flex-wrap gap-2 text-sm">
          {lead.phone && (
            <>
              <a href={`tel:${lead.phone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800">
                <Phone className="h-4 w-4 text-zinc-400" aria-hidden /> {lead.phone}
              </a>
              <a
                href={whatsappHref(lead.phone)}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800"
              >
                <MessageCircle className="h-4 w-4 text-emerald-500" aria-hidden /> WhatsApp
              </a>
            </>
          )}
          {lead.email && (
            <a href={`mailto:${lead.email}`} className="inline-flex max-w-full items-center gap-1.5 rounded-md border border-zinc-200 px-2.5 py-1 hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-800">
              <Mail className="h-4 w-4 shrink-0 text-zinc-400" aria-hidden /> <span className="truncate">{lead.email}</span>
            </a>
          )}
          {d && (
            <label className="ml-auto inline-flex items-center gap-2 text-zinc-500">
              Stage
              <select
                value={lead.stageId}
                onChange={(e) => {
                  const s = d.stages.find((x) => x.id === e.target.value);
                  run(() => repo.updateLead(lead.id, { stageId: e.target.value }), `Stage changed to ${s?.name}`);
                }}
                className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              >
                {d.stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Quick actions">
          {quick.map(({ label, icon: Icon, onClick, key }) => (
            <Button key={label} variant="secondary" size="sm" onClick={onClick} title={key ? `${label} (${key})` : label}>
              <Icon className="h-4 w-4" aria-hidden /> {label}
            </Button>
          ))}
          <span className="ml-auto hidden text-xs text-zinc-400 sm:inline">Keys: c call · n note · t task · j / k next and previous</span>
        </div>

        <ActivityComposer key={lead.id} ref={composer} repo={repo} leadId={lead.id} />

        <div className="grid gap-5 xl:grid-cols-2">
          <section aria-labelledby="ws-tasks">
            <h3 id="ws-tasks" className="mb-2 text-sm font-semibold">
              Open tasks <span className="font-normal text-zinc-500">({openTasks.length})</span>
            </h3>
            {openTasks.length ? (
              <ul className="divide-y divide-zinc-100 rounded-md border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
                {openTasks.map((t) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      selected={t.id === highlightTaskId}
                      lead={undefined}
                      assignee={userMap.get(t.assigneeId)}
                      showAssignee={user.role !== "REP"}
                      onToggle={() => toggle(t)}
                      onReschedule={(at) => run(() => repo.updateTask(t.id, { dueAt: at.toISOString() }), "Task rescheduled")}
                      onEdit={() => taskForm.openEdit(t)}
                      now={now}
                    />
                ))}
              </ul>
            ) : (
              <p className="rounded-md border border-dashed border-zinc-300 px-3 py-4 text-sm text-zinc-500 dark:border-zinc-700">
                No open tasks.{" "}
                <button type="button" onClick={() => taskForm.openCreate({ lead })} className="font-medium text-indigo-600 hover:underline dark:text-indigo-300">
                  Plan a follow-up
                </button>
              </p>
            )}
          </section>
          <section aria-labelledby="ws-apps">
            <h3 id="ws-apps" className="mb-2 text-sm font-semibold">
              Applications <span className="font-normal text-zinc-500">({d?.opportunities.length ?? 0})</span>
            </h3>
            {d && d.opportunities.length > 0 ? (
              <ApplicationsPanel
                lead={lead}
                opportunities={d.opportunities}
                stages={[...d.oppStages].sort((a, b) => a.order - b.order)}
                programs={new Map(d.programs.map((p) => [p.id, p]))}
                users={userMap}
                compact
              />
            ) : (
              <p className="rounded-md border border-dashed border-zinc-300 px-3 py-4 text-sm text-zinc-500 dark:border-zinc-700">No applications yet.</p>
            )}
          </section>
        </div>

        <section aria-labelledby="ws-recent">
          <div className="mb-2 flex items-baseline justify-between">
            <h3 id="ws-recent" className="text-sm font-semibold">
              Recent activity
            </h3>
            {d && d.activities.length > RECENT && (
              <Link href={leadHref(lead.id)} className="text-xs font-medium text-indigo-600 hover:underline dark:text-indigo-300">
                All {d.activities.length}
              </Link>
            )}
          </div>
          {d ? (
            d.activities.length ? (
              <Timeline activities={d.activities.slice(0, RECENT)} users={userMap} />
            ) : (
              <p className="text-sm text-zinc-500">Nothing logged yet. Start with a call.</p>
            )
          ) : (
            <div className="h-24 animate-pulse rounded bg-zinc-100 dark:bg-zinc-800" />
          )}
        </section>
      </div>
    </section>
  );
}
