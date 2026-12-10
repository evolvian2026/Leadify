"use client";

import { useEffect, useState } from "react";
import { getRepository } from "@/lib/data";

type Counts = Awaited<ReturnType<ReturnType<typeof getRepository>["counts"]>>;

const LABELS: Partial<Record<keyof Counts, string>> = {
  users: "Users",
  teams: "Teams",
  programs: "Programmes",
  leads: "Leads (students)",
  activities: "Activities",
  tasks: "Tasks",
  opportunities: "Applications",
};

export default function Home() {
  const [counts, setCounts] = useState<Counts | null>(null);

  useEffect(() => {
    getRepository().counts().then(setCounts);
  }, []);

  return (
    <main className="mx-auto max-w-3xl p-8">
      <h1 className="text-3xl font-semibold tracking-tight">Leadify</h1>
      <p className="mt-2 text-zinc-600 dark:text-zinc-400">
        Admissions CRM. Project setup (M0) is complete; the app shell and login arrive in M1.
      </p>

      <h2 className="mt-8 text-lg font-medium">Sample data loaded</h2>
      {counts ? (
        <dl className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          {Object.entries(LABELS).map(([key, label]) => (
            <div key={key} className="rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
              <dt className="text-sm text-zinc-500">{label}</dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums">
                {counts[key as keyof Counts].toLocaleString("en-IN")}
              </dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-4 text-zinc-500">Generating sample data…</p>
      )}
    </main>
  );
}
