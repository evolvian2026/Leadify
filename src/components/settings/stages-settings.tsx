"use client";

import { useState } from "react";
import { useSignedIn } from "@/components/session-provider";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { errorMessage, useToast } from "@/components/ui/toast";
import type { Reassign } from "@/lib/data/repository";
import type { OpportunityStage, Stage } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AddButton, control, move, RemovedRow, RowActions, SaveBar } from "./editor-parts";

interface Row {
  /** Existing stage id, or a temporary key for a new one. */
  key: string;
  id: string | null;
  name: string;
  type: Stage["type"];
  probability: string;
}

type AnyStage = Stage & { probability?: number };

const toRows = (stages: AnyStage[]): Row[] =>
  stages.map((s) => ({ key: s.id, id: s.id, name: s.name, type: s.type, probability: String(s.probability ?? "") }));

/**
 * Edits lead stages or application stages: rename, add and reorder open stages,
 * remove them (choosing where their records go). Won and Lost stay at the end.
 */
export function StagesSettings({ kind, stages, counts }: { kind: "lead" | "application"; stages: (Stage | OpportunityStage)[]; counts: Map<string, number> }) {
  const { repo } = useSignedIn();
  const toast = useToast();
  const saved = toRows(stages);
  const [rows, setRows] = useState<Row[]>(saved);
  const [reassign, setReassign] = useState<Reassign>({});
  const [saving, setSaving] = useState(false);
  const isApp = kind === "application";
  const noun = isApp ? "applications" : "leads";

  const open = rows.filter((r) => r.type === "OPEN");
  const ends = rows.filter((r) => r.type !== "OPEN");
  const removed = stages.filter((s) => !rows.some((r) => r.id === s.id));
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved) || removed.length > 0;

  const names = rows.map((r) => r.name.trim().toLowerCase());
  const problems: string[] = [];
  if (rows.some((r) => !r.name.trim())) problems.push("Every stage needs a name");
  if (new Set(names).size !== names.length) problems.push("Two stages have the same name");
  if (isApp && open.some((r) => !/^\d+$/.test(r.probability) || +r.probability < 1 || +r.probability > 99)) problems.push("Probabilities must be 1 to 99");
  const unplaced = removed.filter((s) => (counts.get(s.id) ?? 0) > 0 && !reassign[s.id]);
  if (unplaced.length) problems.push(`Choose where the ${noun} in ${unplaced.map((s) => s.name).join(", ")} go`);

  const setRow = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const save = async () => {
    setSaving(true);
    try {
      const drafts = rows.map((r) => ({ id: r.id, name: r.name, ...(isApp && r.type === "OPEN" ? { probability: Number(r.probability) } : {}) }));
      const kept = Object.fromEntries(Object.entries(reassign).filter(([id]) => removed.some((s) => s.id === id)));
      if (isApp) await repo.updateOpportunityStages(drafts, kept);
      else await repo.updateStages(drafts, kept);
      toast(`${isApp ? "Application" : "Lead"} stages saved`);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setSaving(false);
    }
  };

  const targets = rows.filter((r) => r.id).map((r) => ({ value: r.id!, label: r.name }));

  const renderRow = (r: Row, i: number, list: Row[]) => (
    <li key={r.key} className="flex flex-wrap items-center gap-2 px-4 py-2">
      <span className="w-6 text-right text-xs text-zinc-400 tabular-nums">{r.type === "OPEN" ? i + 1 : ""}</span>
      <input
        aria-label={`Stage ${r.type === "OPEN" ? i + 1 : r.type === "WON" ? "won" : "lost"} name`}
        aria-invalid={!r.name.trim() || undefined}
        className={cn(control, "min-w-0 flex-1 sm:max-w-xs")}
        value={r.name}
        maxLength={40}
        onChange={(e) => setRow(r.key, { name: e.target.value })}
      />
      {r.type !== "OPEN" && <Badge tone={r.type === "WON" ? "success" : "danger"}>{r.type === "WON" ? "Won" : "Lost"}</Badge>}
      {isApp && (
        <label className="flex items-center gap-1 text-xs text-zinc-500">
          {r.type === "OPEN" ? (
            <input
              type="number"
              min={1}
              max={99}
              aria-label={`${r.name || "Stage"} probability`}
              className={cn(control, "w-16 text-right tabular-nums")}
              value={r.probability}
              onChange={(e) => setRow(r.key, { probability: e.target.value })}
            />
          ) : (
            <span className="w-16 text-right tabular-nums">{r.type === "WON" ? 100 : 0}</span>
          )}
          % likely
        </label>
      )}
      <span className="w-24 text-right text-xs text-zinc-500 tabular-nums">{r.id ? `${(counts.get(r.id) ?? 0).toLocaleString("en-IN")} ${noun}` : "New"}</span>
      <RowActions
        label={r.name || "stage"}
        index={i}
        count={list.length}
        movable={r.type === "OPEN"}
        onMove={(by) => setRows([...move(open, i, by), ...ends])}
        onRemove={r.type === "OPEN" ? () => setRows((rs) => rs.filter((x) => x.key !== r.key)) : undefined}
        removeDisabled={open.length === 1}
        removeHint={open.length === 1 ? "Keep at least one open stage" : undefined}
      />
    </li>
  );

  return (
    <div className="space-y-4">
      <Card>
        <div className="border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">{isApp ? "Application stages" : "Lead stages"}</h2>
          <p className="text-xs text-zinc-500">
            {isApp
              ? "Open stages in order, each with the chance an application there gets enrolled. Changing a probability updates the applications in that stage."
              : "Open stages in order; new leads start in the first one. Won and lost stages close the lead and can only be renamed."}
          </p>
        </div>
        <ol className="divide-y divide-zinc-100 dark:divide-zinc-800" aria-label="Open stages">
          {open.map((r, i) => renderRow(r, i, open))}
        </ol>
        <div className="border-t border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <AddButton
            onClick={() =>
              setRows([...open, { key: `new_${Date.now().toString(36)}_${rows.length}`, id: null, name: "", type: "OPEN", probability: "50" }, ...ends])
            }
          >
            Add stage
          </AddButton>
        </div>
        <ul className="divide-y divide-zinc-100 border-t border-zinc-100 dark:divide-zinc-800 dark:border-zinc-800" aria-label="Closing stages">
          {ends.map((r, i) => renderRow(r, i, ends))}
        </ul>
      </Card>

      {removed.length > 0 && (
        <Card>
          <h3 className="border-b border-zinc-100 px-4 py-2 text-sm font-semibold dark:border-zinc-800">Removing</h3>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {removed.map((s) => (
              <RemovedRow
                key={s.id}
                name={s.name}
                count={counts.get(s.id) ?? 0}
                noun={noun}
                options={targets}
                value={reassign[s.id] ?? ""}
                onChange={(v) => setReassign((m) => ({ ...m, [s.id]: v }))}
                onRestore={() => setRows((rs) => [...rs.filter((r) => r.type === "OPEN"), ...toRows([s]), ...rs.filter((r) => r.type !== "OPEN")])}
              />
            ))}
          </ul>
        </Card>
      )}

      <SaveBar
        dirty={dirty}
        saving={saving}
        error={dirty ? (problems[0] ?? null) : null}
        onSave={save}
        onDiscard={() => {
          setRows(saved);
          setReassign({});
        }}
        label={`Save ${isApp ? "application" : "lead"} stages`}
      />
    </div>
  );
}
