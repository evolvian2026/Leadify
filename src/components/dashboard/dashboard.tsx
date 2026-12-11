"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, LayoutGrid, Plus, RotateCcw } from "lucide-react";
import { LoadingBlock } from "@/components/page";
import { useSignedIn } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { MenuItem, Popover } from "@/components/ui/popover";
import { errorMessage, useToast } from "@/components/ui/toast";
import {
  computeDashboard,
  RANGE_LABELS,
  RANGE_PRESETS,
  type DashboardFilters,
  type DashboardInput,
} from "@/lib/dashboard";
import {
  addWidget,
  allowedWidgets,
  defaultLayout,
  filtersKey,
  layoutKey,
  moveWidget,
  normalizeFilters,
  normalizeLayout,
  removeWidget,
  resizeWidget,
  WIDGETS,
  type LayoutItem,
  type WidgetId,
} from "@/lib/dashboard-layout";
import { useAsync } from "@/lib/hooks";
import type { Task } from "@/lib/types";
import { cn } from "@/lib/utils";
import { FilterRow } from "./filter-row";
import { WidgetFrame } from "./widget-frame";
import { widgetContent, type WidgetContent } from "./widgets";

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

/** The home dashboard: one filter row scoping a grid of widgets the user can arrange. */
export function Dashboard({
  editing,
  setEditing,
}: {
  editing: boolean;
  setEditing: (v: boolean) => void;
}) {
  const { user, repo, version } = useSignedIn();
  const toast = useToast();
  const role = user.role;

  // Saved per user in this browser; read after mount so the server render matches.
  const [layout, setLayout] = useState<LayoutItem[] | null>(null);
  const [filters, setFilters] = useState<DashboardFilters | null>(null);
  useEffect(() => {
    setLayout(
      normalizeLayout(read(layoutKey(user.id)) ?? defaultLayout(role), role),
    );
    setFilters(normalizeFilters(read(filtersKey(user.id)), role));
  }, [user.id, role]);

  const saveLayout = (next: LayoutItem[]) => {
    setLayout(next);
    localStorage.setItem(layoutKey(user.id), JSON.stringify(next));
  };
  const saveFilters = (next: DashboardFilters) => {
    setFilters(next);
    localStorage.setItem(filtersKey(user.id), JSON.stringify(next));
  };

  const raw = useAsync(async () => {
    const [
      leads,
      activities,
      tasks,
      opportunities,
      stages,
      opportunityStages,
      programs,
      users,
      teams,
    ] = await Promise.all([
      repo.listLeads({ pageSize: Number.MAX_SAFE_INTEGER }),
      repo.listRecentActivities({}),
      repo.listTasks({}),
      repo.listOpportunities(),
      repo.listStages(),
      repo.listOpportunityStages(),
      repo.listPrograms(),
      repo.listUsers(),
      repo.listTeams(),
    ]);
    const input: DashboardInput = {
      leads: leads.rows,
      activities,
      tasks,
      opportunities,
      stages,
      opportunityStages,
      programs,
      users,
    };
    return {
      input,
      teams,
      leadsById: new Map(leads.rows.map((l) => [l.id, l])),
    };
  }, [repo, version]);

  const data = useMemo(
    () =>
      raw && filters
        ? computeDashboard(
            raw.input,
            filters,
            new Date(),
            role === "MANAGER" ? user.teamId : null,
          )
        : null,
    [raw, filters, role, user.teamId],
  );

  const [dragId, setDragId] = useState<WidgetId | null>(null);
  const [overId, setOverId] = useState<WidgetId | null>(null);

  if (!layout || !filters) return <LoadingBlock label="Loading dashboard…" />;

  const completeTask = async (t: Task) => {
    try {
      await repo.setTaskStatus(t.id, "DONE");
      toast(`Done: ${t.title}`);
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const missing = allowedWidgets(role).filter(
    (id) => !layout.some((w) => w.id === id),
  );

  return (
    <div>
      <FilterRow
        presets={RANGE_PRESETS.map((id) => ({ id, label: RANGE_LABELS[id] }))}
        filters={filters}
        onChange={saveFilters}
        users={raw?.input.users ?? []}
        teams={raw?.teams ?? []}
        role={role}
        teamId={user.teamId}
      />

      {editing && (
        <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/50 px-3 py-2 text-sm dark:border-indigo-500/40 dark:bg-indigo-500/5">
          <p className="mr-auto text-zinc-600 dark:text-zinc-300">
            Drag widgets to reorder them and drag a corner to resize. Changes
            are saved as you go.
          </p>
          <Popover
            align="end"
            trigger={(open, toggle) => (
              <Button
                variant="secondary"
                size="sm"
                onClick={toggle}
                aria-expanded={open}
                disabled={!missing.length}
              >
                <Plus className="h-4 w-4" /> Add widget
              </Button>
            )}
          >
            {(close) => (
              <div role="menu" aria-label="Add a widget">
                {missing.map((id) => (
                  <MenuItem
                    key={id}
                    onClick={() => {
                      saveLayout(addWidget(layout, id));
                      close();
                    }}
                  >
                    {WIDGETS[id].title}
                  </MenuItem>
                ))}
              </div>
            )}
          </Popover>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => saveLayout(defaultLayout(role))}
          >
            <RotateCcw className="h-4 w-4" /> Reset layout
          </Button>
          <Button size="sm" onClick={() => setEditing(false)}>
            <Check className="h-4 w-4" /> Done
          </Button>
        </div>
      )}

      {layout.length === 0 && (
        <div className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          Your dashboard is empty.{" "}
          <button
            type="button"
            className="font-medium text-indigo-600 hover:underline dark:text-indigo-300"
            onClick={() => setEditing(true)}
          >
            Add widgets
          </button>
        </div>
      )}

      <div
        className={cn(
          "grid grid-cols-1 gap-4 transition-opacity lg:grid-flow-row-dense lg:grid-cols-12",
          !data && "opacity-60",
        )}
        aria-busy={!data}
      >
        {layout.map((w, i) => {
          const content: WidgetContent = data
            ? widgetContent(w.id, {
                data,
                filters,
                isRep: role === "REP",
                leadsById: raw!.leadsById,
                onCompleteTask: completeTask,
                onPickCounsellor: (ownerId) =>
                  saveFilters({ ...filters, ownerId }),
              })
            : {
                body: (
                  <div className="h-40 animate-pulse rounded-md bg-zinc-100 dark:bg-zinc-800" />
                ),
              };
          return (
            <WidgetFrame
              key={w.id}
              id={w.id}
              title={WIDGETS[w.id].title}
              subtitle={content.subtitle}
              size={w.size}
              editing={editing}
              table={content.table}
              action={content.action}
              index={i}
              count={layout.length}
              dragging={dragId === w.id}
              dropTarget={overId === w.id && dragId !== w.id}
              onResize={(size) => saveLayout(resizeWidget(layout, w.id, size))}
              onMove={(to) => saveLayout(moveWidget(layout, w.id, to))}
              onRemove={() => saveLayout(removeWidget(layout, w.id))}
              onDragStart={() => setDragId(w.id)}
              onDragOver={() => setOverId(w.id)}
              onDrop={() => {
                if (dragId && dragId !== w.id)
                  saveLayout(moveWidget(layout, dragId, i));
                setDragId(null);
                setOverId(null);
              }}
              onDragEnd={() => {
                setDragId(null);
                setOverId(null);
              }}
            >
              {content.body}
            </WidgetFrame>
          );
        })}
      </div>
    </div>
  );
}

export function CustomiseButton({
  editing,
  onClick,
}: {
  editing: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      variant="secondary"
      size="sm"
      onClick={onClick}
      aria-pressed={editing}
    >
      <LayoutGrid className="h-4 w-4" />{" "}
      {editing ? "Done customising" : "Customise"}
    </Button>
  );
}
