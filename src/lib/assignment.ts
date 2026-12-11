import type { AssignmentSettings, Lead, Program, RoutingRule, User } from "./types";

export const ROUTING_FIELD_LABELS: Record<RoutingRule["field"], string> = {
  programLevel: "Programme level",
  qualification: "Qualification",
  source: "Lead source",
};

/** The team a lead should go to: the first matching rule, otherwise the default team. */
export function routeTeam(
  lead: Pick<Lead, "programId" | "qualification" | "source">,
  settings: Pick<AssignmentSettings, "rules" | "defaultTeamId">,
  programs: Program[],
): { teamId: string; ruleId: string | null } {
  const level = lead.programId ? programs.find((p) => p.id === lead.programId)?.level : undefined;
  for (const r of settings.rules) {
    const value = r.field === "programLevel" ? level : r.field === "qualification" ? lead.qualification : lead.source;
    if (value === r.value) return { teamId: r.teamId, ruleId: r.id };
  }
  return { teamId: settings.defaultTeamId, ruleId: null };
}

export type SkipReason = "inactive" | "paused" | "full";

/** Counsellors in a team, in a stable order, with why each one can't take a lead right now. */
export function teamCounsellors(
  teamId: string,
  users: User[],
  openCounts: Map<string, number>,
  settings: Pick<AssignmentSettings, "pausedUserIds">,
): { user: User; open: number; skip: SkipReason | null }[] {
  return users
    .filter((u) => u.role === "REP" && u.teamId === teamId)
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((user) => {
      const open = openCounts.get(user.id) ?? 0;
      const skip: SkipReason | null = !user.active ? "inactive" : settings.pausedUserIds.includes(user.id) ? "paused" : open >= user.maxOpenLeads ? "full" : null;
      return { user, open, skip };
    });
}

/**
 * Picks who gets the next lead in a team, or null if nobody can take one.
 * Round robin takes the next available counsellor after the last one given a
 * lead; least loaded takes whoever has the fewest open leads (ties go round robin).
 */
export function pickCounsellor(
  teamId: string,
  users: User[],
  openCounts: Map<string, number>,
  settings: Pick<AssignmentSettings, "method" | "pausedUserIds" | "lastAssigned">,
): User | null {
  const all = teamCounsellors(teamId, users, openCounts, settings);
  if (!all.length) return null;
  const last = all.findIndex((c) => c.user.id === settings.lastAssigned[teamId]);
  // Rotate so the counsellor after the last one comes first.
  const rotated = [...all.slice(last + 1), ...all.slice(0, last + 1)].filter((c) => !c.skip);
  if (!rotated.length) return null;
  if (settings.method === "LEAST_LOADED") {
    const min = Math.min(...rotated.map((c) => c.open));
    return rotated.find((c) => c.open === min)!.user;
  }
  return rotated[0].user;
}

/** Open leads per owner. */
export function openLeadCounts(leads: Pick<Lead, "ownerId" | "stageId">[], openStages: Set<string>): Map<string, number> {
  const m = new Map<string, number>();
  for (const l of leads) if (l.ownerId && openStages.has(l.stageId)) m.set(l.ownerId, (m.get(l.ownerId) ?? 0) + 1);
  return m;
}
