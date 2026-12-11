"use client";

import { ArrowRightLeft, Check } from "lucide-react";
import { Popover } from "@/components/ui/popover";
import type { OpportunityStage } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Keyboard-friendly alternative to dragging: pick the stage to move to. */
export function StageMenu({
  stages,
  current,
  onPick,
  label,
  align = "end",
}: {
  stages: OpportunityStage[];
  current: string;
  onPick: (stageId: string) => void;
  label: string;
  align?: "start" | "end";
}) {
  return (
    <Popover
      className="w-56"
      align={align}
      trigger={(open, toggle) => (
        <button
          type="button"
          onClick={toggle}
          aria-expanded={open}
          aria-haspopup="menu"
          aria-label={label}
          title="Move to stage"
          className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          <ArrowRightLeft className="h-4 w-4" />
        </button>
      )}
    >
      {(close) => (
        <div role="menu" aria-label="Move to stage">
          <p className="px-2 pt-1 pb-1 text-xs font-medium text-zinc-500">Move to</p>
          {stages.map((s) => (
            <button
              key={s.id}
              type="button"
              role="menuitemradio"
              aria-checked={s.id === current}
              onClick={() => {
                close();
                if (s.id !== current) onPick(s.id);
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-zinc-100 dark:hover:bg-zinc-800",
                s.type === "WON" && "text-emerald-700 dark:text-emerald-300",
                s.type === "LOST" && "text-red-600 dark:text-red-400",
              )}
            >
              <span className="w-4">{s.id === current && <Check className="h-4 w-4" aria-hidden />}</span>
              <span className="flex-1">{s.name}</span>
              <span className="text-xs text-zinc-400 tabular-nums">{s.probability}%</span>
            </button>
          ))}
        </div>
      )}
    </Popover>
  );
}
