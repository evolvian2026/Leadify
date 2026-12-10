import type { Lead, User } from "../types";

/**
 * Which lead owners a user may see.
 * - ADMIN: everything.
 * - MANAGER: leads owned by members of their team (including themselves) and
 *   unassigned leads, so they can assign them.
 * - REP (counsellor): only leads they own.
 */
export type OwnerScope = "ALL" | Set<string | null>;

export function ownerScope(viewer: User, users: User[]): OwnerScope {
  if (viewer.role === "ADMIN") return "ALL";
  if (viewer.role === "MANAGER") {
    const ids = new Set<string | null>(users.filter((u) => u.teamId && u.teamId === viewer.teamId).map((u) => u.id));
    ids.add(viewer.id);
    ids.add(null);
    return ids;
  }
  return new Set([viewer.id]);
}

export function inScope(scope: OwnerScope, ownerId: string | null): boolean {
  return scope === "ALL" || scope.has(ownerId);
}

export function canViewLead(viewer: User, users: User[], lead: Pick<Lead, "ownerId">): boolean {
  return inScope(ownerScope(viewer, users), lead.ownerId);
}

export function canManageSettings(viewer: User): boolean {
  return viewer.role === "ADMIN";
}

export const ROLE_LABELS: Record<User["role"], string> = {
  ADMIN: "Admin",
  MANAGER: "Manager",
  REP: "Counsellor",
};
