"use client";

import { ArrowDown, ArrowUp, Plus, Trash2, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const control =
  "h-8 rounded-md border border-zinc-200 bg-white px-2 text-sm aria-invalid:border-red-500 dark:border-zinc-700 dark:bg-zinc-900 disabled:text-zinc-500 disabled:bg-zinc-50 dark:disabled:bg-zinc-800";

/** Sticky Save / Discard bar for draft-then-save editors. */
export function SaveBar({
  dirty,
  saving,
  onSave,
  onDiscard,
  label,
  error,
}: {
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  onDiscard: () => void;
  label: string;
  error?: string | null;
}) {
  return (
    <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-2 bg-zinc-50/90 px-1 py-2 backdrop-blur dark:bg-zinc-950/90">
      {error ? (
        <span role="alert" className="mr-auto text-xs text-red-600 dark:text-red-400">
          {error}
        </span>
      ) : (
        dirty && <span className="mr-auto text-xs text-amber-700 dark:text-amber-300">Unsaved changes</span>
      )}
      <Button variant="secondary" size="sm" disabled={!dirty || saving} onClick={onDiscard}>
        Discard
      </Button>
      <Button size="sm" disabled={!dirty || saving || !!error} onClick={onSave}>
        {saving ? "Saving…" : label}
      </Button>
    </div>
  );
}

/** Up, down and remove (or restore) buttons for a row in an ordered list. */
export function RowActions({
  label,
  index,
  count,
  onMove,
  onRemove,
  removeDisabled,
  removeHint,
  movable = true,
}: {
  label: string;
  index: number;
  count: number;
  onMove?: (by: number) => void;
  onRemove?: () => void;
  removeDisabled?: boolean;
  removeHint?: string;
  movable?: boolean;
}) {
  return (
    <span className="ml-auto flex shrink-0 gap-0.5">
      {onMove && movable && (
        <>
          <Button variant="ghost" size="icon" className="h-7 w-7" disabled={index === 0} onClick={() => onMove(-1)} aria-label={`Move ${label} up`}>
            <ArrowUp className="h-4 w-4" />
          </Button>
          <Button variant="ghost" size="icon" className="h-7 w-7" disabled={index === count - 1} onClick={() => onMove(1)} aria-label={`Move ${label} down`}>
            <ArrowDown className="h-4 w-4" />
          </Button>
        </>
      )}
      {onRemove && (
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-red-600 disabled:text-zinc-300 dark:disabled:text-zinc-600"
          disabled={removeDisabled}
          onClick={onRemove}
          aria-label={`Remove ${label}`}
          title={removeHint ?? `Remove ${label}`}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      )}
    </span>
  );
}

export function AddButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <Button variant="secondary" size="sm" onClick={onClick}>
      <Plus className="h-4 w-4" aria-hidden /> {children}
    </Button>
  );
}

/** A removed item that still has records: pick where they go, or undo the removal. */
export function RemovedRow({
  name,
  count,
  noun,
  options,
  value,
  onChange,
  onRestore,
}: {
  name: string;
  count: number;
  noun: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (v: string) => void;
  onRestore: () => void;
}) {
  return (
    <li className={cn("flex flex-wrap items-center gap-2 px-4 py-2 text-sm", !value && "bg-amber-50/60 dark:bg-amber-500/5")}>
      <span className="line-through decoration-zinc-400">{name}</span>
      {count > 0 ? (
        <label className="flex items-center gap-2 text-zinc-600 dark:text-zinc-400">
          Move its {count.toLocaleString("en-IN")} {noun} to
          <select aria-label={`Where the ${noun} in ${name} go`} aria-invalid={!value || undefined} className={control} value={value} onChange={(e) => onChange(e.target.value)}>
            <option value="">Choose…</option>
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <span className="text-zinc-500">Nothing uses it</span>
      )}
      <Button variant="ghost" size="sm" className="ml-auto" onClick={onRestore}>
        <Undo2 className="h-4 w-4" aria-hidden /> Keep
      </Button>
    </li>
  );
}

export function move<T>(list: T[], i: number, by: number): T[] {
  const next = [...list];
  const [x] = next.splice(i, 1);
  next.splice(i + by, 0, x);
  return next;
}
