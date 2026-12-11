"use client";

import { useState, type DragEvent } from "react";
import { Plus } from "lucide-react";
import type { Lead, Task } from "@/lib/types";
import { addDays, monthGrid, sameDay, startOfWeek } from "@/lib/tasks";
import { cn, formatTime } from "@/lib/utils";

export type CalendarMode = "month" | "week";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const MAX_PER_DAY = { month: 3, week: 12 };

/**
 * Month or week calendar of tasks. Open tasks can be dragged to another day
 * (keeping their time); keyboard users reschedule from the day's list instead.
 */
export function TaskCalendar({
  mode,
  anchor,
  tasks,
  leads,
  selectedDay,
  onSelectDay,
  onMove,
  onAdd,
  now,
}: {
  mode: CalendarMode;
  anchor: Date;
  tasks: Task[];
  leads: Map<string, Lead>;
  selectedDay: Date | null;
  onSelectDay: (d: Date) => void;
  onMove: (task: Task, day: Date) => void;
  onAdd: (day: Date) => void;
  now: Date;
}) {
  const [dragOver, setDragOver] = useState<string | null>(null);
  const days = mode === "month" ? monthGrid(anchor) : Array.from({ length: 7 }, (_, i) => addDays(startOfWeek(anchor), i));
  const byDay = new Map<string, Task[]>();
  for (const t of [...tasks].sort((a, b) => a.dueAt.localeCompare(b.dueAt))) {
    const d = new Date(t.dueAt);
    const key = d.toDateString();
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key)!.push(t);
  }

  const drop = (e: DragEvent, day: Date) => {
    e.preventDefault();
    setDragOver(null);
    const task = tasks.find((t) => t.id === e.dataTransfer.getData("text/task-id"));
    if (task && !sameDay(new Date(task.dueAt), day)) onMove(task, day);
  };

  return (
    <div className="relative overflow-x-auto">
      <div className="grid min-w-[44rem] grid-cols-7 border-t border-l border-zinc-200 dark:border-zinc-800" role="grid" aria-label="Task calendar">
        {WEEKDAYS.map((w) => (
          <div key={w} role="columnheader" className="border-r border-b border-zinc-200 bg-zinc-50 px-2 py-1.5 text-xs font-medium text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60">
            {w}
          </div>
        ))}
        {days.map((day) => {
          const key = day.toDateString();
          const list = byDay.get(key) ?? [];
          const inMonth = mode === "week" || day.getMonth() === anchor.getMonth();
          const isToday = sameDay(day, now);
          const isSelected = selectedDay && sameDay(day, selectedDay);
          const max = MAX_PER_DAY[mode];
          const overdueCount = list.filter((t) => t.status === "OPEN" && new Date(t.dueAt) < now).length;
          return (
            <div
              key={key}
              role="gridcell"
              aria-selected={!!isSelected}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(key);
              }}
              onDragLeave={() => setDragOver((k) => (k === key ? null : k))}
              onDrop={(e) => drop(e, day)}
              className={cn(
                "group relative border-r border-b border-zinc-200 p-1.5 dark:border-zinc-800",
                mode === "month" ? "min-h-28" : "min-h-72",
                !inMonth && "bg-zinc-50/70 dark:bg-zinc-900/40",
                isSelected && "ring-2 ring-indigo-500 ring-inset",
                dragOver === key && "bg-indigo-50 dark:bg-indigo-500/10",
              )}
            >
              <div className="mb-1 flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => onSelectDay(day)}
                  aria-label={`${day.toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "long" })}: ${list.length} tasks${overdueCount ? `, ${overdueCount} overdue` : ""}`}
                  className={cn(
                    "flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-xs font-medium",
                    isToday ? "bg-indigo-600 text-white" : inMonth ? "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800" : "text-zinc-400",
                  )}
                >
                  {day.getDate()}
                </button>
                <button
                  type="button"
                  onClick={() => onAdd(day)}
                  aria-label={`Add task on ${day.toLocaleDateString("en-IN", { day: "numeric", month: "long" })}`}
                  className="rounded p-0.5 text-zinc-400 opacity-0 group-hover:opacity-100 hover:bg-zinc-100 hover:text-zinc-700 focus:opacity-100 dark:hover:bg-zinc-800"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
              </div>
              <ul className="space-y-0.5">
                {list.slice(0, max).map((t) => {
                  const done = t.status === "DONE";
                  const overdue = !done && new Date(t.dueAt) < now;
                  const lead = leads.get(t.leadId);
                  return (
                    <li key={t.id}>
                      <button
                        type="button"
                        draggable={!done}
                        onDragStart={(e) => {
                          e.dataTransfer.setData("text/task-id", t.id);
                          e.dataTransfer.effectAllowed = "move";
                        }}
                        onClick={() => onSelectDay(day)}
                        title={`${formatTime(t.dueAt)} ${t.title}${lead ? ` · ${lead.firstName} ${lead.lastName}` : ""}`}
                        className={cn(
                          "block w-full truncate rounded px-1.5 py-0.5 text-left text-xs",
                          done
                            ? "text-zinc-400 line-through"
                            : overdue
                              ? "cursor-grab bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300"
                              : "cursor-grab bg-indigo-50 text-indigo-800 dark:bg-indigo-500/10 dark:text-indigo-200",
                        )}
                      >
                        <span className="tabular-nums opacity-70">{formatTime(t.dueAt)}</span> {t.title}
                        {mode === "week" && lead && <span className="block truncate opacity-70">{lead.firstName} {lead.lastName}</span>}
                      </button>
                    </li>
                  );
                })}
              </ul>
              {list.length > max && (
                <button type="button" onClick={() => onSelectDay(day)} className="mt-0.5 px-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
                  +{list.length - max} more
                </button>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
