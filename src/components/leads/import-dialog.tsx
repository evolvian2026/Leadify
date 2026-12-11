"use client";

import { useMemo, useState } from "react";
import { FileUp, TriangleAlert } from "lucide-react";
import { useSignedIn } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Select } from "@/components/ui/input";
import { errorMessage, useToast } from "@/components/ui/toast";
import { assignableUsers } from "@/lib/auth/permissions";
import { downloadCsv, parseCsv, toCsv } from "@/lib/csv";
import {
  autoMap,
  IMPORT_FIELDS,
  importTemplateCsvRows,
  MAX_IMPORT_ROWS,
  rowsToInputs,
  type ColumnMapping,
  type ImportError,
  type ImportField,
  type ImportRow,
} from "@/lib/lead-csv";
import { fieldColumnId } from "@/lib/custom-fields";
import type { CustomField, Program, Stage } from "@/lib/types";
import { formatNumber } from "@/lib/utils";

type Step =
  | { kind: "upload" }
  | { kind: "map"; fileName: string; headers: string[]; rows: string[][]; mapping: ColumnMapping }
  | { kind: "review"; fileName: string; valid: ImportRow[]; errors: ImportError[] }
  | { kind: "done"; imported: number; errors: ImportError[] };

const MAX_BYTES = 5 * 1024 * 1024;

export function ImportDialog({ open, onClose, refs }: { open: boolean; onClose: () => void; refs: { stages: Stage[]; programs: Program[]; sources: string[]; fields: CustomField[] } }) {
  const { repo, user, users } = useSignedIn();
  const toast = useToast();
  const [step, setStep] = useState<Step>({ kind: "upload" });
  const [fileError, setFileError] = useState<string>();
  const [defaultOwner, setDefaultOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const owners = useMemo(() => assignableUsers(user, users), [user, users]);

  const close = () => {
    setStep({ kind: "upload" });
    setFileError(undefined);
    onClose();
  };

  const readFile = async (file: File) => {
    setFileError(undefined);
    if (file.size > MAX_BYTES) return setFileError("The file is larger than 5 MB.");
    const text = await file.text();
    const all = parseCsv(text);
    if (all.length < 2) return setFileError("The file needs a header row and at least one data row.");
    const [headers, ...rows] = all;
    if (rows.length > MAX_IMPORT_ROWS) return setFileError(`Import up to ${formatNumber(MAX_IMPORT_ROWS)} rows at a time.`);
    setStep({ kind: "map", fileName: file.name, headers, rows, mapping: autoMap(headers, refs.fields) });
  };

  const review = async () => {
    if (step.kind !== "map") return;
    const { valid, errors } = rowsToInputs(step.rows, step.mapping, { programs: refs.programs, stages: refs.stages, users, sources: refs.sources, fields: refs.fields });

    // Duplicates: against existing leads, and within the file itself.
    const allowedOwners = new Set(owners.map((u) => u.id));
    const seen = new Map<string, number>();
    const unique: ImportRow[] = [];
    for (const row of valid) {
      const email = typeof row.input.email === "string" ? row.input.email.trim().toLowerCase() : "";
      const phone = typeof row.input.phone === "string" ? row.input.phone.replace(/\D/g, "").slice(-10) : "";
      const keys = [email && `e:${email}`, phone.length === 10 && `p:${phone}`].filter(Boolean) as string[];
      if (row.input.ownerId && !allowedOwners.has(row.input.ownerId)) {
        const name = users.find((u) => u.id === row.input.ownerId)?.name ?? "This owner";
        errors.push({ line: row.line, message: `${name} can't be given leads by you (inactive or outside your team)` });
        continue;
      }
      const earlier = keys.map((k) => seen.get(k)).find((x) => x !== undefined);
      if (earlier !== undefined) {
        errors.push({ line: row.line, message: `Duplicate of line ${earlier} in this file` });
        continue;
      }
      const existing = await repo.findDuplicates({ email: row.input.email, phone: row.input.phone });
      if (existing.length) {
        const d = existing[0];
        errors.push({ line: row.line, message: `Already exists: ${d.name} (same ${d.matchedOn.join(" and ")})` });
        continue;
      }
      keys.forEach((k) => seen.set(k, row.line));
      unique.push({ ...row, input: { ...row.input, ownerId: row.input.ownerId ?? (defaultOwner || null) } });
    }
    errors.sort((a, b) => a.line - b.line);
    setStep({ kind: "review", fileName: step.fileName, valid: unique, errors });
  };

  const runImport = async () => {
    if (step.kind !== "review") return;
    setBusy(true);
    try {
      const created = await repo.importLeads(step.valid.map((r) => r.input));
      toast(`${formatNumber(created.length)} ${created.length === 1 ? "lead" : "leads"} imported`);
      setStep({ kind: "done", imported: created.length, errors: step.errors });
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setBusy(false);
    }
  };

  const errorReport = (errors: ImportError[]) =>
    downloadCsv("lead-import-errors.csv", toCsv([["Line", "Problem"], ...errors.map((e) => [e.line, e.message])]));

  const mappedFields = step.kind === "map" ? new Set(step.mapping.filter(Boolean)) : new Set();
  const hasName = mappedFields.has("firstName") || mappedFields.has("fullName");
  const hasContact = mappedFields.has("email") || mappedFields.has("phone");

  return (
    <Dialog
      open={open}
      onClose={close}
      size={step.kind === "map" ? "xl" : "lg"}
      title="Import leads from CSV"
      description={
        step.kind === "upload"
          ? "Up to 5,000 rows. The first row must be column headers."
          : step.kind === "map"
            ? `${step.fileName}: ${formatNumber(step.rows.length)} rows. Check which field each column holds.`
            : step.kind === "review"
              ? step.fileName
              : undefined
      }
      footer={
        step.kind === "map" ? (
          <>
            <Button variant="secondary" onClick={() => setStep({ kind: "upload" })}>
              Back
            </Button>
            <Button onClick={review} disabled={!hasName || !hasContact}>
              Check rows
            </Button>
          </>
        ) : step.kind === "review" ? (
          <>
            <Button variant="secondary" onClick={() => setStep({ kind: "upload" })}>
              Start over
            </Button>
            <Button onClick={runImport} disabled={busy || step.valid.length === 0}>
              {busy ? "Importing…" : `Import ${formatNumber(step.valid.length)} ${step.valid.length === 1 ? "lead" : "leads"}`}
            </Button>
          </>
        ) : step.kind === "done" ? (
          <Button onClick={close}>Done</Button>
        ) : (
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
        )
      }
    >
      {step.kind === "upload" && (
        <div className="space-y-4">
          <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed border-zinc-200 px-4 py-10 text-center hover:border-indigo-400 dark:border-zinc-700">
            <FileUp className="h-8 w-8 text-zinc-400" aria-hidden />
            <span className="text-sm font-medium">Choose a CSV file</span>
            <span className="text-xs text-zinc-500">Exported from Excel, Google Sheets or another CRM</span>
            <input
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readFile(f);
                e.target.value = "";
              }}
            />
          </label>
          {fileError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {fileError}
            </p>
          )}
          <p className="text-sm text-zinc-500">
            Not sure of the format?{" "}
            <button
              type="button"
              onClick={() => downloadCsv("leadify-import-template.csv", toCsv(importTemplateCsvRows()))}
              className="font-medium text-indigo-600 hover:underline dark:text-indigo-300"
            >
              Download a template
            </button>
            .
          </p>
        </div>
      )}

      {step.kind === "map" && (
        <div className="space-y-4">
          <div className="relative overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
            <table className="w-full text-sm">
              <thead className="bg-zinc-50 text-left text-xs text-zinc-500 dark:bg-zinc-800/50">
                <tr>
                  <th className="px-3 py-2 font-medium">Column in file</th>
                  <th className="px-3 py-2 font-medium">Example</th>
                  <th className="px-3 py-2 font-medium">Import as</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                {step.headers.map((h, i) => (
                  <tr key={i}>
                    <td className="px-3 py-2 font-medium">{h || <span className="text-zinc-400">(no header)</span>}</td>
                    <td className="max-w-48 truncate px-3 py-2 text-zinc-500">{step.rows.find((r) => r[i])?.[i] ?? ""}</td>
                    <td className="px-3 py-2">
                      <Select
                        aria-label={`Field for column ${h}`}
                        value={step.mapping[i]}
                        onChange={(e) => {
                          const mapping = [...step.mapping];
                          const f = e.target.value as ColumnMapping[number];
                          if (f) mapping.forEach((m, j) => m === f && (mapping[j] = "")); // a field maps from one column
                          mapping[i] = f;
                          setStep({ ...step, mapping });
                        }}
                        className="h-8"
                      >
                        <option value="">Don’t import</option>
                        {(Object.keys(IMPORT_FIELDS) as ImportField[]).map((f) => (
                          <option key={f} value={f}>
                            {IMPORT_FIELDS[f]}
                          </option>
                        ))}
                        {refs.fields.length > 0 && (
                          <optgroup label="Custom fields">
                            {refs.fields.map((f) => (
                              <option key={f.id} value={fieldColumnId(f.id)}>
                                {f.label}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </Select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(!hasName || !hasContact) && (
            <p className="text-sm text-amber-700 dark:text-amber-300">Map a name column and an email or phone column to continue.</p>
          )}
          {owners.length > 0 && (
            <Field label="Assign imported leads to" hint="Used when a row has no owner email. If automatic assignment is switched off, these leads stay unassigned.">
              {(p) => (
                <Select {...p} value={defaultOwner} onChange={(e) => setDefaultOwner(e.target.value)} className="sm:max-w-xs">
                  <option value="">Use automatic assignment</option>
                  {owners.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          )}
        </div>
      )}

      {step.kind === "review" && (
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-emerald-50 p-4 dark:bg-emerald-500/10">
              <p className="text-2xl font-semibold text-emerald-700 tabular-nums dark:text-emerald-300">{formatNumber(step.valid.length)}</p>
              <p className="text-emerald-800 dark:text-emerald-200">ready to import</p>
            </div>
            <div className="rounded-lg bg-zinc-100 p-4 dark:bg-zinc-800">
              <p className="text-2xl font-semibold tabular-nums">{formatNumber(step.errors.length)}</p>
              <p className="text-zinc-600 dark:text-zinc-300">will be skipped</p>
            </div>
          </div>
          {step.errors.length > 0 && <ErrorList errors={step.errors} onDownload={() => errorReport(step.errors)} />}
        </div>
      )}

      {step.kind === "done" && (
        <div className="space-y-4 text-sm">
          <p>
            Imported <strong>{formatNumber(step.imported)}</strong> {step.imported === 1 ? "lead" : "leads"}.
            {step.errors.length > 0 && ` ${formatNumber(step.errors.length)} rows were skipped.`}
          </p>
          {step.errors.length > 0 && <ErrorList errors={step.errors} onDownload={() => errorReport(step.errors)} />}
        </div>
      )}
    </Dialog>
  );
}

function ErrorList({ errors, onDownload }: { errors: ImportError[]; onDownload: () => void }) {
  return (
    <div className="rounded-lg border border-amber-200 dark:border-amber-500/30">
      <div className="flex items-center justify-between gap-2 border-b border-amber-200 px-3 py-2 dark:border-amber-500/30">
        <p className="flex items-center gap-2 font-medium">
          <TriangleAlert className="h-4 w-4 text-amber-600" aria-hidden /> Rows that can’t be imported
        </p>
        <button type="button" onClick={onDownload} className="text-sm font-medium text-indigo-600 hover:underline dark:text-indigo-300">
          Download error report
        </button>
      </div>
      <ul className="max-h-48 divide-y divide-zinc-100 overflow-y-auto dark:divide-zinc-800">
        {errors.slice(0, 50).map((e) => (
          <li key={e.line} className="flex gap-3 px-3 py-1.5">
            <span className="w-16 shrink-0 text-zinc-500">Line {e.line}</span>
            <span>{e.message}</span>
          </li>
        ))}
        {errors.length > 50 && <li className="px-3 py-1.5 text-zinc-500">…and {formatNumber(errors.length - 50)} more in the report</li>}
      </ul>
    </div>
  );
}
