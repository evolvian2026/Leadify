import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}

const DAY_MS = 86_400_000;

export function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/** "Today", "Tomorrow", "Overdue by 3 days", "In 5 days". */
export function dueLabel(dueAt: string, now = new Date()): string {
  const days = Math.round((startOfDay(new Date(dueAt)).getTime() - startOfDay(now).getTime()) / DAY_MS);
  if (days === 0) return new Date(dueAt) < now ? "Due earlier today" : "Due today";
  if (days === 1) return "Tomorrow";
  if (days === -1) return "Overdue by 1 day";
  return days < 0 ? `Overdue by ${-days} days` : `In ${days} days`;
}

export function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

export function formatNumber(n: number): string {
  return n.toLocaleString("en-IN");
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
