"use client";

import { useState } from "react";
import { useSignedIn } from "@/components/session-provider";
import { Card } from "@/components/ui/card";
import { errorMessage, useToast } from "@/components/ui/toast";
import { FIELD_TYPE_LABELS } from "@/lib/custom-fields";
import { CUSTOM_FIELD_TYPES, type CustomField } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AddButton, control, move, RowActions, SaveBar } from "./editor-parts";

interface Row {
  key: string;
  id: string | null;
  label: string;
  type: CustomField["type"];
  /** Choices, one per line, as typed. */
  options: string;
  showInGrid: boolean;
}

const toRows = (fields: CustomField[]): Row[] =>
  fields.map((f) => ({ key: f.id, id: f.id, label: f.label, type: f.type, options: f.options.join("\n"), showInGrid: f.showInGrid }));
const choices = (r: Row) => [...new Set(r.options.split("\n").map((o) => o.trim()).filter(Boolean))];

/** Extra lead fields: they show on the lead form and page, in the grid, and in CSV import and export. */
export function CustomFieldsSettings({ fields, counts }: { fields: CustomField[]; counts: Map<string, number> }) {
  const { repo } = useSignedIn();
  const toast = useToast();
  const saved = toRows(fields);
  const [rows, setRows] = useState(saved);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);
  const removed = fields.filter((f) => !rows.some((r) => r.id === f.id));
  const lostValues = removed.reduce((n, f) => n + (counts.get(f.id) ?? 0), 0);

  const labels = rows.map((r) => r.label.trim().toLowerCase());
  const problem = rows.some((r) => !r.label.trim())
    ? "Every field needs a name"
    : new Set(labels).size !== labels.length
      ? "Two fields have the same name"
      : rows.some((r) => r.type === "SELECT" && !choices(r).length)
        ? "List fields need at least one choice"
        : null;

  const setRow = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const save = async () => {
    setSaving(true);
    try {
      await repo.updateCustomFields(rows.map((r) => ({ id: r.id, label: r.label, type: r.type, options: choices(r), showInGrid: r.showInGrid })));
      toast("Custom fields saved");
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
          <h2 className="text-sm font-semibold">Custom lead fields</h2>
          <p className="text-xs text-zinc-500">
            Extra details to record on each lead, such as 12th percentage or hostel needs. They appear on the lead form and page, as grid columns, and in
            CSV import and export. A field&apos;s type can&apos;t change once saved.
          </p>
        </div>
        {rows.length === 0 && <p className="px-4 py-6 text-sm text-zinc-500">No custom fields yet.</p>}
        <ol className="divide-y divide-zinc-100 dark:divide-zinc-800" aria-label="Custom fields">
          {rows.map((r, i) => (
            <li key={r.key} className="flex flex-wrap items-start gap-3 px-4 py-3">
              <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[minmax(10rem,1fr)_12rem]">
                <input
                  aria-label={`Field ${i + 1} name`}
                  aria-invalid={!r.label.trim() || undefined}
                  placeholder="Field name"
                  className={cn(control, "w-full")}
                  value={r.label}
                  maxLength={40}
                  onChange={(e) => setRow(r.key, { label: e.target.value })}
                />
                <select
                  aria-label={`Field ${i + 1} type`}
                  className={control}
                  value={r.type}
                  disabled={!!r.id}
                  title={r.id ? "The type can't change once saved" : undefined}
                  onChange={(e) => setRow(r.key, { type: e.target.value as CustomField["type"] })}
                >
                  {CUSTOM_FIELD_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {FIELD_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
                {r.type === "SELECT" && (
                  <label className="text-xs text-zinc-500 sm:col-span-2">
                    Choices, one per line
                    <textarea
                      aria-label={`Field ${i + 1} choices`}
                      aria-invalid={!choices(r).length || undefined}
                      rows={Math.min(6, Math.max(2, r.options.split("\n").length))}
                      className={cn(control, "mt-1 block h-auto w-full py-1.5 sm:max-w-sm")}
                      value={r.options}
                      onChange={(e) => setRow(r.key, { options: e.target.value })}
                    />
                  </label>
                )}
                <label className="flex items-center gap-2 text-xs text-zinc-600 sm:col-span-2 dark:text-zinc-400">
                  <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={r.showInGrid} onChange={(e) => setRow(r.key, { showInGrid: e.target.checked })} />
                  Add as a column to everyone&apos;s lead grid (they can hide it)
                </label>
              </div>
              <span className="pt-1.5 text-xs text-zinc-500 tabular-nums">{r.id ? `${(counts.get(r.id) ?? 0).toLocaleString("en-IN")} leads filled` : "New"}</span>
              <RowActions label={r.label || "field"} index={i} count={rows.length} onMove={(by) => setRows(move(rows, i, by))} onRemove={() => setRows((rs) => rs.filter((x) => x.key !== r.key))} />
            </li>
          ))}
        </ol>
        <div className="border-t border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <AddButton
            onClick={() => setRows([...rows, { key: `new_${Date.now().toString(36)}_${rows.length}`, id: null, label: "", type: "TEXT", options: "", showInGrid: true }])}
          >
            Add field
          </AddButton>
        </div>
      </Card>
      {removed.length > 0 && (
        <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          Removing {removed.map((f) => f.label).join(", ")} clears {lostValues.toLocaleString("en-IN")} saved {lostValues === 1 ? "value" : "values"}.
        </p>
      )}
      <SaveBar dirty={dirty} saving={saving} error={dirty ? problem : null} onSave={save} onDiscard={() => setRows(saved)} label="Save fields" />
    </div>
  );
}
