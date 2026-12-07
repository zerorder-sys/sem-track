import { notFound, redirect } from "next/navigation";
import { pageActor } from "@/lib/permissions";
import { AdminOverview } from "@/components/dashboard/overview";
import { AdminManager } from "@/components/dashboard/admin-manager";
import { AdminMarks } from "@/components/dashboard/review";
import { SettingsPage } from "@/components/dashboard/student-pages";
import { Reports } from "@/components/dashboard/reports";
import { StaffInternalMarks } from "@/components/dashboard/internal-marks";
export default async function AdminPage({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<{ studentId?: string; sheet?: string }>;
}) {
  const actor = await pageActor(["ADMIN", "MANAGER"]);
  const { section } = await params;
  if (["accounts", "settings"].includes(section) && actor.role !== "ADMIN")
    redirect("/admin/dashboard");
  if (section === "dashboard" || section === "analytics")
    return <AdminOverview analytics={section === "analytics"} />;
  if (section === "marks" || section === "verification")
    return <AdminMarks verification={section === "verification"} />;
  if (section === "internal-marks") return <StaffInternalMarks actor={actor} selected={(await searchParams).sheet} />;
  if (section === "reports") return <Reports admin initialStudent={(await searchParams).studentId} />;
  if (section === "settings") return <SettingsPage admin />;
  if (
    [
      "students",
      "accounts",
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
