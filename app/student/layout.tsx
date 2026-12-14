import { pageActor, workspaceBase } from "@/lib/permissions";
import { readSettings } from "@/services/catalog";
import { Shell } from "@/components/navigation/shell";
export default async function Student({ children }: { children: React.ReactNode }) {
  const actor = await pageActor("STUDENT");
  return (
    <Shell actor={actor} base={workspaceBase(actor)} branding={await readSettings()}>
      {children}
    </Shell>
  );
}
