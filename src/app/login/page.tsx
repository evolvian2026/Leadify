"use client";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { useSession } from "@/components/session-provider";
import { Logo } from "@/components/shell/logo";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { ROLE_LABELS } from "@/lib/auth/permissions";
import { getRepository } from "@/lib/data";
import type { Role } from "@/lib/types";

const ROLE_ORDER: Role[] = ["ADMIN", "MANAGER", "REP"];
const ROLE_HELP: Record<Role, string> = {
  ADMIN: "Sees everything and manages settings",
  MANAGER: "Sees their team’s and unassigned leads",
  REP: "Sees only their own leads and tasks",
};

function safeNext(next: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/login") ? next : "/";
}

function LoginScreen() {
  const { status, users, signIn } = useSession();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));

  useEffect(() => {
    if (status === "signedIn" && !params.has("switch")) router.replace(next);
  }, [status, router, next, params]);

  const [teams, setTeams] = useState<Record<string, string>>({});
  useEffect(() => {
    getRepository()
      .listTeams()
      .then((t) => setTeams(Object.fromEntries(t.map((x) => [x.id, x.name]))));
  }, []);

  return (
    <div className="flex min-h-screen items-start justify-center px-4 py-12 sm:items-center">
      <div className="w-full max-w-2xl">
        <div className="mb-8 flex flex-col items-center text-center">
          <Logo />
          <h1 className="mt-6 text-2xl font-semibold tracking-tight">Sign in to the demo</h1>
          <p className="mt-2 max-w-md text-sm text-zinc-500">
            Pick a person to sign in as. Each role sees different data. This demo keeps all data in your browser.
          </p>
        </div>

        {status === "loading" ? (
          <p className="text-center text-sm text-zinc-500" role="status">
            Loading…
          </p>
        ) : (
          <div className="space-y-6">
            {ROLE_ORDER.map((role) => (
              <section key={role} aria-labelledby={`role-${role}`}>
                <div className="mb-2 flex items-baseline gap-2">
                  <h2 id={`role-${role}`} className="text-sm font-semibold">
                    {ROLE_LABELS[role]}
                    {role !== "ADMIN" && "s"}
                  </h2>
                  <p className="text-xs text-zinc-500">{ROLE_HELP[role]}</p>
                </div>
                <Card className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {users
                    .filter((u) => u.role === role)
                    .map((u) => (
                      <button
                        key={u.id}
                        type="button"
                        disabled={!u.active}
                        onClick={() => {
                          signIn(u.id);
                          router.replace(next);
                        }}
                        className="group flex w-full items-center gap-3 px-4 py-3 text-left first:rounded-t-xl last:rounded-b-xl hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-50 dark:hover:bg-zinc-800/60"
                      >
                        <Avatar name={u.name} />
                        <span className="min-w-0 flex-1">
                          <span className="block text-sm font-medium">{u.name}</span>
                          <span className="block truncate text-xs text-zinc-500">
                            {u.teamId ? teams[u.teamId] : "All teams"}
                          </span>
                        </span>
                        {u.active ? (
                          <ArrowRight className="h-4 w-4 text-zinc-300 group-hover:text-indigo-500" aria-hidden />
                        ) : (
                          <Badge>Inactive</Badge>
                        )}
                      </button>
                    ))}
                </Card>
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense>
      <LoginScreen />
    </Suspense>
  );
}
