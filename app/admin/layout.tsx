import { pageActor } from "@/lib/permissions";
import { readSettings } from "@/services/catalog";
import { Shell } from "@/components/navigation/shell";
export default async function Admin({ children }: { children: React.ReactNode }) {
  const actor = await pageActor(["ADMIN", "MANAGER"]);
  return (
    <Shell actor={actor} branding={await readSettings()}>
      {children}
    </Shell>
  );
}
