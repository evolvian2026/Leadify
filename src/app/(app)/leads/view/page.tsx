"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ChevronLeft, Pencil, Trash2 } from "lucide-react";
import { useLeadForm } from "@/components/leads/lead-form";
import { ComingSoon, NoAccess, PageHeader } from "@/components/page";
import { useSignedIn } from "@/components/session-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog } from "@/components/ui/dialog";
import { errorMessage, useToast } from "@/components/ui/toast";
import { can } from "@/lib/auth/permissions";
import { useAsync } from "@/lib/hooks";
import { formatDate, timeAgo } from "@/lib/utils";

function LeadView() {
  const id = useSearchParams().get("id") ?? "";
  const { repo, users, user, version } = useSignedIn();
  const { openEdit } = useLeadForm();
  const toast = useToast();
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);

  const data = useAsync(async () => {
    const [lead, stages, programs] = await Promise.all([repo.getLead(id), repo.listStages(), repo.listPrograms()]);
    return { lead, stage: stages.find((s) => s.id === lead?.stageId), program: programs.find((p) => p.id === lead?.programId) };
  }, [repo, id, version]);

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
    ["Location", [lead.city, lead.state].filter(Boolean).join(", ") || "—"],
    ["Qualification", lead.qualification],
    ["Programme", program?.name ?? "Not decided"],
    ["Intake", lead.intake || "Not decided"],
    ["Source", lead.source],
    ["Owner", owner?.name ?? "Unassigned"],
    ["Created", formatDate(lead.createdAt)],
    ["Last updated", timeAgo(lead.updatedAt)],
  ];

  return (
    <>
      <Link href="/leads" className="mb-3 inline-flex items-center gap-1 text-sm text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
        <ChevronLeft className="h-4 w-4" aria-hidden /> Leads
      </Link>
      <PageHeader
        title={`${lead.firstName} ${lead.lastName}`}
        description={
          <span className="inline-flex flex-wrap gap-2">
            <Badge tone="brand">{stage?.name}</Badge>
            <Badge>Quality {lead.qualityScore}</Badge>
            <Badge>Engagement {lead.engagementScore}</Badge>
          </span>
        }
        actions={
          <div className="flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => openEdit(lead)}>
              <Pencil className="h-4 w-4" aria-hidden /> Edit
            </Button>
            {can(user, "lead.delete") && (
              <Button variant="secondary" size="sm" onClick={() => setConfirmDelete(true)} className="text-red-600 dark:text-red-400">
                <Trash2 className="h-4 w-4" aria-hidden /> Delete
              </Button>
            )}
          </div>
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

      <Dialog
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        size="sm"
        title={`Delete ${lead.firstName} ${lead.lastName}?`}
        description="Their activities, tasks and applications are deleted too. This can’t be undone."
        footer={
          <>
            <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
              Cancel
            </Button>
            <Button
              className="bg-red-600 hover:bg-red-500"
              onClick={async () => {
                try {
                  await repo.deleteLeads([lead.id]);
                  toast("Lead deleted");
                  router.push("/leads");
                } catch (e) {
                  toast(errorMessage(e), "error");
                }
              }}
            >
              Delete
            </Button>
          </>
        }
      >
        <p className="text-sm text-zinc-600 dark:text-zinc-400">This removes the student from Leadify.</p>
      </Dialog>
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
