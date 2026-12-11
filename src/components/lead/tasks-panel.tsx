"use client";

import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { errorMessage, useToast } from "@/components/ui/toast";
import type { ScopedRepository } from "@/lib/data";
import { TaskInput, type Task, type User } from "@/lib/types";
import { cn, dueLabel, formatDateTime, fromLocalInput, toLocalInput } from "@/lib/utils";
import { PRIORITY_LABELS, TASK_TYPE_LABELS } from "./task-meta";

export interface TasksHandle {
  start: () => void;
}

const tomorrowAt10 = () => {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(10, 0, 0, 0);
  return toLocalInput(d);
};

/** Open and completed tasks on a lead, with a form to add one. */
export const TasksPanel = forwardRef<
  TasksHandle,
  { repo: ScopedRepository; leadId: string; tasks: Task[]; users: Map<string, User>; assignees: User[]; me: User }
>(function TasksPanel({ repo, leadId, tasks, users, assignees, me }, ref) {
  const toast = useToast();
  const titleRef = useRef<HTMLInputElement>(null);
  const [title, setTitle] = useState("");
  const [type, setType] = useState<Task["type"]>("CALL");
  const [due, setDue] = useState(tomorrowAt10);
  const [priority, setPriority] = useState<Task["priority"]>("MEDIUM");
  const [assigneeId, setAssigneeId] = useState(me.id);
  const [errors, setErrors] = useState<{ title?: string; dueAt?: string }>({});
  const [showDone, setShowDone] = useState(false);
  const [saving, setSaving] = useState(false);

  useImperativeHandle(ref, () => ({
    start: () =>
      requestAnimationFrame(() => {
        titleRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
        titleRef.current?.focus();
      }),
  }));

  const now = new Date();
  const open = tasks.filter((t) => t.status === "OPEN").sort((a, b) => a.dueAt.localeCompare(b.dueAt));
  const done = tasks.filter((t) => t.status === "DONE").sort((a, b) => (b.completedAt ?? "").localeCompare(a.completedAt ?? ""));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = { leadId, title, type, dueAt: fromLocalInput(due), priority, assigneeId: assignees.length ? assigneeId : undefined };
    const parsed = TaskInput.safeParse(raw);
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const i of parsed.error.issues) next[i.path[0] as keyof typeof errors] ??= i.message;
      return setErrors(next);
    }
    setSaving(true);
    try {
      await repo.createTask(parsed.data);
      toast("Task added");
      setTitle("");
      setDue(tomorrowAt10());
      setErrors({});
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (t: Task) => {
    const completing = t.status === "OPEN"; // read before the update, which may change `t` in place
    try {
      await repo.setTaskStatus(t.id, completing ? "DONE" : "OPEN");
      toast(completing ? "Task completed" : "Task reopened");
    } catch (err) {
      toast(errorMessage(err), "error");
    }
  };

  const row = (t: Task) => {
    const overdue = t.status === "OPEN" && new Date(t.dueAt) < now;
    return (
      <li key={t.id} className="flex items-start gap-3 py-3">
        <Checkbox
          className="mt-0.5"
          checked={t.status === "DONE"}
          onChange={() => toggle(t)}
          aria-label={`${t.status === "DONE" ? "Reopen" : "Complete"} task: ${t.title}`}
        />
        <div className="min-w-0 flex-1">
          <p className={cn("text-sm font-medium", t.status === "DONE" && "text-zinc-500 line-through")}>{t.title}</p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-500">
            <span>{TASK_TYPE_LABELS[t.type]}</span>
            <span>·</span>
            {t.status === "DONE" ? (
              <span>Completed {t.completedAt ? formatDateTime(t.completedAt) : ""}</span>
            ) : (
              <span className={overdue ? "font-medium text-red-600 dark:text-red-400" : ""} title={formatDateTime(t.dueAt)}>
                {dueLabel(t.dueAt, now)} · {formatDateTime(t.dueAt)}
              </span>
            )}
            <span>·</span>
            <span>{users.get(t.assigneeId)?.name ?? "—"}</span>
          </p>
        </div>
        {t.status === "OPEN" && t.priority === "HIGH" && <Badge tone="danger">High</Badge>}
      </li>
    );
  };

  return (
    <div className="space-y-4">
      <form onSubmit={submit} noValidate className="grid gap-3 rounded-lg border border-zinc-200 p-3 sm:grid-cols-2 dark:border-zinc-800">
        <Field label="Task" required error={errors.title} className="sm:col-span-2">
          {(p) => (
            <Input
              {...p}
              ref={titleRef}
              value={title}
              maxLength={120}
              placeholder="e.g. Call to confirm counselling slot"
              onChange={(e) => {
                setTitle(e.target.value);
                setErrors((er) => ({ ...er, title: undefined }));
              }}
            />
          )}
        </Field>
        <Field label="Type">
          {(p) => (
            <Select {...p} value={type} onChange={(e) => setType(e.target.value as Task["type"])}>
              {Object.entries(TASK_TYPE_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Due" required error={errors.dueAt}>
          {(p) => (
            <Input
              {...p}
              type="datetime-local"
              value={due}
              onChange={(e) => {
                setDue(e.target.value);
                setErrors((er) => ({ ...er, dueAt: undefined }));
              }}
            />
          )}
        </Field>
        <Field label="Priority">
          {(p) => (
            <Select {...p} value={priority} onChange={(e) => setPriority(e.target.value as Task["priority"])}>
              {Object.entries(PRIORITY_LABELS).map(([v, l]) => (
                <option key={v} value={v}>
                  {l}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {assignees.length > 0 ? (
          <Field label="Assign to">
            {(p) => (
              <Select {...p} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                {assignees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.id === me.id ? " (you)" : ""}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        ) : (
          <div />
        )}
        <div className="flex justify-end sm:col-span-2">
          <Button type="submit" disabled={saving}>
            {saving ? "Adding…" : "Add task"}
          </Button>
        </div>
      </form>

      <div>
        <h3 className="text-sm font-semibold">Open ({open.length})</h3>
        {open.length ? (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">{open.map(row)}</ul>
        ) : (
          <p className="py-4 text-sm text-zinc-500">No open tasks.</p>
        )}
      </div>
      {done.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowDone((s) => !s)} aria-expanded={showDone} className="text-sm font-semibold text-zinc-600 hover:underline dark:text-zinc-300">
            {showDone ? "Hide" : "Show"} completed ({done.length})
          </button>
          {showDone && <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">{done.map(row)}</ul>}
        </div>
      )}
    </div>
  );
});
