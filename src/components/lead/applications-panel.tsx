"use client";

import { Pencil, Plus } from "lucide-react";
import { useApplicationForm } from "@/components/applications/application-form";
import { StageMenu } from "@/components/applications/stage-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { isPastClose } from "@/lib/pipeline";
import type { Lead, Opportunity, OpportunityStage, Program, User } from "@/lib/types";
import { cn, formatDate, formatInr } from "@/lib/utils";

/** Applications (opportunities) for a lead: start one, move it through stages, edit it. */
export function ApplicationsPanel({
  lead,
  opportunities,
  stages,
  programs,
  users,
  compact,
}: {
  /** Hide the New application button (the host shows its own). */
  compact?: boolean;
  lead: Lead;
  opportunities: Opportunity[];
  stages: OpportunityStage[];
  programs: Map<string, Program>;
  users: Map<string, User>;
}) {
  const { openCreate, openEdit, move } = useApplicationForm();
  const stageMap = new Map(stages.map((s) => [s.id, s]));
  const sorted = [...opportunities].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const now = new Date();
  return (
    <div>
      {!compact && (
        <div className="flex justify-end pb-2">
          <Button variant="secondary" size="sm" onClick={() => openCreate({ lead })}>
            <Plus className="h-4 w-4" aria-hidden /> New application
          </Button>
        </div>
      )}
      {!sorted.length ? (
        <p className="py-6 text-center text-sm text-zinc-500">No applications yet.</p>
      ) : (
        <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {sorted.map((o) => {
            const s = stageMap.get(o.stageId);
            const name = programs.get(o.programId)?.name ?? "Programme";
            const late = isPastClose(o, s, now);
            return (
              <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
                <div className="min-w-0">
                  <p className="font-medium">{name}</p>
                  <p className="mt-0.5 text-xs text-zinc-500">
                    {users.get(o.ownerId)?.name} · started {formatDate(o.createdAt)}
                    {s?.type === "OPEN" && (
                      <span className={cn(late && "font-medium text-red-600 dark:text-red-400")}>
                        {" "}
                        · {late ? "decision overdue since" : "decision by"} {formatDate(o.expectedCloseDate)}
                      </span>
                    )}
                  </p>
                  {o.lostReason && <p className="mt-1 text-xs text-red-600 dark:text-red-400">Lost: {o.lostReason}</p>}
                </div>
                <div className="flex items-start gap-2">
                  <div className="text-right">
                    <Badge tone={s?.type === "WON" ? "success" : s?.type === "LOST" ? "danger" : "brand"}>{s?.name}</Badge>
                    <p className="mt-1 text-xs text-zinc-500 tabular-nums">
                      {formatInr(o.value)} · {o.probability}%
                    </p>
                  </div>
                  <StageMenu stages={stages} current={o.stageId} onPick={(st) => move(o, st)} label={`Move ${name} application`} />
                  <button
                    type="button"
                    onClick={() => openEdit(o)}
                    aria-label={`Edit ${name} application`}
                    title="Edit"
                    className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
