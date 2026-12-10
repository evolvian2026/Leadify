"use client";

import { useState } from "react";
import { Bookmark, Check, ChevronDown, Trash2, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Checkbox, Field, Input } from "@/components/ui/input";
import { Popover } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { ViewDefinition } from "./columns";

function Group({
  title,
  views,
  activeId,
  onPick,
  onDelete,
  close,
}: {
  title: string;
  views: ViewDefinition[];
  activeId: string;
  onPick: (v: ViewDefinition) => void;
  onDelete?: (v: ViewDefinition) => void;
  close: () => void;
}) {
  if (!views.length) return null;
  return (
    <div className="py-1">
      <p className="px-2 pt-1 pb-1 text-xs font-medium text-zinc-500">{title}</p>
      {views.map((v) => (
        <div key={v.id} className="group flex items-center rounded-md hover:bg-zinc-100 dark:hover:bg-zinc-800">
          <button
            type="button"
            onClick={() => {
              onPick(v);
              close();
            }}
            className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-sm"
          >
            <Check className={cn("h-4 w-4 shrink-0 text-indigo-600", v.id !== activeId && "invisible")} aria-hidden />
            <span className="truncate">{v.name}</span>
            {v.shared && <Users className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-label="Shared with team" />}
          </button>
          {onDelete && (
            <button
              type="button"
              onClick={() => onDelete(v)}
              aria-label={`Delete view ${v.name}`}
              className="mr-1 rounded p-1 text-zinc-400 opacity-0 group-hover:opacity-100 hover:text-red-600 focus:opacity-100"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

/** The "My Filters" menu: ready-made views, the user's own views and views shared with their team. */
export function ViewsMenu({
  builtIn,
  mine,
  shared,
  active,
  dirty,
  onPick,
  onSave,
  onDelete,
}: {
  builtIn: ViewDefinition[];
  mine: ViewDefinition[];
  shared: ViewDefinition[];
  active: ViewDefinition | undefined;
  dirty: boolean;
  onPick: (v: ViewDefinition) => void;
  onSave: () => void;
  onDelete: (v: ViewDefinition) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <Popover
        align="start"
        className="w-72"
        trigger={(open, toggle) => (
          <button
            type="button"
            onClick={toggle}
            aria-expanded={open}
            className="inline-flex h-9 max-w-72 items-center gap-2 rounded-md border border-zinc-200 bg-white px-3 text-sm font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:hover:bg-zinc-800"
          >
            <Bookmark className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden />
            <span className="truncate">{active?.name ?? "Custom view"}</span>
            {dirty && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-500" aria-label="Unsaved changes" />}
            <ChevronDown className="h-4 w-4 shrink-0 opacity-60" aria-hidden />
          </button>
        )}
      >
        {(close) => (
          <div className="max-h-[70vh] overflow-y-auto">
            <Group title="Ready-made" views={builtIn} activeId={active?.id ?? ""} onPick={onPick} close={close} />
            <Group title="My views" views={mine} activeId={active?.id ?? ""} onPick={onPick} onDelete={onDelete} close={close} />
            <Group title="Shared with my team" views={shared} activeId={active?.id ?? ""} onPick={onPick} close={close} />
            <div className="border-t border-zinc-100 p-1 dark:border-zinc-800">
              <button
                type="button"
                onClick={() => {
                  close();
                  onSave();
                }}
                className="w-full rounded-md px-2 py-1.5 text-left text-sm font-medium text-indigo-600 hover:bg-zinc-100 dark:text-indigo-300 dark:hover:bg-zinc-800"
              >
                Save current filters as a view…
              </button>
            </div>
          </div>
        )}
      </Popover>
      {dirty && (
        <Button variant="ghost" size="sm" onClick={onSave}>
          Save view
        </Button>
      )}
    </div>
  );
}

export function SaveViewDialog({
  open,
  onClose,
  current,
  canShare,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  /** The user's own view being edited, if any. */
  current: ViewDefinition | undefined;
  canShare: boolean;
  onSubmit: (v: { name: string; shared: boolean; asNew: boolean }) => Promise<void>;
}) {
  const [name, setName] = useState(current?.name ?? "");
  const [shared, setShared] = useState(current?.shared ?? false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (asNew: boolean) => {
    if (!name.trim()) return setError("Give the view a name");
    setBusy(true);
    try {
      await onSubmit({ name: name.trim(), shared: canShare && shared, asNew });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      size="sm"
      title={current ? "Save view" : "Save as a view"}
      description="Saves the current filters, columns and sort order."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {current && (
            <Button variant="secondary" disabled={busy} onClick={() => submit(true)}>
              Save as new
            </Button>
          )}
          <Button disabled={busy} onClick={() => submit(false)}>
            {current ? "Update view" : "Save view"}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(false);
        }}
        className="space-y-4"
      >
        <Field label="Name" required error={error}>
          {(p) => (
            <Input
              {...p}
              value={name}
              maxLength={60}
              onChange={(e) => {
                setName(e.target.value);
                setError(undefined);
              }}
              placeholder="e.g. MBA enquiries from fairs"
            />
          )}
        </Field>
        {canShare && (
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={shared} onChange={(e) => setShared(e.target.checked)} />
            Share with my team
          </label>
        )}
      </form>
    </Dialog>
  );
}
