import { notFound } from "next/navigation";
import { pageActor } from "@/lib/permissions";
import { AdminOverview } from "@/components/dashboard/overview";
import { AdminManager } from "@/components/dashboard/admin-manager";
import { AdminMarks } from "@/components/dashboard/review";
import { SettingsPage } from "@/components/dashboard/student-pages";
import { Reports } from "@/components/dashboard/reports";
export default async function AdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ studentId?: string }>;
}) {
  await pageActor("ADMIN");
  const { section } = await params;
  if (section === "dashboard" || section === "analytics")
    return <AdminOverview analytics={section === "analytics"} />;
  if (section === "marks" || section === "verification")
    return <AdminMarks verification={section === "verification"} />;
  if (section === "reports") return <Reports admin initialStudent={(await searchParams).studentId} />;
  if (section === "settings") return <SettingsPage admin />;
  if (
    [
      "students",
      "classes",
      "batches",
      "departments",
      "semesters",
      "subjects",
      "examinations",
      "announcements",
      "schemes",
      "audit-logs",
    ].includes(section)
  )
    return <AdminManager key={section} section={section} />;
  notFound();
}
