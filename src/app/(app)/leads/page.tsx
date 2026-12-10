"use client";

import Link from "next/link";
import { useSignedIn } from "@/components/session-provider";
import { ComingSoon, PageHeader } from "@/components/page";
import { leadHref } from "@/components/shell/global-search";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useAsync } from "@/lib/hooks";
import { formatDate, formatNumber } from "@/lib/utils";

export default function LeadsPage() {
  const { repo, users } = useSignedIn();
  const data = useAsync(async () => {
    const [page, stages] = await Promise.all([repo.listLeads({ pageSize: 25 }), repo.listStages()]);
    return { ...page, stageName: Object.fromEntries(stages.map((s) => [s.id, s.name])) };
  }, [repo]);
  const owner = Object.fromEntries(users.map((u) => [u.id, u.name]));

  return (
    <>
      <PageHeader title="Leads" description={data ? `${formatNumber(data.total)} students you can see` : "Loading…"} />
      <div className="mb-4">
        <ComingSoon milestone="M2">
          The full lead grid: choose columns, filters, sorting, saved views, bulk actions, create and edit, CSV import and export.
        </ComingSoon>
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-left text-xs text-zinc-500">
            <tr className="border-b border-zinc-100 dark:border-zinc-800">
              <th className="px-4 py-2 font-medium">Name</th>
              <th className="px-4 py-2 font-medium">Stage</th>
              <th className="px-4 py-2 font-medium">Owner</th>
              <th className="px-4 py-2 font-medium">Source</th>
              <th className="px-4 py-2 font-medium">Created</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {data?.rows.map((l) => (
              <tr key={l.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/50">
                <td className="px-4 py-2">
                  <Link href={leadHref(l.id)} className="font-medium text-indigo-600 hover:underline dark:text-indigo-300">
                    {l.firstName} {l.lastName}
                  </Link>
                </td>
                <td className="px-4 py-2">
                  <Badge>{data.stageName[l.stageId]}</Badge>
                </td>
                <td className="px-4 py-2">{l.ownerId ? owner[l.ownerId] : <span className="text-zinc-400">Unassigned</span>}</td>
                <td className="px-4 py-2">{l.source}</td>
                <td className="px-4 py-2 whitespace-nowrap">{formatDate(l.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </>
  );
}
