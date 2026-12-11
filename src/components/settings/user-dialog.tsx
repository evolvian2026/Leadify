"use client";

import { useState } from "react";
import { useSignedIn } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { errorMessage, useToast } from "@/components/ui/toast";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import type { UserDraft } from "@/lib/data/repository";
import type { Team, User } from "@/lib/types";

/** Add or edit a user. */
export function UserDialog({ user, teams, onClose }: { user: User | null; teams: Team[]; onClose: () => void }) {
  const { repo, user: me } = useSignedIn();
  const toast = useToast();
  const [draft, setDraft] = useState<UserDraft>(() =>
    user
      ? { id: user.id, name: user.name, email: user.email, role: user.role, teamId: user.teamId, active: user.active }
      : { id: null, name: "", email: "", role: "REP", teamId: teams[0]?.id ?? null, active: true },
  );
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const self = user?.id === me.id;
  const set = (patch: Partial<UserDraft>) => setDraft((d) => ({ ...d, ...patch }));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      await repo.saveUser({ ...draft, teamId: draft.role === "ADMIN" ? null : draft.teamId });
      toast(user ? "User updated" : `${draft.name.trim()} added`);
      onClose();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={user ? `Edit ${user.name}` : "Add a user"}
      description={user ? undefined : "They can sign in straight away from the demo sign-in screen."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? "Saving…" : user ? "Save" : "Add user"}
          </Button>
        </>
      }
    >
      <form
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Name" required>
          {(p) => <Input {...p} value={draft.name} onChange={(e) => set({ name: e.target.value })} maxLength={80} />}
        </Field>
        <Field label="Email" required>
          {(p) => <Input {...p} type="email" value={draft.email} onChange={(e) => set({ email: e.target.value })} />}
        </Field>
        <Field label="Role" hint={self ? "You can't change your own role." : undefined}>
          {(p) => (
            <Select {...p} value={draft.role} disabled={self} onChange={(e) => set({ role: e.target.value as User["role"] })}>
              {(["REP", "MANAGER", "ADMIN"] as const).map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Team" hint={draft.role === "ADMIN" ? "Admins see every team." : undefined}>
          {(p) => (
            <Select {...p} value={draft.role === "ADMIN" ? "" : (draft.teamId ?? "")} disabled={draft.role === "ADMIN"} onChange={(e) => set({ teamId: e.target.value })}>
              {draft.role === "ADMIN" && <option value="">All teams</option>}
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" className="h-4 w-4 accent-indigo-600" checked={draft.active} disabled={self} onChange={(e) => set({ active: e.target.checked })} />
          Active
          <span className="text-xs text-zinc-500">Inactive users can&apos;t sign in or be given new leads; their leads stay with them until reassigned.</span>
        </label>
        <button type="submit" hidden />
      </form>
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
    </Dialog>
  );
}
