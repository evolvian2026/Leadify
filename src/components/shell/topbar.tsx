"use client";

import { Menu, Plus } from "lucide-react";
import { useLeadForm } from "@/components/leads/lead-form";
import { useTaskForm } from "@/components/tasks/task-form";
import { useApplicationForm } from "@/components/applications/application-form";
import { Button } from "@/components/ui/button";
import { MenuItem, Popover } from "@/components/ui/popover";
import { GlobalSearch } from "./global-search";
import { Notifications } from "./notifications";
import { UserMenu } from "./user-menu";

export function Topbar({ onOpenNav }: { onOpenNav: () => void }) {
  const { openCreate } = useLeadForm();
  const taskForm = useTaskForm();
  const appForm = useApplicationForm();
  return (
    <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-zinc-200 bg-white/90 px-3 backdrop-blur sm:gap-3 sm:px-4 dark:border-zinc-800 dark:bg-zinc-950/90">
      <Button variant="ghost" size="icon" className="md:hidden" onClick={onOpenNav} aria-label="Open navigation">
        <Menu className="h-5 w-5" />
      </Button>
      <GlobalSearch />
      <div className="ml-auto flex items-center gap-1 sm:gap-2">
        <Popover
          className="w-56"
          trigger={(open, toggle) => (
            <Button size="sm" onClick={toggle} aria-expanded={open} aria-haspopup="menu">
              <Plus className="h-4 w-4" aria-hidden />
              <span className="hidden sm:inline">New</span>
            </Button>
          )}
        >
          {(close) => (
            <div role="menu">
              <MenuItem
                onClick={() => {
                  close();
                  openCreate();
                }}
              >
                New lead
              </MenuItem>
              <MenuItem
                onClick={() => {
                  close();
                  taskForm.openCreate();
                }}
              >
                New task
              </MenuItem>
              <MenuItem
                onClick={() => {
                  close();
                  appForm.openCreate();
                }}
              >
                New application
              </MenuItem>
            </div>
          )}
        </Popover>
        <Notifications />
        <UserMenu />
      </div>
    </header>
  );
}
