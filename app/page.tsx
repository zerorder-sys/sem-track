import { redirect } from "next/navigation";
import { pageActor, workspaceBase } from "@/lib/permissions";
export default async function Home() {
  redirect(workspaceBase(await pageActor()) + "dashboard");
}
