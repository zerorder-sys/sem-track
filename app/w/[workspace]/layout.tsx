import { staffPageActor, workspaceBase } from "@/lib/permissions";
import { readSettings } from "@/services/catalog";
import { Shell } from "@/components/navigation/shell";
export default async function StaffLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ workspace: string }>;
}) {
  const actor = await staffPageActor((await params).workspace);
  return (
    <Shell actor={actor} base={workspaceBase(actor)} branding={await readSettings()}>
      {children}
    </Shell>
  );
}
