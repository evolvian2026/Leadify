import { DEFAULT_SCORING, type Activity, type Lead, type ScoringSettings } from "./types";

/** Rule-based quality score (0–100): how complete and promising the enquiry is. */
export function qualityScore(
  lead: Pick<Lead, "email" | "phone" | "source" | "programId" | "qualification">,
  rules: ScoringSettings["quality"] = DEFAULT_SCORING.quality,
): number {
  let score = 0;
  if (lead.email) score += rules.email;
  if (lead.phone) score += rules.phone;
  if (lead.programId) score += rules.program;
  score += rules.qualification[lead.qualification] ?? 0;
  score += rules.source[lead.source] ?? 0;
  return Math.min(100, score);
}

/** The most a lead can score with these rules, so admins can see if 100 is reachable. */
export function maxQualityScore(rules: ScoringSettings["quality"]): number {
  return rules.email + rules.phone + rules.program + Math.max(...Object.values(rules.qualification)) + Math.max(...Object.values(rules.source));
}

const DAY_MS = 86_400_000;

/**
 * Engagement score (0–100): activities in the scoring window, weighted by type
 * and fading linearly with age.
 */
export function engagementScore(
  activities: Pick<Activity, "type" | "createdAt">[],
  now: Date,
  rules: ScoringSettings["engagement"] = DEFAULT_SCORING.engagement,
): number {
  let score = 0;
  for (const a of activities) {
    const ageDays = (now.getTime() - new Date(a.createdAt).getTime()) / DAY_MS;
    if (ageDays < 0 || ageDays > rules.windowDays) continue;
    score += (rules.activity[a.type] ?? 0) * (1 - ageDays / rules.windowDays);
  }
  return Math.min(100, Math.round(score));
}
