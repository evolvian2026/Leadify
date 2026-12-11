"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarClock, Pencil } from "lucide-react";
import { leadHref } from "@/components/shell/global-search";
import { Avatar } from "@/components/ui/avatar";
import { formatInrShort, isPastClose, totalsByStage } from "@/lib/pipeline";
import type { Lead, Opportunity, OpportunityStage, Program, User } from "@/lib/types";
import { cn, formatDate, formatInr } from "@/lib/utils";
import { StageMenu } from "./stage-menu";

const CLOSED_LIMIT = 25;
const OPEN_LIMIT = 60;

export interface BoardProps {
  stages: OpportunityStage[];
  opps: Opportunity[];
  leads: Map<string, Lead>;
  programs: Map<string, Program>;
  users: Map<string, User>;
  onMove: (opp: Opportunity, stageId: string) => void;
  onEdit: (opp: Opportunity) => void;
  now: Date;
}

/** Kanban board: one column per stage; drag a card (or use its menu) to move it. */
export function PipelineBoard({ stages, opps, leads, programs, users, onMove, onEdit, now }: BoardProps) {
  const [dragId, setDragId] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [limits, setLimits] = useState<Record<string, number>>({});
  const totals = totalsByStage(opps, stages);
  const byStage = new Map(stages.map((s) => [s.id, [] as Opportunity[]]));
  for (const o of opps) byStage.get(o.stageId)?.push(o);
  // Open columns: soonest decision first. Closed columns: most recently closed first.
  for (const s of stages) {
    byStage.get(s.id)!.sort((a, b) =>
      s.type === "OPEN" ? a.expectedCloseDate.localeCompare(b.expectedCloseDate) : b.updatedAt.localeCompare(a.updatedAt),
    );
  }
  const dragged = dragId ? opps.find((o) => o.id === dragId) : undefined;

  return (
    <div className="relative -mx-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0" role="region" aria-label="Applications board" tabIndex={0}>
      <div className="flex min-w-max gap-3">
        {stages.map((stage) => {
          const list = byStage.get(stage.id)!;
          const t = totals.get(stage.id)!;
          const limit = limits[stage.id] ?? (stage.type === "OPEN" ? OPEN_LIMIT : CLOSED_LIMIT);
          const isOver = over === stage.id && dragged && dragged.stageId !== stage.id;
          return (
            <section
              key={stage.id}
              aria-labelledby={`col-${stage.id}`}
              onDragOver={(e) => {
                if (!dragId) return;
                e.preventDefault();
                e.dataTransfer.dropEffect = "move";
                if (over !== stage.id) setOver(stage.id);
              }}
              onDragLeave={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === stage.id ? null : o));
              }}
              onDrop={(e) => {
                e.preventDefault();
                const id = e.dataTransfer.getData("text/opp-id") || dragId;
                const opp = opps.find((o) => o.id === id);
                setOver(null);
                setDragId(null);
                if (opp && opp.stageId !== stage.id) onMove(opp, stage.id);
              }}
              className={cn(
                "flex w-72 shrink-0 flex-col rounded-lg border bg-zinc-50 transition-colors dark:bg-zinc-900/50",
                isOver ? "border-indigo-500 bg-indigo-50/60 dark:bg-indigo-500/10" : "border-zinc-200 dark:border-zinc-800",
              )}
            >
              <header
                className={cn(
                  "rounded-t-lg border-t-4 px-3 pt-2 pb-2",
                  stage.type === "WON" ? "border-t-emerald-500" : stage.type === "LOST" ? "border-t-red-500" : "border-t-indigo-500",
                )}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h2 id={`col-${stage.id}`} className="text-sm font-semibold">
                    {stage.name}
                  </h2>
                  <span className="text-xs text-zinc-500 tabular-nums">{t.count}</span>
                </div>
                <p className="mt-0.5 text-xs text-zinc-500 tabular-nums">
                  <span title={formatInr(t.value)}>{formatInrShort(t.value)}</span>
                  {stage.type === "OPEN" && (
                    <>
                      {" "}
                      · weighted <span title={formatInr(t.weighted)}>{formatInrShort(t.weighted)}</span> · {stage.probability}%
                    </>
                  )}
                </p>
              </header>
              <ul className="flex max-h-[calc(100vh-22rem)] min-h-24 flex-col gap-2 overflow-y-auto px-2 pb-2">
                {list.length === 0 && <li className="rounded-md border border-dashed border-zinc-300 px-3 py-6 text-center text-xs text-zinc-400 dark:border-zinc-700">Drop here</li>}
                {list.slice(0, limit).map((o) => {
                  const lead = leads.get(o.leadId);
                  const name = lead ? `${lead.firstName} ${lead.lastName}` : "Student";
                  const owner = users.get(o.ownerId);
                  const late = isPastClose(o, stage, now);
                  return (
                    <li
                      key={o.id}
                      draggable
                      onDragStart={(e) => {
                        e.dataTransfer.setData("text/opp-id", o.id);
                        e.dataTransfer.effectAllowed = "move";
                        setDragId(o.id);
                      }}
                      onDragEnd={() => {
                        setDragId(null);
                        setOver(null);
                      }}
                      className={cn(
                        "cursor-grab rounded-md border border-zinc-200 bg-white p-2.5 text-sm shadow-xs active:cursor-grabbing dark:border-zinc-800 dark:bg-zinc-900",
                        dragId === o.id && "opacity-50",
                      )}
                    >
                      <div className="flex items-start gap-1">
                        <div className="min-w-0 flex-1">
                          {lead ? (
                            <Link href={leadHref(lead.id)} className="block truncate font-medium hover:text-indigo-600 hover:underline dark:hover:text-indigo-300">
                              {name}
                            </Link>
                          ) : (
                            <span className="block truncate font-medium">{name}</span>
                          )}
                          <p className="truncate text-xs text-zinc-500">{programs.get(o.programId)?.name ?? "Programme"}</p>
                        </div>
                        <StageMenu stages={stages} current={o.stageId} onPick={(s) => onMove(o, s)} label={`Move ${name}'s application`} />
                        <button
                          type="button"
                          onClick={() => onEdit(o)}
                          aria-label={`Edit ${name}'s application`}
                          title="Edit"
                          className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium tabular-nums">
                          {formatInr(o.value)}
                          {stage.type === "OPEN" && <span className="ml-1 font-normal text-zinc-500">· {o.probability}%</span>}
                        </span>
                        {owner && (
                          <span title={owner.name}>
                            <Avatar name={owner.name} className="h-6 w-6 text-[10px]" />
                          </span>
                        )}
                      </div>
                      {stage.type === "OPEN" ? (
                        <p className={cn("mt-1 flex items-center gap-1 text-xs", late ? "font-medium text-red-600 dark:text-red-400" : "text-zinc-500")}>
                          <CalendarClock className="h-3.5 w-3.5" aria-hidden />
                          {late ? "Decision overdue · " : "Decision by "}
                          {formatDate(o.expectedCloseDate)}
                        </p>
                      ) : (
                        <p className="mt-1 text-xs text-zinc-500">
                          {stage.type === "LOST" && o.lostReason ? <span className="text-red-600 dark:text-red-400">{o.lostReason} · </span> : null}
                          {formatDate(o.updatedAt)}
                        </p>
                      )}
                    </li>
                  );
                })}
                {list.length > limit && (
                  <li>
                    <button
                      type="button"
                      onClick={() => setLimits((l) => ({ ...l, [stage.id]: limit + 50 }))}
                      className="w-full rounded-md py-1.5 text-xs font-medium text-indigo-600 hover:bg-white dark:text-indigo-300 dark:hover:bg-zinc-900"
                    >
                      Show more ({list.length - limit} left)
                    </button>
                  </li>
                )}
              </ul>
            </section>
          );
        })}
      </div>
    </div>
  );
}
