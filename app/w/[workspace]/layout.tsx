import { staffPageActor, workspaceBase } from "@/lib/permissions";
import { readSettings } from "@/services/catalog";
import { subjectReference } from "@/services/subject-reference";
import { Shell } from "@/components/navigation/shell";
export default async function StaffLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ workspace: string }>;
}) {
  const actor = await staffPageActor((await params).workspace);
  const [branding, subjects] = await Promise.all([
    readSettings(),
    subjectReference(actor.departmentId),
  ]);
  return (
    <Shell actor={actor} base={workspaceBase(actor)} branding={branding} subjects={subjects}>
      {children}
    </Shell>
  );
}
