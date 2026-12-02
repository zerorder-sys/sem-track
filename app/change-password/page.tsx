import { pageActor } from "@/lib/permissions";
import { Logo } from "@/components/ui/logo";
import { PasswordForm } from "@/components/forms/login";
import { Logout } from "@/components/navigation/actions";
export default async function Change() {
  await pageActor(undefined, true);
  return (
    <main className="center-stage">
      <section className="login-card">
        <Logo />
        <h1>Set your password</h1>
        <p>Choose a personal password to activate your workspace.</p>
        <PasswordForm />
        <Logout />
      </section>
    </main>
  );
}
