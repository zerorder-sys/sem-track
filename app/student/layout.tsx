import { pageActor, workspaceBase } from "@/lib/permissions";
import { readSettings } from "@/services/catalog";
import { subjectReference } from "@/services/subject-reference";
import { Shell } from "@/components/navigation/shell";
export default async function Student({ children }: { children: React.ReactNode }) {
  const actor = await pageActor("STUDENT");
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
