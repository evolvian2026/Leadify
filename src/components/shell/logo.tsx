import { GraduationCap } from "lucide-react";

export function Logo() {
  return (
    <span className="flex items-center gap-2 text-lg font-semibold tracking-tight">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
        <GraduationCap className="h-5 w-5" aria-hidden />
      </span>
      Leadify
    </span>
  );
}
