"use client";

import { forwardRef, useImperativeHandle, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage, useToast } from "@/components/ui/toast";
import type { ScopedRepository } from "@/lib/data";
import { ActivityInput, CALL_OUTCOMES, LOGGABLE_ACTIVITY_TYPES } from "@/lib/types";
import { cn, fromLocalInput, toLocalInput } from "@/lib/utils";
import { ACTIVITY_META } from "./activity-meta";

export type LoggableType = (typeof LOGGABLE_ACTIVITY_TYPES)[number];

export interface ComposerHandle {
  start: (type: LoggableType) => void;
}

const PLACEHOLDER: Record<LoggableType, string> = {
  CALL: "What did you discuss? (optional)",
  EMAIL: "What was the email about?",
  MEETING: "Counselling session, campus visit, parent meeting…",
  NOTE: "Write a note about this student",
};

/** Log a call, email, meeting or note against a lead. */
export const ActivityComposer = forwardRef<ComposerHandle, { repo: ScopedRepository; leadId: string }>(function ActivityComposer({ repo, leadId }, ref) {
  const toast = useToast();
  const notesRef = useRef<HTMLTextAreaElement>(null);
  const [type, setType] = useState<LoggableType>("CALL");
  const [notes, setNotes] = useState("");
  const [outcome, setOutcome] = useState("");
  const [when, setWhen] = useState("");
  const [errors, setErrors] = useState<{ notes?: string; outcome?: string; at?: string }>({});
  const [saving, setSaving] = useState(false);

  useImperativeHandle(ref, () => ({
    start: (t) => {
      setType(t);
      setErrors({});
      requestAnimationFrame(() => {
        notesRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
        notesRef.current?.focus();
      });
    },
  }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const at = when ? fromLocalInput(when) : undefined;
    if (at && new Date(at).getTime() > Date.now() + 60_000) return setErrors({ at: "Can’t be in the future" });
    const raw = { type, notes, outcome: type === "CALL" ? outcome || null : null, at };
    const parsed = ActivityInput.safeParse(raw);
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const i of parsed.error.issues) next[i.path[0] as keyof typeof errors] ??= i.message;
      return setErrors(next);
    }
    setSaving(true);
    try {
      await repo.logActivity(leadId, parsed.data);
      toast(`${ACTIVITY_META[type].label} logged`);
      setNotes("");
      setOutcome("");
      setWhen("");
      setErrors({});
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="rounded-lg border border-zinc-200 p-3 dark:border-zinc-800">
      <div role="radiogroup" aria-label="Activity type" className="mb-3 flex flex-wrap gap-1">
        {LOGGABLE_ACTIVITY_TYPES.map((t) => {
          const { label, icon: Icon } = ACTIVITY_META[t];
          return (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={type === t}
              onClick={() => {
                setType(t);
                setErrors({});
              }}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-sm font-medium",
                type === t
                  ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200"
                  : "text-zinc-600 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
              )}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {t === "CALL" ? "Log call" : t === "NOTE" ? "Add note" : `Log ${label.toLowerCase()}`}
            </button>
          );
        })}
      </div>

      <div className="space-y-3">
        {type === "CALL" && (
          <Field label="Outcome" required error={errors.outcome}>
            {(p) => (
              <Select {...p} value={outcome} onChange={(e) => setOutcome(e.target.value)} className="sm:max-w-xs">
                <option value="">Choose…</option>
                {CALL_OUTCOMES.map((o) => (
                  <option key={o}>{o}</option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label={type === "CALL" ? "Notes" : "Details"} required={type !== "CALL"} error={errors.notes}>
          {(p) => (
            <Textarea
              {...p}
              ref={notesRef}
              value={notes}
              maxLength={2000}
              onChange={(e) => {
                setNotes(e.target.value);
                setErrors((er) => ({ ...er, notes: undefined }));
              }}
              placeholder={PLACEHOLDER[type]}
            />
          )}
        </Field>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <Field label="When" hint={when ? undefined : "Leave empty for now"} error={errors.at}>
            {(p) => (
              <Input
                {...p}
                type="datetime-local"
                value={when}
                max={toLocalInput(new Date())}
                onChange={(e) => {
                  setWhen(e.target.value);
                  setErrors((er) => ({ ...er, at: undefined }));
                }}
                className="w-56"
              />
            )}
          </Field>
          <Button type="submit" disabled={saving}>
            {saving ? "Saving…" : "Save"}
          </Button>
        </div>
      </div>
    </form>
  );
});
