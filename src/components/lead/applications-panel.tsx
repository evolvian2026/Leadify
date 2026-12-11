import { Badge } from "@/components/ui/badge";
import type { Opportunity, OpportunityStage, Program, User } from "@/lib/types";
import { formatDate, formatInr } from "@/lib/utils";

/** Applications (opportunities) for a lead. Creating and moving them arrives with the pipeline in M5. */
export function ApplicationsPanel({
  opportunities,
  stages,
  programs,
  users,
}: {
  opportunities: Opportunity[];
  stages: Map<string, OpportunityStage>;
  programs: Map<string, Program>;
  users: Map<string, User>;
}) {
  if (!opportunities.length) {
    return <p className="py-6 text-center text-sm text-zinc-500">No applications yet. Starting an application arrives with the pipeline (M5).</p>;
  }
  return (
    <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
      {opportunities.map((o) => {
        const s = stages.get(o.stageId);
        return (
          <li key={o.id} className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm">
            <div>
              <p className="font-medium">{programs.get(o.programId)?.name ?? "Programme"}</p>
              <p className="mt-0.5 text-xs text-zinc-500">
                {users.get(o.ownerId)?.name} · started {formatDate(o.createdAt)}
                {s?.type === "OPEN" && ` · expected by ${formatDate(o.expectedCloseDate)}`}
              </p>
              {o.lostReason && <p className="mt-1 text-xs text-red-600 dark:text-red-400">Lost: {o.lostReason}</p>}
            </div>
            <div className="text-right">
              <Badge tone={s?.type === "WON" ? "success" : s?.type === "LOST" ? "danger" : "brand"}>{s?.name}</Badge>
              <p className="mt-1 text-xs text-zinc-500 tabular-nums">
                {formatInr(o.value)} · {o.probability}%
              </p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
