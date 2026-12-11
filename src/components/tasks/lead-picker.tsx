"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { ScopedRepository } from "@/lib/data";
import type { Lead } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Search box for choosing one of the leads the user can see. */
export function LeadPicker({
  repo,
  value,
  onChange,
  id,
  invalid,
}: {
  repo: ScopedRepository;
  value: Lead | null;
  onChange: (lead: Lead | null) => void;
  id?: string;
  invalid?: boolean;
}) {
  const listId = useId();
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Lead[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // Closing on blur waits so a click on a result still lands; cancel it if focus comes back.
  const blurTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const show = () => {
    clearTimeout(blurTimer.current);
    setOpen(true);
  };
  useEffect(() => () => clearTimeout(blurTimer.current), []);

  useEffect(() => {
    const q = term.trim();
    if (q.length < 2) return setResults([]);
    const t = setTimeout(() => repo.listLeads({ search: q, pageSize: 8, sortBy: "updatedAt" }).then((p) => (setResults(p.rows), setActive(0))), 150);
    return () => clearTimeout(t);
  }, [term, repo]);

  if (value) {
    return (
      <div className="flex h-9 items-center justify-between rounded-md border border-zinc-200 bg-zinc-50 px-3 text-sm dark:border-zinc-700 dark:bg-zinc-800">
        <span className="truncate font-medium">
          {value.firstName} {value.lastName}
          <span className="ml-2 font-normal text-zinc-500">{value.email ?? value.phone}</span>
        </span>
        <button type="button" onClick={() => onChange(null)} aria-label="Choose a different student" className="text-zinc-400 hover:text-zinc-700">
          <X className="h-4 w-4" />
        </button>
      </div>
    );
  }

  const pick = (l: Lead) => {
    onChange(l);
    setTerm("");
    setOpen(false);
  };

  return (
    <div className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden />
      <input
        id={id}
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-invalid={invalid || undefined}
        value={term}
        placeholder="Search by name, email or phone"
        autoComplete="off"
        onChange={(e) => {
          setTerm(e.target.value);
          show();
        }}
        onFocus={show}
        onBlur={() => {
          blurTimer.current = setTimeout(() => setOpen(false), 150);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && results[active]) {
            e.preventDefault();
            pick(results[active]);
          }
        }}
        className="h-9 w-full rounded-md border border-zinc-200 bg-white pr-3 pl-9 text-sm placeholder:text-zinc-400 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus:outline-none aria-invalid:border-red-500 dark:border-zinc-700 dark:bg-zinc-900"
      />
      {open && term.trim().length >= 2 && (
        <ul id={listId} role="listbox" className="absolute top-full z-10 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
          {results.length === 0 && <li className="px-3 py-2 text-sm text-zinc-500">No students match.</li>}
          {results.map((l, i) => (
            <li
              key={l.id}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => pick(l)}
              className={cn("cursor-pointer px-3 py-2 text-sm", i === active && "bg-zinc-100 dark:bg-zinc-800")}
            >
              <span className="font-medium">
                {l.firstName} {l.lastName}
              </span>
              <span className="ml-2 text-xs text-zinc-500">{l.email ?? l.phone}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
