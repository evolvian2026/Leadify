import type { ReactNode } from "react";
import { Construction, ShieldAlert } from "lucide-react";
import { Card } from "@/components/ui/card";

export function PageHeader({ title, description, actions }: { title: string; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <p className="mt-1 text-sm text-zinc-500">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

export function ComingSoon({ milestone, children }: { milestone: string; children: ReactNode }) {
  return (
    <Card className="flex items-start gap-4 p-6">
      <Construction className="mt-0.5 h-5 w-5 shrink-0 text-amber-500" aria-hidden />
      <div className="text-sm">
        <p className="font-medium">Coming in {milestone}</p>
        <div className="mt-1 text-zinc-600 dark:text-zinc-400">{children}</div>
      </div>
    </Card>
  );
}

export function NoAccess({ children }: { children?: ReactNode }) {
  return (
    <Card className="flex items-start gap-4 p-6" role="alert">
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-red-500" aria-hidden />
      <div className="text-sm">
        <p className="font-medium">You don’t have access to this</p>
        <p className="mt-1 text-zinc-600 dark:text-zinc-400">
          {children ?? "It belongs to someone outside your team, or it doesn’t exist."}
        </p>
      </div>
    </Card>
  );
}
