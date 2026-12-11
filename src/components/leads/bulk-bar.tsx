"use client";

import { useState } from "react";
import { Download, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { formatNumber } from "@/lib/utils";
import type { Stage, User } from "@/lib/types";

/** Actions for the selected leads. Owner and delete actions only appear for roles allowed to use them. */
export function BulkBar({
  count,
  stages,
  owners,
  canDelete,
  onStage,
  onAssign,
  onAutoAssign,
  onExport,
  onDelete,
  onClear,
}: {
  count: number;
  stages: Stage[];
  /** Null when the user can't reassign. */
  owners: User[] | null;
  canDelete: boolean;
  onStage: (stageId: string) => void;
  onAssign: (ownerId: string | null) => void;
  /** Assign the unowned leads among the selection using the assignment rules. */
  onAutoAssign?: () => void;
  onExport: () => void;
  onDelete: () => Promise<void>;
  onClear: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const select = "h-8 rounded-md border border-indigo-200 bg-white px-2 text-sm dark:border-indigo-500/30 dark:bg-zinc-900";

  return (
    <div
      role="region"
      aria-label="Bulk actions"
      className="flex flex-wrap items-center gap-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-sm dark:border-indigo-500/30 dark:bg-indigo-500/10"
    >
      <span className="font-medium text-indigo-900 dark:text-indigo-100">{formatNumber(count)} selected</span>
      <span className="mx-1 hidden h-4 w-px bg-indigo-200 sm:block dark:bg-indigo-500/30" />
      <select
        aria-label="Change stage of selected leads"
        className={select}
        value=""
        onChange={(e) => e.target.value && onStage(e.target.value)}
      >
        <option value="">Change stage…</option>
        {stages.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
      {owners && (
        <select
          aria-label="Assign selected leads"
          className={select}
          value=""
          onChange={(e) => {
            const v = e.target.value;
            if (v === "__auto__") onAutoAssign?.();
            else if (v) onAssign(v === "__none__" ? null : v);
          }}
        >
          <option value="">Assign to…</option>
          {onAutoAssign && <option value="__auto__">Automatically (unassigned only)</option>}
          <option value="__none__">Unassigned</option>
          {owners.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name}
            </option>
          ))}
        </select>
      )}
      <Button variant="secondary" size="sm" onClick={onExport}>
        <Download className="h-4 w-4" aria-hidden /> Export
      </Button>
      {canDelete && (
        <Button variant="secondary" size="sm" onClick={() => setConfirm(true)} className="text-red-600 dark:text-red-400">
          <Trash2 className="h-4 w-4" aria-hidden /> Delete
        </Button>
      )}
      <button type="button" onClick={onClear} className="ml-auto inline-flex items-center gap-1 text-indigo-700 hover:underline dark:text-indigo-200">
        <X className="h-4 w-4" aria-hidden /> Clear selection
      </button>

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        size="sm"
        title={`Delete ${formatNumber(count)} ${count === 1 ? "lead" : "leads"}?`}
        description="Their activities, tasks and applications are deleted too. This can’t be undone."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirm(false)}>
              Cancel
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-500"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await onDelete();
                  setConfirm(false);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy ? "Deleting…" : "Delete"}
            </Button>
          </>
        }
      >
        <p className="text-sm text-zinc-600 dark:text-zinc-400">You’re about to delete the selected leads.</p>
      </Dialog>
    </div>
  );
}
