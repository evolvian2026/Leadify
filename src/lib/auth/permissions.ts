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

export type Action = "lead.create" | "lead.edit" | "lead.assign" | "lead.delete" | "lead.import" | "lead.export" | "view.share" | "settings.manage";

/** What each role may do. Data scope still applies on top (see ScopedRepository). */
const ALLOWED: Record<Action, User["role"][]> = {
  "lead.create": ["ADMIN", "MANAGER", "REP"],
  "lead.edit": ["ADMIN", "MANAGER", "REP"],
  "lead.assign": ["ADMIN", "MANAGER"],
  "lead.delete": ["ADMIN", "MANAGER"],
  "lead.import": ["ADMIN", "MANAGER"],
  "lead.export": ["ADMIN", "MANAGER", "REP"],
  "view.share": ["ADMIN", "MANAGER"],
  "settings.manage": ["ADMIN"],
};

export function can(viewer: User, action: Action): boolean {
  return ALLOWED[action].includes(viewer.role);
}

/** Active users the viewer may give leads to (empty if they can't assign). */
export function assignableUsers(viewer: User, users: User[]): User[] {
  if (!can(viewer, "lead.assign")) return [];
  const scope = ownerScope(viewer, users);
  return users.filter((u) => u.active && inScope(scope, u.id)).sort((a, b) => a.name.localeCompare(b.name));
}
