"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { useSignedIn } from "@/components/session-provider";
import { ComingSoon, NoAccess, PageHeader } from "@/components/page";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { useAsync } from "@/lib/hooks";
import { formatDate } from "@/lib/utils";

function LeadView() {
  const id = useSearchParams().get("id") ?? "";
  const { repo, users } = useSignedIn();
  const data = useAsync(async () => {
    const [lead, stages, programs] = await Promise.all([repo.getLead(id), repo.listStages(), repo.listPrograms()]);
    return { lead, stage: stages.find((s) => s.id === lead?.stageId), program: programs.find((p) => p.id === lead?.programId) };
  }, [repo, id]);

  if (!data) return <p className="text-sm text-zinc-500" role="status">Loading…</p>;
  const { lead, stage, program } = data;
  if (!lead) {
    return (
      <>
        <PageHeader title="Lead" />
        <NoAccess />
      </>
    );
  }
  const owner = users.find((u) => u.id === lead.ownerId);
  const rows: [string, string][] = [
    ["Email", lead.email ?? "—"],
    ["Phone", lead.phone ?? "—"],
    ["Location", `${lead.city}, ${lead.state}`],
    ["Qualification", lead.qualification],
    ["Programme", program?.name ?? "—"],
    ["Intake", lead.intake],
    ["Source", lead.source],
    ["Owner", owner?.name ?? "Unassigned"],
    ["Created", formatDate(lead.createdAt)],
  ];

  return (
    <>
      <PageHeader
        title={`${lead.firstName} ${lead.lastName}`}
        description={
          <span className="inline-flex flex-wrap gap-2">
            <Badge tone="brand">{stage?.name}</Badge>
            <Badge>Quality {lead.qualityScore}</Badge>
            <Badge>Engagement {lead.engagementScore}</Badge>
          </span>
        }
      />
      <Card className="mb-4 p-4">
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
          {rows.map(([k, v]) => (
            <div key={k}>
              <dt className="text-xs text-zinc-500">{k}</dt>
              <dd className="mt-0.5 break-words">{v}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <ComingSoon milestone="M3">The full lead page: activity timeline, quick actions, tasks, applications and field history.</ComingSoon>
    </>
  );
}

export default function LeadViewPage() {
  return (
    <Suspense>
      <LeadView />
    </Suspense>
  );
}
