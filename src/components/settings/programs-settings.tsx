"use client";

import { useState } from "react";
import { useSignedIn } from "@/components/session-provider";
import { Card } from "@/components/ui/card";
import { errorMessage, useToast } from "@/components/ui/toast";
import { ProgramLevel, type Program } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AddButton, control, RowActions, SaveBar } from "./editor-parts";

const LEVEL_LABELS: Record<Program["level"], string> = { UG: "Undergraduate", PG: "Postgraduate", DIPLOMA: "Diploma", CERTIFICATE: "Certificate" };

interface Row {
  key: string;
  id: string | null;
  name: string;
  level: Program["level"];
  fee: string;
}

const toRows = (programs: Program[]): Row[] => programs.map((p) => ({ key: p.id, id: p.id, name: p.name, level: p.level, fee: String(p.fee) }));

/** Programmes with level and fee. Programmes that leads or applications use can't be removed. */
export function ProgramsSettings({ programs, usage }: { programs: Program[]; usage: Map<string, { leads: number; apps: number }> }) {
  const { repo } = useSignedIn();
  const toast = useToast();
  const saved = toRows(programs);
  const [rows, setRows] = useState(saved);
  const [saving, setSaving] = useState(false);
  const dirty = JSON.stringify(rows) !== JSON.stringify(saved);

  const names = rows.map((r) => r.name.trim().toLowerCase());
  const badFee = (r: Row) => !/^\d+$/.test(r.fee.replace(/,/g, "")) || Number(r.fee.replace(/,/g, "")) > 100_000_000;
  const problem = rows.some((r) => !r.name.trim())
    ? "Every programme needs a name"
    : new Set(names).size !== names.length
      ? "Two programmes have the same name"
      : rows.some(badFee)
        ? "Fees must be whole rupees"
        : null;

  const setRow = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const save = async () => {
    setSaving(true);
    try {
      await repo.updatePrograms(rows.map((r) => ({ id: r.id, name: r.name, level: r.level, fee: Number(r.fee.replace(/,/g, "")) })));
      toast("Programmes saved");
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card className="relative overflow-x-auto">
        <div className="border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">Programmes</h2>
          <p className="text-xs text-zinc-500">The fee is the default value of a new application. Programmes in use can&apos;t be removed.</p>
        </div>
        <table className="w-full min-w-[40rem] text-sm">
          <caption className="sr-only">Programmes</caption>
          <thead className="text-left text-xs text-zinc-500">
            <tr>
              <th scope="col" className="px-4 py-2 font-medium">Name</th>
              <th scope="col" className="px-2 py-2 font-medium">Level</th>
              <th scope="col" className="px-2 py-2 font-medium">Fee (₹)</th>
              <th scope="col" className="px-2 py-2 text-right font-medium">In use</th>
              <th scope="col" className="px-4 py-2">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {rows.map((r, i) => {
              const use = r.id ? usage.get(r.id) : undefined;
              const used = !!use && use.leads + use.apps > 0;
              return (
                <tr key={r.key}>
                  <td className="px-4 py-2">
                    <input
                      aria-label={`Programme ${i + 1} name`}
                      aria-invalid={!r.name.trim() || undefined}
                      className={cn(control, "w-full")}
                      value={r.name}
                      maxLength={80}
                      onChange={(e) => setRow(r.key, { name: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2">
                    <select aria-label={`Programme ${i + 1} level`} className={control} value={r.level} onChange={(e) => setRow(r.key, { level: e.target.value as Program["level"] })}>
                      {ProgramLevel.options.map((l) => (
                        <option key={l} value={l}>
                          {LEVEL_LABELS[l]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-2 py-2">
                    <input
                      inputMode="numeric"
                      aria-label={`Programme ${i + 1} fee`}
                      aria-invalid={badFee(r) || undefined}
                      className={cn(control, "w-32 text-right tabular-nums")}
                      value={r.fee}
                      onChange={(e) => setRow(r.key, { fee: e.target.value })}
                    />
                  </td>
                  <td className="px-2 py-2 text-right text-xs whitespace-nowrap text-zinc-500 tabular-nums">
                    {use ? `${use.leads} leads · ${use.apps} applications` : "New"}
                  </td>
                  <td className="px-4 py-2">
                    <RowActions
                      label={r.name || "programme"}
                      index={i}
                      count={rows.length}
                      onRemove={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}
                      removeDisabled={used}
                      removeHint={used ? "In use: leads or applications refer to it" : undefined}
                    />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="border-t border-zinc-100 px-4 py-3 dark:border-zinc-800">
          <AddButton onClick={() => setRows([...rows, { key: `new_${Date.now().toString(36)}`, id: null, name: "", level: "UG", fee: "0" }])}>Add programme</AddButton>
        </div>
      </Card>
      <SaveBar dirty={dirty} saving={saving} error={dirty ? problem : null} onSave={save} onDiscard={() => setRows(saved)} label="Save programmes" />
    </div>
  );
}
