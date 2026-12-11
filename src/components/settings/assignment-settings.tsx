"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useSignedIn } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { errorMessage, useToast } from "@/components/ui/toast";
import { pickCounsellor, ROUTING_FIELD_LABELS, teamCounsellors } from "@/lib/assignment";
import { ProgramLevel, QUALIFICATIONS, ROUTING_FIELDS, type AssignmentSettings as Assignment, type RoutingRule, type Team } from "@/lib/types";
import { cn, formatNumber } from "@/lib/utils";

const LEVEL_LABELS: Record<string, string> = { UG: "Undergraduate", PG: "Postgraduate", DIPLOMA: "Diploma", CERTIFICATE: "Certificate" };
const SKIP_LABELS = { inactive: "inactive", paused: "paused", full: "at limit" } as const;
const control = "h-8 rounded-md border border-zinc-200 bg-white px-2 text-sm dark:border-zinc-700 dark:bg-zinc-900";

export function AssignmentSettings({
  teams,
  assignment,
  openCounts,
  unassigned,
  sources,
}: {
  sources: string[];
  teams: Team[];
  assignment: Assignment;
  openCounts: Map<string, number>;
  /** Unassigned open leads, for "assign now". */
  unassigned: string[];
}) {
  const { repo, users } = useSignedIn();
  const VALUES: Record<RoutingRule["field"], readonly string[]> = { programLevel: ProgramLevel.options, qualification: QUALIFICATIONS, source: sources };
  const toast = useToast();
  const [draft, setDraft] = useState(() => structuredClone(assignment));
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const dirty = JSON.stringify({ ...draft, lastAssigned: null, pausedUserIds: null }) !== JSON.stringify({ ...assignment, lastAssigned: null, pausedUserIds: null });
  const set = (patch: Partial<Assignment>) => setDraft((d) => ({ ...d, ...patch }));
  const setRule = (i: number, patch: Partial<RoutingRule>) => set({ rules: draft.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const move = (i: number, by: number) => {
    const rules = [...draft.rules];
    const [r] = rules.splice(i, 1);
    rules.splice(i + by, 0, r);
    set({ rules });
  };

  const save = async () => {
    setSaving(true);
    try {
      const { enabled, method, rules, defaultTeamId } = draft;
      await repo.updateAssignmentSettings({ enabled, method, rules, defaultTeamId });
      toast("Assignment settings saved");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setSaving(false);
    }
  };

  const runNow = async () => {
    setRunning(true);
    try {
      const res = await repo.autoAssign(unassigned);
      const left = res.skipped.length;
      toast(`Assigned ${formatNumber(res.assigned.length)} ${res.assigned.length === 1 ? "lead" : "leads"}${left ? ` · ${formatNumber(left)} left unassigned (${res.skipped[0].reason.toLowerCase()})` : ""}`, res.assigned.length ? "success" : "error");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="space-y-4 p-4">
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-0.5 h-4 w-4 accent-indigo-600" checked={draft.enabled} onChange={(e) => set({ enabled: e.target.checked })} />
          <span>
            <span className="block text-sm font-medium">Assign new leads automatically</span>
            <span className="block text-xs text-zinc-500">
              New enquiries and imported leads without an owner go to a counsellor straight away. Counsellors who are inactive, paused or at
              their lead limit are skipped. Managers&apos; new leads stay in their own team.
            </span>
          </span>
        </label>

        <fieldset>
          <legend className="mb-2 text-sm font-medium">How to choose the counsellor</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {(
              [
                ["ROUND_ROBIN", "Round robin", "Take turns, so everyone gets the same number of new leads."],
                ["LEAST_LOADED", "Least loaded", "Whoever has the fewest open leads gets the next one."],
              ] as const
            ).map(([id, label, help]) => (
              <label
                key={id}
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-md border p-3",
                  draft.method === id ? "border-indigo-500 bg-indigo-50/60 dark:bg-indigo-500/10" : "border-zinc-200 dark:border-zinc-700",
                )}
              >
                <input type="radio" name="method" className="mt-0.5 accent-indigo-600" checked={draft.method === id} onChange={() => set({ method: id })} />
                <span>
                  <span className="block text-sm font-medium">{label}</span>
                  <span className="block text-xs text-zinc-500">{help}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>
      </Card>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">Routing rules</h2>
        <p className="mb-3 text-xs text-zinc-500">The first rule that matches picks the team. Leads that match no rule go to the default team.</p>
        <ol className="space-y-2">
          {draft.rules.map((r, i) => (
            <li key={r.id} className="flex flex-wrap items-center gap-2 rounded-md border border-zinc-200 p-2 text-sm dark:border-zinc-700">
              <span className="w-6 text-center text-xs text-zinc-400 tabular-nums">{i + 1}</span>
              <span className="text-zinc-500">If</span>
              <select
                aria-label={`Rule ${i + 1} field`}
                className={control}
                value={r.field}
                onChange={(e) => {
                  const field = e.target.value as RoutingRule["field"];
                  setRule(i, { field, value: VALUES[field][0] });
                }}
              >
                {ROUTING_FIELDS.map((f) => (
                  <option key={f} value={f}>
                    {ROUTING_FIELD_LABELS[f]}
                  </option>
                ))}
              </select>
              <span className="text-zinc-500">is</span>
              <select aria-label={`Rule ${i + 1} value`} className={control} value={r.value} onChange={(e) => setRule(i, { value: e.target.value })}>
                {VALUES[r.field].map((v) => (
                  <option key={v} value={v}>
                    {r.field === "programLevel" ? LEVEL_LABELS[v] : v}
                  </option>
                ))}
              </select>
              <span className="text-zinc-500">send to</span>
              <select aria-label={`Rule ${i + 1} team`} className={control} value={r.teamId} onChange={(e) => setRule(i, { teamId: e.target.value })}>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
              <span className="ml-auto flex gap-0.5">
                <Button variant="ghost" size="icon" className="h-7 w-7" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move rule ${i + 1} up`}>
                  <ArrowUp className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" className="h-7 w-7" disabled={i === draft.rules.length - 1} onClick={() => move(i, 1)} aria-label={`Move rule ${i + 1} down`}>
                  <ArrowDown className="h-4 w-4" />
                </Button>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-red-600" onClick={() => set({ rules: draft.rules.filter((_, j) => j !== i) })} aria-label={`Remove rule ${i + 1}`}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => set({ rules: [...draft.rules, { id: `rule_${Date.now().toString(36)}`, field: "source", value: sources[0], teamId: teams[0].id }] })}
          >
            <Plus className="h-4 w-4" aria-hidden /> Add rule
          </Button>
          <label className="flex items-center gap-2 text-sm">
            <span className="text-zinc-500">Otherwise send to</span>
            <select aria-label="Default team" className={control} value={draft.defaultTeamId} onChange={(e) => set({ defaultTeamId: e.target.value })}>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </label>
        </div>
      </Card>

      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-2 bg-zinc-50/90 px-1 py-2 backdrop-blur dark:bg-zinc-950/90">
        {dirty && <span className="mr-auto text-xs text-amber-700 dark:text-amber-300">Unsaved changes</span>}
        <Button variant="secondary" size="sm" disabled={!dirty || saving} onClick={() => setDraft(structuredClone(assignment))}>
          Discard
        </Button>
        <Button size="sm" disabled={!dirty || saving} onClick={save}>
          {saving ? "Saving…" : "Save assignment settings"}
        </Button>
      </div>

      <Card className="p-4">
        <h2 className="text-sm font-semibold">Who&apos;s next</h2>
        <p className="mb-3 text-xs text-zinc-500">Based on the saved settings and each counsellor&apos;s current open leads.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {teams.map((t) => {
            const next = pickCounsellor(t.id, users, openCounts, assignment);
            const reps = teamCounsellors(t.id, users, openCounts, assignment);
            return (
              <div key={t.id} className="rounded-md border border-zinc-200 p-3 text-sm dark:border-zinc-700">
                <p className="font-medium">{t.name}</p>
                <p className={cn("text-xs", next ? "text-zinc-500" : "font-medium text-red-600 dark:text-red-400")}>
                  {next ? `Next lead goes to ${next.name}` : "Nobody can take new leads right now"}
                </p>
                <ul className="mt-2 flex flex-wrap gap-1">
                  {reps.map((c) => (
                    <li
                      key={c.user.id}
                      className={cn(
                        "rounded-full px-2 py-0.5 text-xs",
                        c.user.id === next?.id
                          ? "bg-indigo-600 text-white"
                          : c.skip
                            ? "bg-zinc-100 text-zinc-400 line-through dark:bg-zinc-800"
                            : "bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200",
                      )}
                      title={c.skip ? `Skipped: ${SKIP_LABELS[c.skip]}` : `${c.open} open leads`}
                    >
                      {c.user.name.split(" ")[0]}
                      {c.skip && <span className="sr-only"> (skipped: {SKIP_LABELS[c.skip]})</span>}
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-zinc-100 pt-3 dark:border-zinc-800">
          <p className="text-sm text-zinc-600 dark:text-zinc-400">
            {formatNumber(unassigned.length)} open {unassigned.length === 1 ? "lead is" : "leads are"} unassigned.
          </p>
          <Button variant="secondary" size="sm" disabled={!unassigned.length || running || dirty} onClick={runNow} title={dirty ? "Save your changes first" : undefined}>
            {running ? "Assigning…" : "Assign them now"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
