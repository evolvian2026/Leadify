"use client";

import Link from "next/link";
import { Pencil } from "lucide-react";
import { TASK_TYPE_LABELS } from "@/components/lead/task-meta";
import { leadHref } from "@/components/shell/global-search";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/input";
import type { Lead, Task, User } from "@/lib/types";
import { cn, dueLabel, formatDateTime } from "@/lib/utils";
import { RescheduleMenu } from "./reschedule-menu";

export interface TaskRowProps {
  task: Task;
  lead: Lead | undefined;
  assignee: User | undefined;
  showAssignee: boolean;
  selected?: boolean;
  onSelect?: () => void;
  onToggle: () => void;
  onReschedule: (at: Date) => void;
  onEdit: () => void;
  now: Date;
}

export function TaskRow({ task: t, lead, assignee, showAssignee, selected, onSelect, onToggle, onReschedule, onEdit, now }: TaskRowProps) {
  const done = t.status === "DONE";
  const overdue = !done && new Date(t.dueAt) < now;
  return (
    <li className={cn("flex items-start gap-3 px-3 py-3", selected && "bg-indigo-50/60 dark:bg-indigo-500/5")}>
      {onSelect && <Checkbox className="mt-0.5" checked={!!selected} onChange={onSelect} aria-label={`Select task: ${t.title}`} />}
      <button
        type="button"
        role="checkbox"
        aria-checked={done}
        onClick={onToggle}
        aria-label={`${done ? "Reopen" : "Complete"} task: ${t.title}`}
        title={done ? "Reopen" : "Mark as done"}
        className={cn(
          "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border",
          done ? "border-emerald-500 bg-emerald-500 text-white" : "border-zinc-300 hover:border-emerald-500 dark:border-zinc-600",
        )}
      >
        {done && (
          <svg viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden>
            <path d="M2.5 6.5l2.2 2.2 4.8-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </button>
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm font-medium", done && "text-zinc-500 line-through")}>
          {t.title}
          {lead && (
            <>
              <span className="font-normal text-zinc-400"> · </span>
              <Link href={leadHref(lead.id)} className="font-normal text-indigo-600 hover:underline dark:text-indigo-300">
                {lead.firstName} {lead.lastName}
              </Link>
            </>
          )}
        </p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
          <span>{TASK_TYPE_LABELS[t.type]}</span>
          <span aria-hidden>·</span>
          {done ? (
            <span>Done {t.completedAt ? formatDateTime(t.completedAt) : ""}</span>
          ) : (
            <span className={overdue ? "font-medium text-red-600 dark:text-red-400" : ""}>
              {dueLabel(t.dueAt, now)} · {formatDateTime(t.dueAt)}
            </span>
          )}
          {showAssignee && (
            <>
              <span aria-hidden>·</span>
              <span>{assignee?.name ?? "—"}</span>
            </>
          )}
        </p>
      </div>
      {!done && t.priority === "HIGH" && <Badge tone="danger">High</Badge>}
      {!done && t.priority === "LOW" && <Badge>Low</Badge>}
      <div className="flex shrink-0 items-center gap-0.5">
        {!done && <RescheduleMenu compact label={`Reschedule ${t.title}`} onPick={onReschedule} />}
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Edit task: ${t.title}`}
          title="Edit"
          className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          <Pencil className="h-4 w-4" />
        </button>
      </div>
    </li>
  );
}
