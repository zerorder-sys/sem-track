import { pageActor } from "@/lib/permissions";
import { Logo } from "@/components/ui/logo";
import { PasswordForm } from "@/components/forms/login";
import { Logout } from "@/components/navigation/actions";
export default async function Change() {
  const actor = await pageActor(undefined, true);
  return (
    <main className="center-stage">
      <section className="login-card">
        <Logo />
        <h1>Set your password</h1>
        <p>
          {actor.canSkipPasswordChange
            ? "Choose a personal password now, or skip for now and change it later in Settings."
            : actor.mustChangePassword
              ? "Choose a personal password before continuing to your workspace."
              : "Update the password you use to sign in."}
        </p>
        <PasswordForm canSkip={actor.canSkipPasswordChange} />
        <Logout />
      </section>
    </main>
  );
}
