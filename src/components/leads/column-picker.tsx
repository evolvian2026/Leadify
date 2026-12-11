"use client";

import { Columns3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/input";
import { Popover } from "@/components/ui/popover";
import type { Column } from "./columns";

/** Choose which columns the grid shows. Order follows the column definitions. */
export function ColumnPicker({
  columns,
  value,
  onChange,
  onReset,
}: {
  columns: Column[];
  value: string[];
  onChange: (cols: string[]) => void;
  onReset: () => void;
}) {
  const shown = new Set(value);
  const toggle = (id: string) => {
    const next = new Set(shown);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(columns.map((c) => c.id).filter((c) => next.has(c)));
  };
  return (
    <Popover
      className="w-56"
      trigger={(open, toggleOpen) => (
        <Button variant="secondary" size="sm" onClick={toggleOpen} aria-expanded={open}>
          <Columns3 className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">Columns</span>
        </Button>
      )}
    >
      {() => (
        <div>
          <p className="px-2 pt-1 pb-1 text-xs font-medium text-zinc-500">Show columns</p>
          <label className="flex items-center gap-2 px-2 py-1.5 text-sm text-zinc-400">
            <Checkbox checked disabled /> Name
          </label>
          <div className="max-h-80 overflow-y-auto">
          {columns.map((c) => (
            <label key={c.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800">
              <Checkbox checked={shown.has(c.id)} onChange={() => toggle(c.id)} />
              {c.label}
            </label>
          ))}
          </div>
          <div className="mt-1 border-t border-zinc-100 pt-1 dark:border-zinc-800">
            <button
              type="button"
              onClick={onReset}
              className="w-full rounded-md px-2 py-1.5 text-left text-sm text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Reset to view’s columns
            </button>
          </div>
        </div>
      )}
    </Popover>
  );
}
