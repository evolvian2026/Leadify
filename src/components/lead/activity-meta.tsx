import { ArrowRightLeft, CalendarDays, Cog, Mail, Phone, StickyNote, type LucideIcon } from "lucide-react";
import type { ActivityType } from "@/lib/types";

export const ACTIVITY_META: Record<ActivityType, { label: string; icon: LucideIcon; tone: string }> = {
  CALL: { label: "Call", icon: Phone, tone: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300" },
  EMAIL: { label: "Email", icon: Mail, tone: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300" },
  MEETING: { label: "Meeting", icon: CalendarDays, tone: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" },
  NOTE: { label: "Note", icon: StickyNote, tone: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" },
  STAGE_CHANGE: { label: "Stage change", icon: ArrowRightLeft, tone: "bg-indigo-100 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300" },
  SYSTEM: { label: "Update", icon: Cog, tone: "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300" },
};
