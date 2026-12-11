"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useSession } from "@/components/session-provider";
import { LeadPicker } from "@/components/tasks/lead-picker";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { errorMessage, useToast } from "@/components/ui/toast";
import { assignableUsers } from "@/lib/auth/permissions";
import { toDateInput } from "@/lib/pipeline";
import { addDays } from "@/lib/tasks";
import { LOST_REASONS, type Lead, type Opportunity, type OpportunityStage, type Program } from "@/lib/types";
import { formatInr } from "@/lib/utils";

type Open =
  | { mode: "create"; lead?: Lead | null }
  | { mode: "edit"; opp: Opportunity }
  | { mode: "lost"; opp: Opportunity; stageId: string };

type Ctx = {
  openCreate: (opts?: { lead?: Lead | null }) => void;
  openEdit: (opp: Opportunity) => void;
  /** Moves an application; asks for a reason first when the target stage is Lost. */
  move: (opp: Opportunity, stageId: string) => Promise<void>;
};
const AppFormCtx = createContext<Ctx | null>(null);

export function useApplicationForm() {
  const ctx = useContext(AppFormCtx);
  if (!ctx) throw new Error("useApplicationForm must be used inside ApplicationFormProvider");
  return ctx;
}

/** Shared reference data for application screens. */
export function usePipelineMeta() {
  const session = useSession();
  const repo = session.status === "signedIn" ? session.repo : null;
  const [meta, setMeta] = useState<{ stages: OpportunityStage[]; programs: Program[] } | null>(null);
  useEffect(() => {
    if (!repo) return;
    let cancelled = false;
    Promise.all([repo.listOpportunityStages(), repo.listPrograms()]).then(([stages, programs]) => {
      if (!cancelled) setMeta({ stages: [...stages].sort((a, b) => a.order - b.order), programs });
    });
    return () => {
      cancelled = true;
    };
  }, [repo]);
  return meta;
}

export function ApplicationFormProvider({ children }: { children: ReactNode }) {
  const session = useSession();
  const toast = useToast();
  const meta = usePipelineMeta();
  const [state, setState] = useState<{ open: Open | null; key: number }>({ open: null, key: 0 });
  const show = useCallback((open: Open) => setState((s) => ({ open, key: s.key + 1 })), []);
  const openCreate = useCallback((opts: { lead?: Lead | null } = {}) => show({ mode: "create", ...opts }), [show]);
  const openEdit = useCallback((opp: Opportunity) => show({ mode: "edit", opp }), [show]);
  const repo = session.status === "signedIn" ? session.repo : null;

  const move = useCallback(
    async (opp: Opportunity, stageId: string) => {
      if (!repo || !meta || opp.stageId === stageId) return;
      const stage = meta.stages.find((s) => s.id === stageId);
      if (!stage) return;
      if (stage.type === "LOST") return show({ mode: "lost", opp, stageId });
      try {
        await repo.moveOpportunity(opp.id, stageId);
        toast(stage.type === "WON" ? "Enrolled. Congratulations!" : `Moved to ${stage.name}`);
      } catch (e) {
        toast(errorMessage(e), "error");
      }
    },
    [repo, meta, show, toast],
  );

  const close = () => setState((s) => ({ ...s, open: null }));
  return (
    <AppFormCtx.Provider value={{ openCreate, openEdit, move }}>
      {children}
      {state.open && meta && (state.open.mode === "lost" ? (
        <LostDialog key={state.key} opp={state.open.opp} stageId={state.open.stageId} programs={meta.programs} onClose={close} />
      ) : (
        <ApplicationDialog key={state.key} open={state.open} stages={meta.stages} programs={meta.programs} onClose={close} />
      ))}
    </AppFormCtx.Provider>
  );
}

/** Choose a common reason or type another. */
function LostReasonField({ value, onChange, error }: { value: string; onChange: (v: string) => void; error?: string }) {
  const preset = (LOST_REASONS as readonly string[]).includes(value);
  const [other, setOther] = useState(!!value && !preset);
  return (
    <>
      <Field label="Reason lost" required error={other ? undefined : error}>
        {(p) => (
          <Select
            {...p}
            value={other ? "__other" : value}
            onChange={(e) => {
              const v = e.target.value;
              setOther(v === "__other");
              onChange(v === "__other" ? "" : v);
            }}
          >
            <option value="">Choose a reason…</option>
            {LOST_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
            <option value="__other">Other…</option>
          </Select>
        )}
      </Field>
      {other && (
        <Field label="Other reason" required error={error}>
          {(p) => <Input {...p} value={value} maxLength={200} autoFocus placeholder="e.g. Family relocating abroad" onChange={(e) => onChange(e.target.value)} />}
        </Field>
      )}
    </>
  );
}

function LostDialog({ opp, stageId, programs, onClose }: { opp: Opportunity; stageId: string; programs: Program[]; onClose: () => void }) {
  const session = useSession();
  const toast = useToast();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);
  if (session.status !== "signedIn") return null;
  const program = programs.find((p) => p.id === opp.programId);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) return setError("Choose or type a reason");
    setSaving(true);
    try {
      await session.repo.moveOpportunity(opp.id, stageId, { lostReason: reason });
      toast("Marked as lost");
      onClose();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog
      open
      onClose={onClose}
      size="sm"
      title="Mark application as lost"
      description={`Why didn't the ${program?.name ?? "programme"} application go ahead? This helps the team see where students drop out.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="lost-form" variant="danger" disabled={saving}>
            {saving ? "Saving…" : "Mark as lost"}
          </Button>
        </>
      }
    >
      <form id="lost-form" onSubmit={submit} noValidate className="grid gap-4">
        <LostReasonField
          value={reason}
          error={error}
          onChange={(v) => {
            setReason(v);
            setError(undefined);
          }}
        />
      </form>
    </Dialog>
  );
}

function ApplicationDialog({
  open,
  stages,
  programs,
  onClose,
}: {
  open: Exclude<Open, { mode: "lost" }>;
  stages: OpportunityStage[];
  programs: Program[];
  onClose: () => void;
}) {
  const session = useSession();
  const toast = useToast();
  const editing = open.mode === "edit" ? open.opp : null;
  const [lead, setLead] = useState<Lead | null>(open.mode === "create" ? (open.lead ?? null) : null);
  const initialProgram = editing?.programId ?? (open.mode === "create" ? (open.lead?.programId ?? "") : "");
  const [programId, setProgramId] = useState(initialProgram);
  const feeOf = (id: string) => programs.find((p) => p.id === id)?.fee;
  const [fee, setFee] = useState(String(editing?.value ?? feeOf(initialProgram) ?? ""));
  const [feeTouched, setFeeTouched] = useState(!!editing);
  const [closeDate, setCloseDate] = useState(editing ? toDateInput(editing.expectedCloseDate) : toDateInput(addDays(new Date(), 60).toISOString()));
  const [stageId, setStageId] = useState(editing?.stageId ?? "");
  const [probability, setProbability] = useState(String(editing?.probability ?? ""));
  const [reason, setReason] = useState(editing?.lostReason ?? "");
  const [ownerId, setOwnerId] = useState(editing?.ownerId ?? "");
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [saving, setSaving] = useState(false);

  const repo = session.status === "signedIn" ? session.repo : null;
  const user = session.status === "signedIn" ? session.user : null;

  useEffect(() => {
    if (editing && repo) repo.getLead(editing.leadId).then(setLead);
  }, [editing, repo]);

  if (!repo || !user) return null;
  const owners = assignableUsers(user, session.users);
  const current = editing ? session.users.find((u) => u.id === editing.ownerId) : undefined;
  if (current && !owners.some((u) => u.id === current.id)) owners.unshift(current);
  const stage = stages.find((s) => s.id === stageId);
  const clear = (k: string) => setErrors((e) => ({ ...e, [k]: undefined }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const next: Record<string, string> = {};
    if (!lead) next.leadId = "Choose a student";
    if (!programId) next.programId = "Choose a programme";
    const value = Number(fee);
    if (programId && (fee.trim() === "" || !Number.isInteger(value) || value < 0)) next.value = "Enter the fee in whole rupees";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(closeDate)) next.expectedCloseDate = "Choose a date";
    const prob = Number(probability);
    if (editing && (probability.trim() === "" || !Number.isInteger(prob) || prob < 0 || prob > 100)) next.probability = "Use 0 to 100";
    if (editing && stage?.type === "LOST" && !reason.trim()) next.lostReason = "Choose or type a reason";
    if (Object.keys(next).length) return setErrors(next);
    setSaving(true);
    try {
      if (editing) {
        const stageChanged = stageId !== editing.stageId;
        const reasonChanged = stage?.type === "LOST" && reason.trim() !== (editing.lostReason ?? "");
        const probChanged = prob !== editing.probability;
        if (stageChanged || reasonChanged) await repo.moveOpportunity(editing.id, stageId, { lostReason: reason });
        await repo.updateOpportunity(editing.id, {
          programId,
          value,
          expectedCloseDate: closeDate,
          // A stage change resets probability to the stage default unless the user also changed it.
          ...(probChanged || !stageChanged ? { probability: prob } : {}),
          ...(owners.length ? { ownerId } : {}),
        });
        toast("Application updated");
      } else {
        await repo.createOpportunity({
          leadId: lead!.id,
          programId,
          value,
          expectedCloseDate: closeDate,
          ...(owners.length && ownerId ? { ownerId } : {}),
        });
        toast("Application started");
      }
      onClose();
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const byLevel = (level: Program["level"]) => programs.filter((p) => p.level === level);
  const levels = [...new Set(programs.map((p) => p.level))];

  return (
    <Dialog
      open
      onClose={onClose}
      title={editing ? "Edit application" : "New application"}
      description={editing ? undefined : "Starts in Application Started. The student moves to the Application Started stage if they're behind."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form="application-form" disabled={saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Start application"}
          </Button>
        </>
      }
    >
      <form id="application-form" onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="Student" required error={errors.leadId} className="sm:col-span-2">
          {(p) =>
            editing ? (
              <Input id={p.id} value={lead ? `${lead.firstName} ${lead.lastName}` : "…"} disabled />
            ) : (
              <LeadPicker
                repo={repo}
                id={p.id}
                invalid={!!errors.leadId}
                value={lead}
                onChange={(l) => {
                  setLead(l);
                  clear("leadId");
                  // Default to the programme the student enquired about.
                  if (l?.programId && !programId) {
                    setProgramId(l.programId);
                    if (!feeTouched) setFee(String(feeOf(l.programId) ?? ""));
                  }
                }}
              />
            )
          }
        </Field>
        <Field label="Programme" required error={errors.programId}>
          {(p) => (
            <Select
              {...p}
              value={programId}
              onChange={(e) => {
                setProgramId(e.target.value);
                clear("programId");
                if (!feeTouched) setFee(String(feeOf(e.target.value) ?? ""));
              }}
            >
              <option value="">Choose a programme…</option>
              {levels.map((level) => (
                <optgroup key={level} label={level === "UG" ? "Undergraduate" : level === "PG" ? "Postgraduate" : level}>
                  {byLevel(level).map((pr) => (
                    <option key={pr.id} value={pr.id}>
                      {pr.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label="Fee (₹)"
          required
          error={errors.value}
          hint={programId && feeOf(programId) !== undefined && Number(fee) !== feeOf(programId) ? `Standard fee ${formatInr(feeOf(programId)!)}` : undefined}
        >
          {(p) => (
            <Input
              {...p}
              type="number"
              inputMode="numeric"
              min={0}
              step={1000}
              value={fee}
              onChange={(e) => {
                setFee(e.target.value);
                setFeeTouched(true);
                clear("value");
              }}
            />
          )}
        </Field>
        <Field label="Expected decision" required error={errors.expectedCloseDate}>
          {(p) => (
            <Input
              {...p}
              type="date"
              value={closeDate}
              onChange={(e) => {
                setCloseDate(e.target.value);
                clear("expectedCloseDate");
              }}
            />
          )}
        </Field>
        {editing && (
          <>
            <Field label="Stage">
              {(p) => (
                <Select
                  {...p}
                  value={stageId}
                  onChange={(e) => {
                    const s = stages.find((x) => x.id === e.target.value);
                    setStageId(e.target.value);
                    if (s) setProbability(String(s.probability));
                    clear("lostReason");
                  }}
                >
                  {stages.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label="Probability (%)" error={errors.probability} hint="Resets to the stage default when the stage changes">
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  value={probability}
                  onChange={(e) => {
                    setProbability(e.target.value);
                    clear("probability");
                  }}
                />
              )}
            </Field>
            {stage?.type === "LOST" && (
              <div className="grid gap-4 sm:col-span-2 sm:grid-cols-2">
                <LostReasonField
                  value={reason}
                  error={errors.lostReason}
                  onChange={(v) => {
                    setReason(v);
                    clear("lostReason");
                  }}
                />
              </div>
            )}
          </>
        )}
        {owners.length > 0 && (
          <Field label="Owner" hint={editing ? undefined : "Defaults to the student's owner"}>
            {(p) => (
              <Select {...p} value={ownerId} onChange={(e) => setOwnerId(e.target.value)}>
                {!editing && <option value="">Student&apos;s owner</option>}
                {owners.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.id === user.id ? " (you)" : ""}
                    {u.active ? "" : " (inactive)"}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
      </form>
    </Dialog>
  );
}
