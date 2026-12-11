"use client";

import { useState } from "react";
import { useSignedIn } from "@/components/session-provider";
import { Card } from "@/components/ui/card";
import { errorMessage, useToast } from "@/components/ui/toast";
import type { Reassign } from "@/lib/data/repository";
import { cn } from "@/lib/utils";
import { AddButton, control, move, RemovedRow, RowActions, SaveBar } from "./editor-parts";

interface Row {
  key: string;
  from: string | null;
  name: string;
}

const toRows = (sources: string[]): Row[] => sources.map((s) => ({ key: s, from: s, name: s }));

/** Lead sources: rename (carried over to leads, rules and scoring), add, reorder and remove. */
export function SourcesSettings({ sources, counts }: { sources: string[]; counts: Map<string, number> }) {
  const { repo } = useSignedIn();
  const toast = useToast();
  const saved = toRows(sources);
  const [rows, setRows] = useState(saved);
  const [reassign, setReassign] = useState<Reassign>({});
  const [saving, setSaving] = useState(false);
  const removed = sources.filter((s) => !rows.some((r) => r.from === s));
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);

  const names = rows.map((r) => r.name.trim().toLowerCase());
  const keptNames = rows.map((r) => r.name.trim()).filter(Boolean);
  const unplaced = removed.filter((s) => (counts.get(s) ?? 0) > 0 && !keptNames.includes(reassign[s] ?? ""));
  const problem = !rows.length
    ? "Keep at least one source"
    : rows.some((r) => !r.name.trim())
      ? "Every source needs a name"
      : new Set(names).size !== names.length
        ? "Two sources have the same name"
        : unplaced.length
          ? `Choose where the leads from ${unplaced.join(", ")} go`
          : null;

  const save = async () => {
    setSaving(true);
    try {
      const kept = Object.fromEntries(removed.filter((s) => reassign[s]).map((s) => [s, reassign[s]]));
      await repo.updateSources(
        rows.map((r) => ({ from: r.from, name: r.name })),
        kept,
      );
      toast("Lead sources saved");
      setReassign({});
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card>
        <div className="border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">Lead sources</h2>
          <p className="text-xs text-zinc-500">
            Where enquiries come from, in the order pickers show them. Renaming a source renames it on its leads, routing rules and scoring.
          </p>
        </div>
        <ol className="divide-y divide-zinc-100 dark:divide-zinc-800" aria-label="Sources">
          {rows.map((r, i) => (
            <li key={r.key} className="flex flex-wrap items-center gap-2 px-4 py-2">
              <input
                aria-label={`Source ${i + 1} name`}
                aria-invalid={!r.name.trim() || undefined}
                className={cn(control, "min-w-0 flex-1 sm:max-w-xs")}
                value={r.name}
                maxLength={60}
                onChange={(e) => setRows((rs) => rs.map((x) => (x.key === r.key ? { ...x, name: e.target.value } : x)))}
              />
              {r.from && r.from !== r.name.trim() && <span className="text-xs text-zinc-500">was {r.from}</span>}
              <span className="w-20 text-right text-xs text-zinc-500 tabular-nums">{r.from ? `${(counts.get(r.from) ?? 0).toLocaleString("en-IN")} leads` : "New"}</span>
              <RowActions
                label={r.name || "source"}
                index={i}
                count={rows.length}
                onMove={(by) => setRows(move(rows, i, by))}
                onRemove={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                removeDisabled={rows.length === 1}
              />
            </li>
          ))}
        </ol>
        <div className="border-t border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <AddButton onClick={() => setRows([...rows, { key: `new_${Date.now().toString(36)}_${rows.length}`, from: null, name: "" }])}>Add source</AddButton>
        </div>
      </Card>

      {removed.length > 0 && (
        <Card>
          <h3 className="border-b border-zinc-100 px-4 py-2 text-sm font-semibold dark:border-zinc-800">Removing</h3>
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {removed.map((s) => (
              <RemovedRow
                key={s}
                name={s}
                count={counts.get(s) ?? 0}
                noun="leads"
                options={keptNames.map((n) => ({ value: n, label: n }))}
                value={reassign[s] ?? ""}
                onChange={(v) => setReassign((m) => ({ ...m, [s]: v }))}
                onRestore={() => setRows((rs) => [...rs, { key: s, from: s, name: s }])}
              />
            ))}
          </ul>
        </Card>
      )}

      <SaveBar
        dirty={dirty}
        saving={saving}
        error={dirty ? problem : null}
        onSave={save}
        onDiscard={() => {
          setRows(saved);
          setReassign({});
        }}
        label="Save sources"
      />
    </div>
  );
}
