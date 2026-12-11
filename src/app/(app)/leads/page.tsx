"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Pencil, Plus, SearchX, Upload, Users } from "lucide-react";
import { EmptyState } from "@/components/ui/empty-state";
import { BulkBar } from "@/components/leads/bulk-bar";
import { ColumnPicker } from "@/components/leads/column-picker";
import { builtInViews, COLUMN_IDS, COLUMNS, customColumns, type ColumnContext, type ViewDefinition } from "@/components/leads/columns";
import { FiltersBar, UNASSIGNED, type FilterOptions } from "@/components/leads/filters-bar";
import { ImportDialog } from "@/components/leads/import-dialog";
import { useLeadForm } from "@/components/leads/lead-form";
import { SaveViewDialog, ViewsMenu } from "@/components/leads/views-menu";
import { LoadingBlock, PageHeader } from "@/components/page";
import { useSignedIn } from "@/components/session-provider";
import { leadHref } from "@/components/shell/global-search";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/input";
import { errorMessage, useToast } from "@/components/ui/toast";
import { assignableUsers, can } from "@/lib/auth/permissions";
import { downloadCsv, toCsv } from "@/lib/csv";
import type { LeadQuery } from "@/lib/data";
import { leadsToRows } from "@/lib/lead-csv";
import { fieldColumnId } from "@/lib/custom-fields";
import { QUALIFICATIONS, type CustomField, type Lead, type LeadFilters, type Program, type SavedView, type Stage } from "@/lib/types";
import { cn, formatNumber, stableJson } from "@/lib/utils";

interface GridState {
  viewId: string;
  filters: LeadFilters;
  columns: string[];
  sortBy: keyof Lead;
  sortDir: "asc" | "desc";
  pageSize: number;
  /** Custom fields this user has already been shown, so new ones are added as columns once. */
  seenFields?: string[];
}

const PAGE_SIZES = [25, 50, 100];
const ALL = Number.MAX_SAFE_INTEGER;
const stateKey = (userId: string) => `leadify.leads.grid.${userId}`;

function fromView(v: ViewDefinition, pageSize: number): GridState {
  return { viewId: v.id, filters: v.filters, columns: v.columns, sortBy: v.sortBy, sortDir: v.sortDir, pageSize };
}

function toDefinition(v: SavedView, userId: string, fieldColumns: Set<string>): ViewDefinition {
  return {
    id: v.id,
    name: v.name,
    filters: v.filters,
    columns: v.columns.filter((c) => COLUMN_IDS.has(c) || fieldColumns.has(c)),
    sortBy: v.sortBy as keyof Lead,
    sortDir: v.sortDir,
    builtIn: false,
    shared: v.sharedWithTeam,
    ownerId: v.ownerId === userId ? userId : v.ownerId,
  };
}

const today = () => new Date().toISOString().slice(0, 10);

export default function LeadsPage() {
  const { repo, user, users, version } = useSignedIn();
  const { openCreate, openEdit } = useLeadForm();
  const toast = useToast();

  const [refs, setRefs] = useState<{ stages: Stage[]; programs: Program[]; sources: string[]; fields: CustomField[] } | null>(null);
  const [savedViews, setSavedViews] = useState<SavedView[]>([]);
  const [state, setState] = useState<GridState | null>(null);
  const [page, setPage] = useState(1);
  const [result, setResult] = useState<{ rows: Lead[]; total: number } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    Promise.all([repo.listStages(), repo.listPrograms(), repo.getSettings()]).then(([stages, programs, settings]) =>
      setRefs({ stages, programs, sources: settings.sources, fields: settings.customFields }),
    );
  }, [repo, version]);
  useEffect(() => {
    repo.listSavedViews().then(setSavedViews);
  }, [repo, version]);

  const openStageIds = useMemo(() => refs?.stages.filter((s) => s.type === "OPEN").map((s) => s.id) ?? [], [refs]);
  const allColumns = useMemo(() => [...COLUMNS, ...customColumns(refs?.fields ?? [])], [refs]);
  const gridFieldColumns = useMemo(() => (refs?.fields ?? []).filter((f) => f.showInGrid).map((f) => fieldColumnId(f.id)), [refs]);
  const builtIn = useMemo(
    () => builtInViews(user, openStageIds).map((v) => ({ ...v, columns: [...v.columns, ...gridFieldColumns] })),
    [user, openStageIds, gridFieldColumns],
  );
  const userViews = useMemo(
    () => savedViews.map((v) => toDefinition(v, user.id, new Set(allColumns.map((c) => c.id)))),
    [savedViews, user.id, allColumns],
  );
  const allViews = useMemo(() => [...builtIn, ...userViews], [builtIn, userViews]);

  // Restore the last grid state for this user, or start from "All leads".
  useEffect(() => {
    if (!refs || state) return;
    let restored: GridState | null = null;
    try {
      const raw = localStorage.getItem(stateKey(user.id));
      if (raw) restored = JSON.parse(raw) as GridState;
    } catch {
      /* ignore */
    }
    setState(restored ?? { ...fromView(builtIn[0], 50), seenFields: refs.fields.map((f) => f.id) });
  }, [refs, state, user.id, builtIn]);

  // Custom fields added since this user last looked: show them once (if the admin asked), and drop columns of removed fields.
  useEffect(() => {
    if (!refs || !state) return;
    const ids = refs.fields.map((f) => f.id);
    const seen = new Set(state.seenFields ?? []);
    const fresh = refs.fields.filter((f) => !seen.has(f.id) && f.showInGrid).map((f) => fieldColumnId(f.id));
    const valid = new Set(allColumns.map((c) => c.id));
    const columns = [...state.columns.filter((c) => valid.has(c)), ...fresh.filter((c) => !state.columns.includes(c))];
    if (fresh.length || columns.length !== state.columns.length || ids.some((id) => !seen.has(id))) {
      setState((s) => (s ? { ...s, columns, seenFields: ids } : s));
    }
  }, [refs, state, allColumns]);

  useEffect(() => {
    if (state) localStorage.setItem(stateKey(user.id), JSON.stringify(state));
  }, [state, user.id]);

  const query: LeadQuery | null = useMemo(
    () => (state ? { ...state.filters, sortBy: state.sortBy, sortDir: state.sortDir, page, pageSize: state.pageSize } : null),
    [state, page],
  );

  useEffect(() => {
    if (!query) return;
    let cancelled = false;
    repo.listLeads(query).then((r) => {
      if (cancelled) return;
      // If the current page became empty (e.g. after deleting), step back.
      if (r.rows.length === 0 && r.total > 0 && page > 1) setPage(Math.ceil(r.total / query.pageSize!));
      else setResult(r);
    });
    return () => {
      cancelled = true;
    };
  }, [repo, query, version, page]);

  const update = useCallback((patch: Partial<GridState>, resetSelection = true) => {
    setState((s) => (s ? { ...s, ...patch } : s));
    setPage(1);
    if (resetSelection) {
      setSelected(new Set());
      setAllMatching(false);
    }
  }, []);

  if (!state || !refs) {
    return (
      <>
        <PageHeader title="Leads" description="Loading…" />
        <LoadingBlock />
      </>
    );
  }

  const activeView = allViews.find((v) => v.id === state.viewId);
  const dirty =
    !activeView ||
    stableJson({ f: activeView.filters, c: activeView.columns, s: activeView.sortBy, d: activeView.sortDir }) !==
      stableJson({ f: state.filters, c: state.columns, s: state.sortBy, d: state.sortDir });
  const ownView = activeView && !activeView.builtIn && activeView.ownerId === user.id ? activeView : undefined;

  const owners = assignableUsers(user, users);
  const ctx: ColumnContext = {
    firstOpenStageId: openStageIds[0],
    stages: new Map(refs.stages.map((s) => [s.id, s])),
    programs: new Map(refs.programs.map((p) => [p.id, p])),
    users: new Map(users.map((u) => [u.id, u])),
  };
  const intakeValues = [...new Set(["Jan 2027", "Jul 2027", "Jan 2028", "Jul 2028", ...(state.filters.intakes ?? [])])];
  const filterOptions: FilterOptions = {
    stages: refs.stages.map((s) => ({ value: s.id, label: s.name })),
    owners:
      user.role === "REP"
        ? null
        : [{ value: UNASSIGNED, label: "Unassigned" }, ...owners.map((u) => ({ value: u.id, label: u.name }))],
    sources: refs.sources.map((s) => ({ value: s, label: s })),
    programs: refs.programs.map((p) => ({ value: p.id, label: p.name })),
    intakes: intakeValues.map((i) => ({ value: i, label: i })),
    qualifications: QUALIFICATIONS.map((q) => ({ value: q, label: q })),
  };

  const rows = result?.rows ?? [];
  const total = result?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / state.pageSize));
  const visibleColumns = allColumns.filter((c) => state.columns.includes(c.id));
  const pageAllSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const selectionCount = allMatching ? total : selected.size;

  const selectedIds = async (): Promise<string[]> =>
    allMatching ? (await repo.listLeads({ ...state.filters, pageSize: ALL })).rows.map((l) => l.id) : [...selected];

  const clearSelection = () => {
    setSelected(new Set());
    setAllMatching(false);
  };

  const exportLeads = async (onlySelected: boolean) => {
    const leads = onlySelected
      ? allMatching
        ? (await repo.listLeads({ ...state.filters, sortBy: state.sortBy, sortDir: state.sortDir, pageSize: ALL })).rows
        : (await Promise.all([...selected].map((id) => repo.getLead(id)))).filter((l): l is Lead => !!l)
      : (await repo.listLeads({ ...state.filters, sortBy: state.sortBy, sortDir: state.sortDir, pageSize: ALL })).rows;
    downloadCsv(`leads-${today()}.csv`, toCsv(leadsToRows(leads, { ...refs, users })));
    toast(`Exported ${formatNumber(leads.length)} leads`);
  };

  const bulk = async (label: string, fn: (ids: string[]) => Promise<number>) => {
    try {
      const n = await fn(await selectedIds());
      toast(`${label}: ${formatNumber(n)} ${n === 1 ? "lead" : "leads"}`);
      clearSelection();
    } catch (e) {
      toast(errorMessage(e), "error");
    }
  };

  const toggleSort = (key: keyof Lead) =>
    update({ sortBy: key, sortDir: state.sortBy === key && state.sortDir === "desc" ? "asc" : "desc" }, false);

  const sortHeader = (key: string, label: string, sortKey?: keyof Lead) => {
    const active = sortKey && state.sortBy === sortKey;
    return (
      <th
        key={key}
        scope="col"
        aria-sort={active ? (state.sortDir === "asc" ? "ascending" : "descending") : undefined}
        className="px-3 py-2 font-medium whitespace-nowrap"
      >
        {sortKey ? (
          <button type="button" onClick={() => toggleSort(sortKey)} className="inline-flex items-center gap-1 hover:text-zinc-900 dark:hover:text-zinc-100">
            {label}
            {active && (state.sortDir === "asc" ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />)}
          </button>
        ) : (
          label
        )}
      </th>
    );
  };

  return (
    <>
      <PageHeader
        title="Leads"
        description={result ? `${formatNumber(total)} ${total === 1 ? "student" : "students"} match` : "Loading…"}
        actions={
          <div className="flex flex-wrap gap-2">
            {can(user, "lead.import") && (
              <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
                <Upload className="h-4 w-4" aria-hidden /> Import
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => exportLeads(false)} disabled={total === 0}>
              <Download className="h-4 w-4" aria-hidden /> Export
            </Button>
            <Button size="sm" onClick={openCreate}>
              <Plus className="h-4 w-4" aria-hidden /> New lead
            </Button>
          </div>
        }
      />

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <ViewsMenu
          builtIn={builtIn}
          mine={userViews.filter((v) => v.ownerId === user.id)}
          shared={userViews.filter((v) => v.ownerId !== user.id)}
          active={activeView}
          dirty={dirty}
          onPick={(v) => update(fromView(v, state.pageSize))}
          onSave={() => setSaveOpen(true)}
          onDelete={async (v) => {
            try {
              await repo.deleteView(v.id);
              if (state.viewId === v.id) update({ viewId: "" }, false);
              toast(`Deleted view “${v.name}”`);
            } catch (e) {
              toast(errorMessage(e), "error");
            }
          }}
        />
        <ColumnPicker
          columns={allColumns}
          value={state.columns}
          onChange={(columns) => update({ columns }, false)}
          onReset={() => update({ columns: activeView?.columns ?? builtIn[0].columns }, false)}
        />
      </div>

      <div className="mb-3">
        <FiltersBar filters={state.filters} options={filterOptions} onChange={(filters) => update({ filters })} />
      </div>

      {selectionCount > 0 && (
        <div className="mb-3 space-y-2">
          <BulkBar
            count={selectionCount}
            stages={refs.stages}
            owners={owners.length ? owners : null}
            canDelete={can(user, "lead.delete")}
            onStage={(stageId) => bulk("Stage changed", (ids) => repo.bulkUpdateLeads(ids, { stageId }))}
            onAssign={(ownerId) => bulk(ownerId ? "Assigned" : "Unassigned", (ids) => repo.bulkUpdateLeads(ids, { ownerId }))}
            onAutoAssign={async () => {
              try {
                const res = await repo.autoAssign(await selectedIds());
                const owned = res.skipped.filter((x) => x.reason === "Already has an owner").length;
                const full = res.skipped.length - owned;
                const parts = [`Assigned ${formatNumber(res.assigned.length)} ${res.assigned.length === 1 ? "lead" : "leads"} automatically`];
                if (owned) parts.push(`${formatNumber(owned)} already had an owner`);
                if (full) parts.push(`${formatNumber(full)} left unassigned: ${res.skipped.find((x) => x.reason !== "Already has an owner")!.reason.toLowerCase()}`);
                toast(parts.join(" · "), res.assigned.length || !res.skipped.length ? "success" : "error");
                clearSelection();
              } catch (e) {
                toast(errorMessage(e), "error");
              }
            }}
            onExport={() => exportLeads(true)}
            onDelete={() => bulk("Deleted", (ids) => repo.deleteLeads(ids))}
            onClear={clearSelection}
          />
          {pageAllSelected && !allMatching && total > rows.length && (
            <p className="text-sm text-zinc-600 dark:text-zinc-400">
              All {formatNumber(rows.length)} leads on this page are selected.{" "}
              <button type="button" onClick={() => setAllMatching(true)} className="font-medium text-indigo-600 hover:underline dark:text-indigo-300">
                Select all {formatNumber(total)} matching leads
              </button>
            </p>
          )}
        </div>
      )}

      <Card className="overflow-hidden">
        <div className="relative overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-zinc-100 bg-zinc-50 text-left text-xs text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900/60">
              <tr>
                <th scope="col" className="w-10 px-3 py-2">
                  <Checkbox
                    aria-label="Select all leads on this page"
                    checked={pageAllSelected}
                    ref={(el) => {
                      if (el) el.indeterminate = !pageAllSelected && rows.some((r) => selected.has(r.id));
                    }}
                    onChange={() => {
                      setAllMatching(false);
                      setSelected((s) => {
                        const next = new Set(s);
                        rows.forEach((r) => (pageAllSelected ? next.delete(r.id) : next.add(r.id)));
                        return next;
                      });
                    }}
                  />
                </th>
                {sortHeader("name", "Name", "firstName")}
                {visibleColumns.map((c) => sortHeader(c.id, c.label, c.sortKey))}
                <th scope="col" className="w-10 px-3 py-2">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
              {rows.map((l) => {
                const isSelected = allMatching || selected.has(l.id);
                return (
                  <tr key={l.id} className={cn("hover:bg-zinc-50 dark:hover:bg-zinc-800/40", isSelected && "bg-indigo-50/60 dark:bg-indigo-500/5")}>
                    <td className="px-3 py-2">
                      <Checkbox
                        aria-label={`Select ${l.firstName} ${l.lastName}`}
                        checked={isSelected}
                        onChange={() => {
                          if (allMatching) {
                            setAllMatching(false);
                            setSelected(new Set(rows.map((r) => r.id).filter((id) => id !== l.id)));
                            return;
                          }
                          setSelected((s) => {
                            const next = new Set(s);
                            if (next.has(l.id)) next.delete(l.id);
                            else next.add(l.id);
                            return next;
                          });
                        }}
                      />
                    </td>
                    <td className="px-3 py-2">
                      <Link href={leadHref(l.id)} className="font-medium whitespace-nowrap text-indigo-600 hover:underline dark:text-indigo-300">
                        {l.firstName} {l.lastName}
                      </Link>
                      {!state.columns.includes("email") && l.email && (
                        <span className="block max-w-56 truncate text-xs text-zinc-500">{l.email}</span>
                      )}
                    </td>
                    {visibleColumns.map((c) => (
                      <td key={c.id} className={cn("px-3 py-2", c.className)}>
                        {c.render(l, ctx)}
                      </td>
                    ))}
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => openEdit(l)}
                        aria-label={`Edit ${l.firstName} ${l.lastName}`}
                        className="rounded p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {result && rows.length === 0 &&
          (Object.values(state.filters).some((v) => (Array.isArray(v) ? v.length > 0 : v !== undefined && v !== "")) ? (
            <EmptyState
              icon={SearchX}
              title="No leads match these filters"
              actions={
                <Button variant="secondary" size="sm" onClick={() => update({ filters: {} })}>
                  Clear filters
                </Button>
              }
            />
          ) : (
            <EmptyState
              icon={Users}
              title="No leads yet"
              actions={
                <>
                  <Button size="sm" onClick={() => openCreate()}>
                    <Plus className="h-4 w-4" aria-hidden /> New lead
                  </Button>
                  {can(user, "lead.import") && (
                    <Button variant="secondary" size="sm" onClick={() => setImportOpen(true)}>
                      Import a CSV
                    </Button>
                  )}
                </>
              }
            >
              {user.role === "REP" ? "Leads assigned to you will show up here, or add one yourself." : "Add a student enquiry or import a spreadsheet of them."}
            </EmptyState>
          ))}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-zinc-100 px-3 py-2 text-sm dark:border-zinc-800">
          <label className="flex items-center gap-2 text-zinc-500">
            Rows per page
            <select
              value={state.pageSize}
              onChange={(e) => update({ pageSize: Number(e.target.value) }, false)}
              className="h-8 rounded-md border border-zinc-200 bg-white px-2 text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </select>
          </label>
          <div className="flex items-center gap-3">
            <span className="text-zinc-500 tabular-nums">
              {total === 0
                ? "0 of 0"
                : `${formatNumber((page - 1) * state.pageSize + 1)}–${formatNumber(Math.min(page * state.pageSize, total))} of ${formatNumber(total)}`}
            </span>
            <div className="flex gap-1">
              <Button variant="secondary" size="icon" className="h-8 w-8" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} aria-label="Previous page">
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button
                variant="secondary"
                size="icon"
                className="h-8 w-8"
                disabled={page >= pageCount}
                onClick={() => setPage((p) => p + 1)}
                aria-label="Next page"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </div>
      </Card>

      {saveOpen && (
        <SaveViewDialog
          open
          onClose={() => setSaveOpen(false)}
          current={ownView}
          canShare={can(user, "view.share")}
          onSubmit={async ({ name, shared, asNew }) => {
            try {
              const saved = await repo.saveView({
                id: ownView && !asNew ? ownView.id : undefined,
                name,
                filters: state.filters,
                columns: state.columns,
                sortBy: state.sortBy,
                sortDir: state.sortDir,
                sharedWithTeam: shared,
              });
              setSavedViews(await repo.listSavedViews());
              update({ viewId: saved.id }, false);
              setSaveOpen(false);
              toast(`Saved view “${saved.name}”`);
            } catch (e) {
              toast(errorMessage(e), "error");
            }
          }}
        />
      )}
      {importOpen && <ImportDialog open onClose={() => setImportOpen(false)} refs={refs} />}
    </>
  );
}
