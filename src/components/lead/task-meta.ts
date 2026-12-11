import type { Task } from "@/lib/types";

export const TASK_TYPE_LABELS: Record<Task["type"], string> = {
  CALL: "Call",
  FOLLOW_UP: "Follow-up",
  COUNSELLING: "Counselling",
  CAMPUS_VISIT: "Campus visit",
  DOCUMENT_CHECK: "Document check",
};

export const PRIORITY_LABELS: Record<Task["priority"], string> = { LOW: "Low", MEDIUM: "Medium", HIGH: "High" };
