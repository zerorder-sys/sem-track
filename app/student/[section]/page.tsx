import { notFound } from "next/navigation";
import { pageActor } from "@/lib/permissions";
import { User } from "@/models";
import { StudentOverview } from "@/components/dashboard/overview";
import { StudentMarks } from "@/components/forms/student-marks";
import { StudentInternalMarks } from "@/components/dashboard/internal-marks";
import {
  Calculator,
  Notices,
  Profile,
  ResultsPage,
  SettingsPage,
} from "@/components/dashboard/student-pages";
export default async function StudentPage({ params }: { params: Promise<{ section: string }> }) {
  const actor = await pageActor("STUDENT"),
    { section } = await params;
  if (section === "dashboard" || section === "analytics")
    return (
      <StudentOverview
        name={actor.fullName}
        analytics={section === "analytics"}
        suggest={
          section === "dashboard" && !!(await User.exists({ _id: actor.id, suggestPasswordChange: true }))
        }
      />
    );
  if (section === "marks") return <StudentMarks />;
  if (section === "internal-marks") return <StudentInternalMarks actor={actor} />;
  if (section === "results" || section === "semesters" || section === "backlogs")
    return <ResultsPage mode={section} />;
  if (section === "calculator") return <Calculator />;
  if (section === "announcements" || section === "notifications")
    return <Notices center={section === "notifications"} />;
  if (section === "profile") return <Profile />;
  if (section === "settings") return <SettingsPage />;
  notFound();
}
