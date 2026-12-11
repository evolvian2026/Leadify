"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { useSignedIn } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Logo } from "./logo";
import { isActive, NAV } from "./nav";

const REFRESH_MS = 60_000;

/** Open overdue tasks: a counsellor's own, or all in scope for managers and admins. */
function useOverdueCount() {
  const { repo, user, version } = useSignedIn();
  const [count, setCount] = useState(0);
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const now = new Date().toISOString();
      const tasks = await repo.listTasks({ status: "OPEN", assigneeId: user.role === "REP" ? user.id : undefined });
      if (!cancelled) setCount(tasks.filter((t) => t.dueAt < now).length);
    };
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [repo, user, version]);
  return count;
}

function NavLinks({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user } = useSignedIn();
  const overdue = useOverdueCount();
  return (
    <nav aria-label="Main" className="flex flex-col gap-1">
      {NAV.filter((n) => !n.roles || n.roles.includes(user.role)).map(({ href, label, icon: Icon }) => {
        const active = isActive(pathname, href);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium transition-colors",
              active
                ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100",
            )}
          >
            <Icon className="h-4 w-4" aria-hidden />
            <span className="flex-1">{label}</span>
            {href === "/tasks" && overdue > 0 && (
              <span
                className="rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] leading-none font-semibold text-white tabular-nums"
                aria-label={`${overdue} overdue`}
                title={`${overdue} overdue`}
              >
                {overdue > 99 ? "99+" : overdue}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}

export function Sidebar() {
  return (
    <aside className="hidden w-60 shrink-0 flex-col gap-6 border-r border-zinc-200 bg-white px-3 py-4 md:flex dark:border-zinc-800 dark:bg-zinc-950">
      <div className="px-3">
        <Logo />
      </div>
      <NavLinks />
    </aside>
  );
}

export function MobileSidebar({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 md:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="absolute inset-y-0 left-0 flex w-64 flex-col gap-6 bg-white px-3 py-4 shadow-xl dark:bg-zinc-950">
        <div className="flex items-center justify-between px-3">
          <Logo />
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close navigation">
            <X className="h-5 w-5" />
          </Button>
        </div>
        <NavLinks onNavigate={onClose} />
      </div>
    </div>
  );
}
