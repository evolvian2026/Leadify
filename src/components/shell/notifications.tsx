"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { useSignedIn } from "@/components/session-provider";
import { Button } from "@/components/ui/button";
import { Popover } from "@/components/ui/popover";
import type { Lead, Task } from "@/lib/types";
import { dueLabel, startOfDay } from "@/lib/utils";
import { leadHref } from "./global-search";

const REFRESH_MS = 60_000;

/**
 * Task reminders. Counsellors see their own tasks that are overdue or due
 * today; managers and admins see those across the leads they can see.
 */
export function Notifications() {
  const { repo, user, version } = useSignedIn();
  const [items, setItems] = useState<{ task: Task; lead: Lead | null }[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const endOfToday = startOfDay(new Date());
      endOfToday.setDate(endOfToday.getDate() + 1);
      const tasks = (await repo.listTasks({ status: "OPEN", assigneeId: user.role === "REP" ? user.id : undefined }))
        .filter((t) => new Date(t.dueAt) < endOfToday)
        .sort((a, b) => a.dueAt.localeCompare(b.dueAt));
      const withLeads = await Promise.all(tasks.map(async (task) => ({ task, lead: await repo.getLead(task.leadId) })));
      if (!cancelled) setItems(withLeads);
    };
    load();
    const t = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, [repo, user, version]);

  const now = new Date();
  const overdue = items.filter((i) => new Date(i.task.dueAt) < now).length;

  return (
    <Popover
      className="w-80 p-0"
      trigger={(open, toggle) => (
        <Button
          variant="ghost"
          size="icon"
          onClick={toggle}
          aria-expanded={open}
          aria-label={`Notifications: ${items.length} tasks due`}
          className="relative"
        >
          <Bell className="h-5 w-5" />
          {items.length > 0 && (
            <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
              {items.length > 99 ? "99+" : items.length}
            </span>
          )}
        </Button>
      )}
    >
      {(close) => (
        <div>
          <div className="border-b border-zinc-100 px-4 py-3 dark:border-zinc-800">
            <p className="text-sm font-semibold">Task reminders</p>
            <p className="text-xs text-zinc-500">
              {items.length === 0
                ? "Nothing due today. Nice work."
                : `${overdue} overdue, ${items.length - overdue} due later today`}
            </p>
          </div>
          <ul className="max-h-80 overflow-y-auto py-1">
            {items.slice(0, 8).map(({ task, lead }) => (
              <li key={task.id}>
                <Link
                  href={lead ? leadHref(lead.id) : "/tasks"}
                  onClick={close}
                  className="block px-4 py-2 text-sm hover:bg-zinc-50 dark:hover:bg-zinc-800"
                >
                  <span className="block font-medium">
                    {task.title}
                    {lead && <span className="font-normal text-zinc-500"> · {lead.firstName} {lead.lastName}</span>}
                  </span>
                  <span className={new Date(task.dueAt) < now ? "text-xs text-red-600 dark:text-red-400" : "text-xs text-zinc-500"}>
                    {dueLabel(task.dueAt, now)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <Link
            href="/tasks"
            onClick={close}
            className="block border-t border-zinc-100 px-4 py-2 text-center text-sm font-medium text-indigo-600 hover:bg-zinc-50 dark:border-zinc-800 dark:text-indigo-300 dark:hover:bg-zinc-800"
          >
            View all tasks
          </Link>
        </div>
      )}
    </Popover>
  );
}
