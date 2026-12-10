"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useSignedIn } from "@/components/session-provider";
import type { Lead, Stage } from "@/lib/types";
import { cn } from "@/lib/utils";

export function leadHref(id: string) {
  return `/leads/view/?id=${encodeURIComponent(id)}`;
}

/** Searches leads the user can see by name, email or phone. Shortcuts: "/" or Ctrl/⌘+K. */
export function GlobalSearch() {
  const { repo } = useSignedIn();
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Lead[]>([]);
  const [total, setTotal] = useState(0);
  const [stages, setStages] = useState<Record<string, Stage>>({});
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    repo.listStages().then((s) => setStages(Object.fromEntries(s.map((x) => [x.id, x]))));
  }, [repo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
      if ((e.key === "/" && !typing) || (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    const q = term.trim();
    if (q.length < 2) {
      setResults([]);
      setTotal(0);
      return;
    }
    const t = setTimeout(() => {
      repo.listLeads({ search: q, pageSize: 8, sortBy: "updatedAt" }).then((p) => {
        setResults(p.rows);
        setTotal(p.total);
        setActive(0);
      });
    }, 150);
    return () => clearTimeout(t);
  }, [term, repo]);

  const go = (lead: Lead) => {
    setOpen(false);
    setTerm("");
    inputRef.current?.blur();
    router.push(leadHref(lead.id));
  };

  const showPanel = open && term.trim().length >= 2;

  return (
    <div className="relative w-full max-w-md">
      <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-zinc-400" aria-hidden />
      <input
        ref={inputRef}
        type="search"
        value={term}
        placeholder="Search students by name, email or phone"
        aria-label="Search leads"
        aria-expanded={showPanel}
        aria-controls="global-search-results"
        role="combobox"
        onChange={(e) => {
          setTerm(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && results[active]) {
            go(results[active]);
          } else if (e.key === "Escape") {
            setOpen(false);
            inputRef.current?.blur();
          }
        }}
        className="h-9 w-full rounded-md border border-zinc-200 bg-zinc-50 pr-10 pl-9 text-sm placeholder:text-zinc-400 focus:border-indigo-500 focus:bg-white focus:outline-none dark:border-zinc-800 dark:bg-zinc-900 dark:focus:bg-zinc-950"
      />
      <kbd className="pointer-events-none absolute top-1/2 right-3 hidden -translate-y-1/2 rounded border border-zinc-200 px-1.5 text-[10px] text-zinc-400 sm:block dark:border-zinc-700">
        /
      </kbd>
      {showPanel && (
        <div
          id="global-search-results"
          role="listbox"
          className="absolute top-full z-50 mt-2 w-full overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-lg dark:border-zinc-800 dark:bg-zinc-900"
        >
          {results.length === 0 ? (
            <p className="px-3 py-3 text-sm text-zinc-500">No students match “{term.trim()}”.</p>
          ) : (
            <>
              {results.map((l, i) => (
                <button
                  key={l.id}
                  type="button"
                  role="option"
                  aria-selected={i === active}
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setActive(i)}
                  onClick={() => go(l)}
                  className={cn(
                    "flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm",
                    i === active && "bg-zinc-100 dark:bg-zinc-800",
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">
                      {l.firstName} {l.lastName}
                    </span>
                    <span className="block truncate text-xs text-zinc-500">{l.email ?? l.phone}</span>
                  </span>
                  <span className="shrink-0 text-xs text-zinc-500">{stages[l.stageId]?.name}</span>
                </button>
              ))}
              {total > results.length && (
                <p className="border-t border-zinc-100 px-3 py-2 text-xs text-zinc-500 dark:border-zinc-800">
                  Showing {results.length} of {total} matches
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
