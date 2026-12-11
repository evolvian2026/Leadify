"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { useSession } from "@/components/session-provider";
import { leadHref } from "@/components/shell/global-search";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field, Input, Select } from "@/components/ui/input";
import { errorMessage, useToast } from "@/components/ui/toast";
import { assignableUsers } from "@/lib/auth/permissions";
import type { DuplicateMatch } from "@/lib/data";
import { cleanValues } from "@/lib/custom-fields";
import { LeadInput, QUALIFICATIONS, type CustomField, type Lead, type Program, type Stage } from "@/lib/types";

type FormValues = {
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  qualification: string;
  programId: string;
  intake: string;
  source: string;
  stageId: string;
  ownerId: string;
};

const EMPTY: FormValues = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  city: "",
  state: "",
  qualification: "Class 12",
  programId: "",
  intake: "",
  source: "",
  stageId: "",
  ownerId: "",
};

/** Custom field values as edited: text for inputs, booleans for checkboxes. */
type CustomDraft = Record<string, string | boolean>;

function customFromLead(fields: CustomField[], lead: Lead | null): CustomDraft {
  const out: CustomDraft = {};
  for (const f of fields) {
    const v = lead?.customFields[f.id];
    out[f.id] = f.type === "CHECKBOX" ? v === true : v === null || v === undefined ? "" : String(v);
  }
  return out;
}

function fromLead(l: Lead): FormValues {
  return {
    firstName: l.firstName,
    lastName: l.lastName,
    email: l.email ?? "",
    phone: l.phone ?? "",
    city: l.city,
    state: l.state,
    qualification: l.qualification,
    programId: l.programId ?? "",
    intake: l.intake,
    source: l.source,
    stageId: l.stageId,
    ownerId: l.ownerId ?? "",
  };
}

/** Intakes offered in the form: the next five Jan/Jul intakes plus any value already on the lead. */
function intakeOptions(current: string): string[] {
  const now = new Date();
  const out: string[] = [];
  for (let y = now.getFullYear(); out.length < 5; y++) {
    for (const m of ["Jan", "Jul"]) {
      const start = new Date(`${m} 1, ${y}`);
      if (start > now && out.length < 5) out.push(`${m} ${y}`);
    }
  }
  return current && !out.includes(current) ? [current, ...out] : out;
}

type Ctx = { openCreate: () => void; openEdit: (lead: Lead) => void };
const LeadFormCtx = createContext<Ctx | null>(null);

export function useLeadForm() {
  const ctx = useContext(LeadFormCtx);
  if (!ctx) throw new Error("useLeadForm must be used inside LeadFormProvider");
  return ctx;
}

/** Hosts the create/edit lead dialog so any screen (or the top bar) can open it. */
export function LeadFormProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ open: boolean; lead: Lead | null; key: number }>({ open: false, lead: null, key: 0 });
  const openCreate = useCallback(() => setState((s) => ({ open: true, lead: null, key: s.key + 1 })), []);
  const openEdit = useCallback((lead: Lead) => setState((s) => ({ open: true, lead, key: s.key + 1 })), []);
  const close = () => setState((s) => ({ ...s, open: false }));

  return (
    <LeadFormCtx.Provider value={{ openCreate, openEdit }}>
      {children}
      {state.open && <LeadFormDialog key={state.key} lead={state.lead} onClose={close} />}
    </LeadFormCtx.Provider>
  );
}

function LeadFormDialog({ lead, onClose }: { lead: Lead | null; onClose: () => void }) {
  const session = useSession();
  const toast = useToast();
  const router = useRouter();
  const [values, setValues] = useState<FormValues>(() => (lead ? fromLead(lead) : EMPTY));
  const [errors, setErrors] = useState<Partial<Record<keyof FormValues, string>>>({});
  const [saving, setSaving] = useState(false);
  const [dupes, setDupes] = useState<DuplicateMatch[]>([]);
  const [refs, setRefs] = useState<{ stages: Stage[]; programs: Program[]; autoAssign: boolean; sources: string[]; fields: CustomField[] }>({
    stages: [],
    programs: [],
    autoAssign: false,
    sources: [],
    fields: [],
  });
  const [custom, setCustom] = useState<CustomDraft>({});
  const [customErrors, setCustomErrors] = useState<Record<string, string>>({});

  const repo = session.status === "signedIn" ? session.repo : null;
  const user = session.status === "signedIn" ? session.user : null;

  useEffect(() => {
    if (!repo) return;
    Promise.all([repo.listStages(), repo.listPrograms(), repo.getSettings()]).then(([stages, programs, settings]) => {
      setRefs({ stages, programs, autoAssign: settings.assignment.enabled, sources: settings.sources, fields: settings.customFields });
      setCustom(customFromLead(settings.customFields, lead));
      // New leads start in the first open stage, from the first source unless Website is still offered.
      if (!lead) {
        setValues((v) => ({
          ...v,
          stageId: v.stageId || (stages.find((s) => s.type === "OPEN")?.id ?? ""),
          source: v.source || (settings.sources.includes("Website") ? "Website" : (settings.sources[0] ?? "")),
        }));
      }
    });
  }, [repo, lead]);

  // Warn about possible duplicates as email or phone is typed.
  useEffect(() => {
    if (!repo) return;
    const t = setTimeout(() => {
      repo.findDuplicates({ email: values.email, phone: values.phone }, lead?.id).then(setDupes);
    }, 300);
    return () => clearTimeout(t);
  }, [repo, values.email, values.phone, lead?.id]);

  if (!repo || !user) return null;
  const owners = assignableUsers(user, session.users);
  // Keep showing the current owner even if they can no longer be picked (e.g. deactivated).
  const currentOwner = lead?.ownerId ? session.users.find((u) => u.id === lead.ownerId) : undefined;
  if (currentOwner && !owners.some((u) => u.id === currentOwner.id)) owners.unshift(currentOwner);
  const canAssign = owners.length > 0;

  const set = (k: keyof FormValues) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [k]: e.target.value }));
    setErrors((er) => ({ ...er, [k]: undefined }));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = {
      ...values,
      programId: values.programId || null,
      ownerId: canAssign ? values.ownerId || null : (lead?.ownerId ?? user.id),
    };
    const parsed = LeadInput.safeParse(raw);
    const cErrors: Record<string, string> = {};
    for (const f of refs.fields) {
      const r = cleanValues([f], { [f.id]: custom[f.id] });
      if (r.errors.length) cErrors[f.id] = r.errors[0];
    }
    setCustomErrors(cErrors);
    if (!parsed.success || Object.keys(cErrors).length) {
      const next: typeof errors = {};
      for (const issue of parsed.success ? [] : parsed.error.issues) {
        const k = issue.path[0] as keyof FormValues;
        next[k] ??= issue.message;
      }
      setErrors(next);
      return;
    }
    setSaving(true);
    try {
      const { qualification, source, ...rest } = raw;
      const input = {
        ...rest,
        qualification: qualification as LeadInput["qualification"],
        source,
        customFields: Object.fromEntries(refs.fields.map((f) => [f.id, custom[f.id] ?? (f.type === "CHECKBOX" ? false : "")])),
      };
      if (lead) {
        await repo.updateLead(lead.id, input);
        toast("Lead updated");
        onClose();
      } else {
        const created = await repo.createLead(input);
        toast(`${created.firstName} ${created.lastName} added`);
        onClose();
        router.push(leadHref(created.id));
      }
    } catch (err) {
      toast(errorMessage(err), "error");
    } finally {
      setSaving(false);
    }
  };

  const formId = "lead-form";
  return (
    <Dialog
      open
      onClose={onClose}
      size="lg"
      title={lead ? `Edit ${lead.firstName} ${lead.lastName}` : "New lead"}
      description={lead ? undefined : "Add a prospective student. An email or a phone number is required."}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={saving}>
            {saving ? "Saving…" : lead ? "Save changes" : "Create lead"}
          </Button>
        </>
      }
    >
      <form id={formId} onSubmit={submit} noValidate className="grid gap-4 sm:grid-cols-2">
        <Field label="First name" required error={errors.firstName}>
          {(p) => <Input {...p} value={values.firstName} onChange={set("firstName")} autoComplete="off" />}
        </Field>
        <Field label="Last name" error={errors.lastName}>
          {(p) => <Input {...p} value={values.lastName} onChange={set("lastName")} autoComplete="off" />}
        </Field>
        <Field label="Email" error={errors.email}>
          {(p) => <Input {...p} type="email" value={values.email} onChange={set("email")} autoComplete="off" />}
        </Field>
        <Field label="Phone" error={errors.phone}>
          {(p) => <Input {...p} type="tel" value={values.phone} onChange={set("phone")} placeholder="+91 98765 43210" autoComplete="off" />}
        </Field>

        {dupes.length > 0 && (
          <div role="status" className="flex gap-3 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm sm:col-span-2 dark:border-amber-500/30 dark:bg-amber-500/10">
            <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden />
            <div>
              <p className="font-medium text-amber-900 dark:text-amber-200">Possible duplicate</p>
              <ul className="mt-1 space-y-0.5 text-amber-900/80 dark:text-amber-100/80">
                {dupes.slice(0, 3).map((d, i) => (
                  <li key={d.leadId ?? i}>
                    {d.leadId ? (
                      <Link href={leadHref(d.leadId)} onClick={onClose} className="font-medium underline">
                        {d.name}
                      </Link>
                    ) : (
                      <span>{d.name} (owned by someone outside your team)</span>
                    )}{" "}
                    has the same {d.matchedOn.join(" and ")}.
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <Field label="City">{(p) => <Input {...p} value={values.city} onChange={set("city")} />}</Field>
        <Field label="State">{(p) => <Input {...p} value={values.state} onChange={set("state")} />}</Field>
        <Field label="Qualification">
          {(p) => (
            <Select {...p} value={values.qualification} onChange={set("qualification")}>
              {QUALIFICATIONS.map((q) => (
                <option key={q}>{q}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Programme of interest">
          {(p) => (
            <Select {...p} value={values.programId} onChange={set("programId")}>
              <option value="">Not decided</option>
              {refs.programs.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Intake">
          {(p) => (
            <Select {...p} value={values.intake} onChange={set("intake")}>
              <option value="">Not decided</option>
              {intakeOptions(values.intake).map((i) => (
                <option key={i}>{i}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Source">
          {(p) => (
            <Select {...p} value={values.source} onChange={set("source")}>
              {(values.source && !refs.sources.includes(values.source) ? [values.source, ...refs.sources] : refs.sources).map((s) => (
                <option key={s}>{s}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Stage">
          {(p) => (
            <Select {...p} value={values.stageId} onChange={set("stageId")}>
              {refs.stages.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Owner" hint={canAssign ? undefined : "Leads you create are assigned to you."}>
          {(p) =>
            canAssign ? (
              <Select {...p} value={values.ownerId} onChange={set("ownerId")}>
                <option value="">{!lead && refs.autoAssign ? "Assign automatically" : "Unassigned"}</option>
                {owners.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                    {u.id === user.id ? " (you)" : ""}
                    {u.active ? "" : " (inactive)"}
                  </option>
                ))}
              </Select>
            ) : (
              <Input {...p} value={lead ? (session.users.find((u) => u.id === lead.ownerId)?.name ?? "Unassigned") : user.name} disabled />
            )
          }
        </Field>

        {refs.fields.length > 0 && (
          <fieldset className="grid gap-4 border-t border-zinc-100 pt-4 sm:col-span-2 sm:grid-cols-2 dark:border-zinc-800">
            <legend className="sr-only">More details</legend>
            <p className="-mb-2 text-xs font-medium tracking-wide text-zinc-500 uppercase sm:col-span-2">More details</p>
            {refs.fields.map((f) =>
              f.type === "CHECKBOX" ? (
                <label key={f.id} className="flex items-center gap-2 self-end pb-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-indigo-600"
                    checked={custom[f.id] === true}
                    onChange={(e) => setCustom((c) => ({ ...c, [f.id]: e.target.checked }))}
                  />
                  {f.label}
                </label>
              ) : (
                <Field key={f.id} label={f.label} error={customErrors[f.id]}>
                  {(p) =>
                    f.type === "SELECT" ? (
                      <Select {...p} value={String(custom[f.id] ?? "")} onChange={(e) => setCustom((c) => ({ ...c, [f.id]: e.target.value }))}>
                        <option value="">—</option>
                        {f.options.map((o) => (
                          <option key={o}>{o}</option>
                        ))}
                      </Select>
                    ) : (
                      <Input
                        {...p}
                        type={f.type === "DATE" ? "date" : "text"}
                        inputMode={f.type === "NUMBER" ? "decimal" : undefined}
                        value={String(custom[f.id] ?? "")}
                        onChange={(e) => {
                          setCustom((c) => ({ ...c, [f.id]: e.target.value }));
                          setCustomErrors((er) => ({ ...er, [f.id]: "" }));
                        }}
                      />
                    )
                  }
                </Field>
              ),
            )}
          </fieldset>
        )}
      </form>
    </Dialog>
  );
}
