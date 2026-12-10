import type { Activity, ActivityType, Lead, LeadSource } from "./types";

const SOURCE_POINTS: Record<LeadSource, number> = {
  Referral: 30,
  "Walk-in": 30,
  "Education Fair": 25,
  "School Partnership": 25,
  Website: 20,
  "Education Portal": 15,
  "Google Ads": 15,
  Instagram: 10,
  Facebook: 10,
};

/** Rule-based quality score (0–100): how complete and promising the enquiry is. */
export function qualityScore(lead: Pick<Lead, "email" | "phone" | "source" | "programId" | "qualification">): number {
  let score = 0;
  if (lead.email) score += 20;
  if (lead.phone) score += 25;
  if (lead.programId) score += 15;
  if (lead.qualification !== "Working Professional") score += 10;
  score += SOURCE_POINTS[lead.source];
  return Math.min(100, score);
}

const ACTIVITY_POINTS: Record<ActivityType, number> = {
  MEETING: 25,
  CALL: 15,
  EMAIL: 8,
  NOTE: 3,
  STAGE_CHANGE: 5,
  SYSTEM: 0,
};

const DAY_MS = 86_400_000;

/**
 * Engagement score (0–100): activities in the last 30 days, weighted by type
 * and decaying linearly with age.
 */
export function engagementScore(activities: Pick<Activity, "type" | "createdAt">[], now: Date): number {
  let score = 0;
  for (const a of activities) {
    const ageDays = (now.getTime() - new Date(a.createdAt).getTime()) / DAY_MS;
    if (ageDays < 0 || ageDays > 30) continue;
    score += ACTIVITY_POINTS[a.type] * (1 - ageDays / 30);
  }
  return Math.min(100, Math.round(score));
}
