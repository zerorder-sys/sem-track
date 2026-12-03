import { redirect } from "next/navigation";
import { pageActor } from "@/lib/permissions";
export default async function Home() {
  const a = await pageActor();
  redirect(a.role === "STUDENT" ? "/student/dashboard" : "/admin/dashboard");
}
