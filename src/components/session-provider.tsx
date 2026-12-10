"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { getRepository, ScopedRepository } from "@/lib/data";
import type { User } from "@/lib/types";

const KEY = "leadify.session.userId";

type Session =
  | { status: "loading"; user: null; repo: null }
  | { status: "signedOut"; user: null; repo: null }
  | { status: "signedIn"; user: User; repo: ScopedRepository };

type SessionContext = Session & {
  /** All users, for the demo sign-in screen and for showing owner names. */
  users: User[];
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
  const [users, setUsers] = useState<User[]>([]);
  const [userId, setUserId] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    getRepository()
      .listUsers()
      .then((list) => {
        setUsers(list);
        const saved = localStorage.getItem(KEY);
        setUserId(list.some((u) => u.id === saved && u.active) ? saved : null);
      });
  }, []);

  const signIn = useCallback(
    (id: string) => {
      const u = users.find((x) => x.id === id);
      if (!u?.active) return;
      localStorage.setItem(KEY, id);
      setUserId(id);
    },
    [users],
  );

  const signOut = useCallback(() => {
    localStorage.removeItem(KEY);
    setUserId(null);
  }, []);

  const value = useMemo<SessionContext>(() => {
    const base = { users, signIn, signOut };
    if (userId === undefined) return { ...base, status: "loading", user: null, repo: null };
    const user = users.find((u) => u.id === userId);
    if (!user) return { ...base, status: "signedOut", user: null, repo: null };
    return { ...base, status: "signedIn", user, repo: new ScopedRepository(getRepository(), user) };
  }, [users, userId, signIn, signOut]);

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
