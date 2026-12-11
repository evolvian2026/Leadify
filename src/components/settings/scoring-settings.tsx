"use client";

import { useState } from "react";
import { useSignedIn } from "@/components/session-provider";
import { ACTIVITY_META } from "@/components/lead/activity-meta";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { errorMessage, useToast } from "@/components/ui/toast";
import { maxQualityScore, qualityScore } from "@/lib/scoring";
import { DEFAULT_SCORING, QUALIFICATIONS, ScoringSettings as Schema, type Lead, type ScoringSettings as Scoring } from "@/lib/types";
import { cn, formatNumber } from "@/lib/utils";

/** Numbers are kept as typed text so a half-typed value doesn't jump. */
type Draft = Record<string, string>;
const ACTIVITY_TYPES = ["MEETING", "CALL", "EMAIL", "NOTE", "STAGE_CHANGE"] as const;

function toDraft(s: Scoring, sources: string[]): Draft {
  const d: Draft = { email: String(s.quality.email), phone: String(s.quality.phone), program: String(s.quality.program), windowDays: String(s.engagement.windowDays) };
  for (const q of QUALIFICATIONS) d[`q:${q}`] = String(s.quality.qualification[q]);
  for (const src of sources) d[`s:${src}`] = String(s.quality.source[src] ?? 0);
  for (const a of ACTIVITY_TYPES) d[`a:${a}`] = String(s.engagement.activity[a]);
  return d;
}

function fromDraft(d: Draft, sources: string[]): Scoring {
  const n = (k: string) => (d[k].trim() === "" ? NaN : Number(d[k]));
  return {
    quality: {
      email: n("email"),
      phone: n("phone"),
      program: n("program"),
      qualification: Object.fromEntries(QUALIFICATIONS.map((q) => [q, n(`q:${q}`)])) as Scoring["quality"]["qualification"],
      source: Object.fromEntries(sources.map((s) => [s, n(`s:${s}`)])),
    },
    engagement: {
      activity: { ...Object.fromEntries(ACTIVITY_TYPES.map((a) => [a, n(`a:${a}`)])), SYSTEM: 0 } as Scoring["engagement"]["activity"],
      windowDays: n("windowDays"),
    },
  };
}

export function ScoringSettings({ scoring, leads, sources }: { scoring: Scoring; leads: Lead[]; sources: string[] }) {
  const { repo } = useSignedIn();
  const toast = useToast();
  const [draft, setDraft] = useState(() => toDraft(scoring, sources));
  const [saving, setSaving] = useState(false);
  const saved = toDraft(scoring, sources);
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const parsed = Schema.safeParse(fromDraft(draft, sources));
  const errorKeys = new Set(
    parsed.success
      ? []
      : parsed.error.issues.map((i) => {
          const [group, field, key] = i.path as string[];
          if (field === "qualification") return `q:${key}`;
          if (field === "source") return `s:${key}`;
          if (field === "activity") return `a:${key}`;
          return group === "engagement" ? "windowDays" : field;
        }),
  );

  // Preview of the quality score on today's leads with the draft rules.
  const preview = (() => {
    if (!parsed.success || !leads.length) return null;
    let before = 0;
    let after = 0;
    let changed = 0;
    for (const l of leads) {
      const q = qualityScore(l, parsed.data.quality);
      before += l.qualityScore;
      after += q;
      if (q !== l.qualityScore) changed++;
    }
    return { before: Math.round(before / leads.length), after: Math.round(after / leads.length), changed, max: maxQualityScore(parsed.data.quality) };
  })();

  const save = async () => {
    if (!parsed.success) return toast("Fix the highlighted numbers first", "error");
    setSaving(true);
    try {
      const { updated } = await repo.updateScoringSettings(parsed.data);
      toast(`Scoring saved · ${formatNumber(updated)} ${updated === 1 ? "lead" : "leads"} rescored`);
    } catch (e) {
      toast(errorMessage(e), "error");
    } finally {
      setSaving(false);
    }
  };

  const num = (key: string, label: string, max = 100) => (
    <label key={key} className="flex items-center justify-between gap-3 py-1 text-sm">
      <span className="text-zinc-700 dark:text-zinc-300">{label}</span>
      <input
        type="number"
        min={0}
        max={max}
        aria-label={`${label} points`}
        aria-invalid={errorKeys.has(key) || undefined}
        value={draft[key]}
        onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
        className={cn(
          "h-8 w-20 rounded-md border bg-white px-2 text-right text-sm tabular-nums dark:bg-zinc-900",
          errorKeys.has(key) ? "border-red-500" : "border-zinc-200 dark:border-zinc-700",
        )}
      />
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="p-4">
          <h2 className="text-sm font-semibold">Quality: contact and interest</h2>
          <p className="mb-2 text-xs text-zinc-500">Points for what the enquiry tells you. Quality is capped at 100.</p>
          {num("email", "Has an email")}
          {num("phone", "Has a phone number")}
          {num("program", "Chose a programme")}
          <h3 className="mt-3 mb-1 text-xs font-medium text-zinc-500 uppercase">Qualification</h3>
          {QUALIFICATIONS.map((q) => num(`q:${q}`, q))}
        </Card>
        <Card className="p-4">
          <h2 className="text-sm font-semibold">Quality: lead source</h2>
          <p className="mb-2 text-xs text-zinc-500">Sources that convert better deserve more points.</p>
          {sources.map((s) => num(`s:${s}`, s))}
        </Card>
        <Card className="p-4">
          <h2 className="text-sm font-semibold">Engagement</h2>
          <p className="mb-2 text-xs text-zinc-500">Points per activity. Each activity counts in full today and fades to nothing by the end of the window.</p>
          {ACTIVITY_TYPES.map((a) => num(`a:${a}`, ACTIVITY_META[a].label))}
          <div className="mt-3 border-t border-zinc-100 pt-2 dark:border-zinc-800">{num("windowDays", "Window (days)", 365)}</div>
        </Card>
      </div>

      {!parsed.success && <p className="text-sm text-red-600 dark:text-red-400">Use whole numbers from 0 to 100, and a window of 1 to 365 days.</p>}
      {preview && (
        <Card className="p-4 text-sm" aria-live="polite">
          <p>
            Average quality score{" "}
            <span className="font-semibold tabular-nums">
              {preview.before}
              {preview.after !== preview.before && ` → ${preview.after}`}
            </span>
            {dirty && (
              <>
                {" "}
                · {formatNumber(preview.changed)} of {formatNumber(leads.length)} leads would change
              </>
            )}
          </p>
          <p className={cn("mt-1 text-xs", preview.max < 100 ? "text-amber-700 dark:text-amber-300" : "text-zinc-500")}>
            The best possible quality score is {Math.min(preview.max, 100)}
            {preview.max < 100 ? ", so no lead can reach 100." : "."}
          </p>
        </Card>
      )}

      <div className="sticky bottom-0 z-10 -mx-1 flex flex-wrap items-center justify-end gap-2 bg-zinc-50/90 px-1 py-2 backdrop-blur dark:bg-zinc-950/90">
        {dirty && <span className="mr-auto text-xs text-amber-700 dark:text-amber-300">Unsaved changes</span>}
        <Button variant="ghost" size="sm" onClick={() => setDraft(toDraft(DEFAULT_SCORING, sources))}>
          Use defaults
        </Button>
        <Button variant="secondary" size="sm" disabled={!dirty || saving} onClick={() => setDraft(saved)}>
          Discard
        </Button>
        <Button size="sm" disabled={!dirty || saving || !parsed.success} onClick={save}>
          {saving ? "Saving…" : "Save and rescore leads"}
        </Button>
      </div>
    </div>
  );
}
