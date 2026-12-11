"use client";

import { useState } from "react";
import { CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import { reschedulePresets } from "@/lib/tasks";
import { formatDateTime, fromLocalInput, toLocalInput } from "@/lib/utils";

/** Quick choices plus a custom date and time. Calls `onPick` with the new due date. */
export function RescheduleMenu({ onPick, label = "Reschedule", compact }: { onPick: (at: Date) => void; label?: string; compact?: boolean }) {
  const [custom, setCustom] = useState("");
  return (
    <Popover
      className="w-64"
      trigger={(open, toggle) =>
        compact ? (
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            aria-label={label}
            title={label}
            className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <CalendarClock className="h-4 w-4" />
          </button>
        ) : (
          <Button variant="secondary" size="sm" onClick={toggle} aria-expanded={open}>
            <CalendarClock className="h-4 w-4" aria-hidden /> {label}
          </Button>
        )
      }
    >
      {(close) => (
        <div>
          <p className="px-2 pt-1 pb-1 text-xs font-medium text-zinc-500">Move to</p>
          {reschedulePresets().map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => {
                onPick(p.at);
                close();
              }}
              className="flex w-full items-baseline justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800"
            >
              <span>{p.label}</span>
              <span className="text-xs text-zinc-500">{formatDateTime(p.at.toISOString())}</span>
            </button>
          ))}
          <form
            className="mt-1 flex gap-1 border-t border-zinc-100 p-2 dark:border-zinc-800"
            onSubmit={(e) => {
              e.preventDefault();
              const iso = fromLocalInput(custom);
              if (!iso) return;
              onPick(new Date(iso));
              close();
            }}
          >
            <input
              type="datetime-local"
              aria-label="Custom date and time"
              value={custom}
              min={toLocalInput(new Date())}
              onChange={(e) => setCustom(e.target.value)}
              className="h-8 min-w-0 flex-1 rounded-md border border-zinc-200 bg-white px-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
            />
            <Button type="submit" size="sm" disabled={!custom}>
              Set
            </Button>
          </form>
        </div>
      )}
    </Popover>
  );
}
