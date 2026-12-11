"use client";

import { useEffect, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LeadFormProvider } from "@/components/leads/lead-form";
import { useSession } from "@/components/session-provider";
import { TaskFormProvider } from "@/components/tasks/task-form";
import { ApplicationFormProvider } from "@/components/applications/application-form";
import { MobileSidebar, Sidebar } from "./sidebar";
import { Topbar } from "./topbar";

export function AppShell({ children }: { children: ReactNode }) {
  const { status } = useSession();
  const router = useRouter();
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    if (status === "signedOut")
      router.replace(`/login/?next=${encodeURIComponent(pathname)}`);
  }, [status, router, pathname]);

  if (status !== "signedIn") {
    return (
      <div
        className="flex min-h-screen items-center justify-center text-sm text-zinc-500"
        role="status"
      >
        Loading…
      </div>
    );
  }

  return (
    <LeadFormProvider>
      <TaskFormProvider>
        <ApplicationFormProvider>
          <div className="flex min-h-screen">
            <Sidebar />
            <MobileSidebar open={navOpen} onClose={() => setNavOpen(false)} />
            <div className="flex min-w-0 flex-1 flex-col">
              <Topbar onOpenNav={() => setNavOpen(true)} />
              <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8">
                {children}
              </main>
            </div>
          </div>
        </ApplicationFormProvider>
      </TaskFormProvider>
    </LeadFormProvider>
  );
}
