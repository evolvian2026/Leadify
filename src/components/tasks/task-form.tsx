"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { PRIORITY_LABELS, TASK_TYPE_LABELS } from "@/components/lead/task-meta";
import { useSession } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { errorMessage, useToast } from "@/components/ui/toast";
import { assignableUsers } from "@/lib/auth/permissions";
import { addDays } from "@/lib/tasks";
import { TaskInput, type Lead, type Task } from "@/lib/types";
import { fromLocalInput, toLocalInput } from "@/lib/utils";
import { LeadPicker } from "./lead-picker";

type Open = { mode: "create"; lead?: Lead | null; dueAt?: Date } | { mode: "edit"; task: Task };
type Ctx = { openCreate: (opts?: { lead?: Lead | null; dueAt?: Date }) => void; openEdit: (task: Task) => void };
const TaskFormCtx = createContext<Ctx | null>(null);

export function useTaskForm() {
  const ctx = useContext(TaskFormCtx);
  if (!ctx) throw new Error("useTaskForm must be used inside TaskFormProvider");
  return ctx;
}

/** Hosts the create/edit task dialog so the top bar, Tasks page and calendar can open it. */
export function TaskFormProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: Open | null; key: number }>({ open: null, key: 0 });
  const openCreate = useCallback((opts: { lead?: Lead | null; dueAt?: Date } = {}) => setState((s) => ({ open: { mode: "create", ...opts }, key: s.key + 1 })), []);
  const openEdit = useCallback((task: Task) => setState((s) => ({ open: { mode: "edit", task }, key: s.key + 1 })), []);
  return (
    <TaskFormCtx.Provider value={{ openCreate, openEdit }}>
      {children}
      {state.open && <TaskFormDialog key={state.key} open={state.open} onClose={() => setState((s) => ({ ...s, open: null }))} />}
    </TaskFormCtx.Provider>
  );
}

const defaultDue = () => {
  const d = addDays(new Date(), 1);
  d.setHours(10, 0, 0, 0);
  return d;
};

function TaskFormDialog({ open, onClose }: { open: Open; onClose: () => void }) {
  const session = useSession();
  const toast = useToast();
  const editing = open.mode === "edit" ? open.task : null;
  const [lead, setLead] = useState<Lead | null>(open.mode === "create" ? (open.lead ?? null) : null);
  const [title, setTitle] = useState(editing?.title ?? "");
  const [type, setType] = useState<Task["type"]>(editing?.type ?? "CALL");
  const [due, setDue] = useState(toLocalInput(editing ? new Date(editing.dueAt) : open.mode === "create" && open.dueAt ? open.dueAt : defaultDue()));
  const [priority, setPriority] = useState<Task["priority"]>(editing?.priority ?? "MEDIUM");
  const [assigneeId, setAssigneeId] = useState(editing?.assigneeId ?? (session.status === "signedIn" ? session.user.id : ""));
  const [errors, setErrors] = useState<{ leadId?: string; title?: string; dueAt?: string }>({});
  const [saving, setSaving] = useState(false);

  const repo = session.status === "signedIn" ? session.repo : null;
  const user = session.status === "signedIn" ? session.user : null;

  // When editing, show which student the task is for.
  useEffect(() => {
    if (editing && repo) repo.getLead(editing.leadId).then(setLead);
  }, [editing, repo]);

  if (!repo || !user) return null;
  const assignees = assignableUsers(user, session.users);
  const current = editing ? session.users.find((u) => u.id === editing.assigneeId) : undefined;
  if (current && !assignees.some((u) => u.id === current.id)) assignees.unshift(current);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = {
      leadId: lead?.id ?? "",
      title,
      type,
      dueAt: fromLocalInput(due),
      priority,
      assigneeId: assignees.length ? assigneeId : undefined,
    };
    const parsed = TaskInput.safeParse(raw);
    const next: typeof errors = {};
    if (!raw.leadId) next.leadId = "Choose a student";
    if (!parsed.success) for (const i of parsed.error.issues) next[i.path[0] as keyof typeof errors] ??= i.message;
    if (Object.keys(next).length || !parsed.success) return setErrors(next);
    setSaving(true);
    try {
      if (editing) {
        const { leadId: _leadId, ...patch } = parsed.data;
        void _leadId;
        await repo.updateTask(editing.id, patch);
        toast("Task updated");
      } else {
        await repo.createTask(parsed.data);
        toast("Task added");
      }
      onClose();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={editing ? "Edit task" : "New task"}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="task-form" disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Add task"}
          </Button>
        </>
      }
    >
      <form id="task-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="Student" required error={errors.leadId} className="sm:col-span-2">
          {(p) =>
            editing ? (
              <Input id={p.id} value={lead ? `${lead.firstName} ${lead.lastName}` : "…"} disabled />
            ) : (
              <LeadPicker
                repo={repo}
                id={p.id}
                invalid={!!errors.leadId}
                value={lead}
                onChange={(l) => {
                  setLead(l);
                  setErrors((er) => ({ ...er, leadId: undefined }));
                }}
              />
            )
          }
        </Field>
        <Field label="Task" required error={errors.title} className="sm:col-span-2">
          {(p) => (
            <Input
              {...p}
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
        {assignees.length > 0 && (
          <Field label="Assign to">
            {(p) => (
              <Select {...p} value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
                {assignees.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.id === user.id ? " (you)" : ""}
                    {u.active ? "" : " (inactive)"}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </form>
    </Dialog>
  );
}
