import { ComingSoon, PageHeader } from "@/components/page";

export default function ApplicationsPage() {
  return (
    <>
      <PageHeader title="Applications" description="Student applications through to enrolment." />
      <ComingSoon milestone="M5">A drag-and-drop board by stage (Application Started → Documents Submitted → Under Review → Offer Issued → Fee Pending → Enrolled / Lost), fee value per column, weighted pipeline value and a list view.</ComingSoon>
    </>
  );
}
