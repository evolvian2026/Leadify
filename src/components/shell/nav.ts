import {
  ChartColumn,
  Inbox,
  LayoutDashboard,
  Settings,
  SquareCheckBig,
  SquareKanban,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { Role } from "@/lib/types";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles?: Role[];
}

export const NAV: NavItem[] = [
  { href: "/", label: "Home", icon: LayoutDashboard },
  { href: "/workspace", label: "Workspace", icon: Inbox },
  { href: "/leads", label: "Leads", icon: Users },
  { href: "/applications", label: "Applications", icon: SquareKanban },
  { href: "/tasks", label: "Tasks", icon: SquareCheckBig },
  { href: "/reports", label: "Reports", icon: ChartColumn },
  { href: "/settings", label: "Settings", icon: Settings, roles: ["ADMIN"] },
];

export function isActive(pathname: string, href: string): boolean {
  const p = pathname.replace(/\/$/, "") || "/";
  return href === "/" ? p === "/" : p === href || p.startsWith(href + "/");
}
