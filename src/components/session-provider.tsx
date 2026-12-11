"use client";

import { createContext, startTransition, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { loadRepository, ScopedRepository, type Repository } from "@/lib/data";
import type { Team, User } from "@/lib/types";

const KEY = "leadify.session.userId";

type Session =
  | { status: "loading"; user: null; repo: null }
  | { status: "signedOut"; user: null; repo: null }
  | { status: "signedIn"; user: User; repo: ScopedRepository };

type SessionContext = Session & {
  /** All users and teams, for the demo sign-in screen and for showing names. */
  users: User[];
  teams: Team[];
  /** Increases after every data change; add it to effect dependencies to refresh. */
  version: number;
  signIn: (userId: string) => void;
  signOut: () => void;
};

const Ctx = createContext<SessionContext | null>(null);

/**
 * Demo sign-in for the static (GitHub Pages) build: the user picks who to sign
 * in as, and the choice is kept in localStorage. Replaced by real
 * authentication when the backend moves to AWS.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [base, setBase] = useState<Repository | null>(null);
  const [users, setUsers] = useState<User[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [userId, setUserId] = useState<string | null | undefined>(undefined);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    loadRepository().then(async (repo) => {
      const [u, t] = await Promise.all([repo.listUsers(), repo.listTeams()]);
      if (cancelled) return;
      const saved = localStorage.getItem(KEY);
      // Low priority, so it can't interrupt React attaching to the pre-rendered page.
      startTransition(() => {
        setBase(repo);
        setUsers(u);
        setTeams(t);
        setUserId(u.some((x) => x.id === saved && x.active) ? saved : null);
      });
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => base?.subscribe(() => setVersion((v) => v + 1)), [base]);

  // Admins can edit users and teams, so refresh them after changes.
  useEffect(() => {
    if (!base || version === 0) return;
    let cancelled = false;
    Promise.all([base.listUsers(), base.listTeams()]).then(([u, t]) => {
      if (cancelled) return;
      setUsers(u);
      setTeams(t);
    });
    return () => {
      cancelled = true;
    };
  }, [base, version]);

  const signIn = useCallback(
    (id: string) => {
      if (!users.find((x) => x.id === id)?.active) return;
      localStorage.setItem(KEY, id);
      setUserId(id);
    },
    [users],
  );

  const signOut = useCallback(() => {
    localStorage.removeItem(KEY);
    setUserId(null);
  }, []);

  const found = users.find((u) => u.id === userId);
  // Keep the same user (and scoped repository) until something about them really changes.
  const userKey = found ? JSON.stringify(found) : "";
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const user = useMemo(() => found, [userKey]);
  const repo = useMemo(() => (base && user ? new ScopedRepository(base, user) : null), [base, user]);

  const value = useMemo<SessionContext>(() => {
    const common = { users, teams, version, signIn, signOut };
    if (userId === undefined) return { ...common, status: "loading", user: null, repo: null };
    if (!user || !repo) return { ...common, status: "signedOut", user: null, repo: null };
    return { ...common, status: "signedIn", user, repo };
  }, [users, teams, version, signIn, signOut, userId, user, repo]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession(): SessionContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useSession must be used inside SessionProvider");
  return ctx;
}

/** For screens inside the signed-in app shell. */
export function useSignedIn() {
  const s = useSession();
  if (s.status !== "signedIn") throw new Error("useSignedIn used outside the signed-in app");
  return s;
}
