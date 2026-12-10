import { ComingSoon, PageHeader } from "@/components/page";

export default function TasksPage() {
  return (
    <>
      <PageHeader title="Tasks" description="Calls, follow-ups, counselling sessions and campus visits." />
      <ComingSoon milestone="M4">List and calendar views, complete and reschedule, overdue badges and reminders.</ComingSoon>
    </>
  );
}
