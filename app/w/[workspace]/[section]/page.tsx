import { notFound, redirect } from "next/navigation";
import { staffPageActor, workspaceBase } from "@/lib/permissions";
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
  params: Promise<{ workspace: string; section: string }>;
  searchParams: Promise<{ studentId?: string; sheet?: string }>;
}) {
  const { workspace, section } = await params;
  const actor = await staffPageActor(workspace);
  const base = workspaceBase(actor);
  if (["accounts", "settings"].includes(section) && actor.role !== "ADMIN")
    redirect(base + "dashboard");
  if (section === "dashboard" || section === "analytics")
    return <AdminOverview analytics={section === "analytics"} reportsPath={base + "reports"} />;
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
    return <AdminManager key={section} section={section} reportsPath={base + "reports"} />;
  notFound();
}
