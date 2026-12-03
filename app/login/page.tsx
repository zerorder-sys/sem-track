import Link from "next/link";
import { redirect } from "next/navigation";
import { GraduationCap, LockKeyhole, Network, ShieldCheck } from "lucide-react";
import { Logo } from "@/components/ui/logo";
import { LoginForm } from "@/components/forms/login";
import { currentActor } from "@/lib/permissions";
export const metadata = { title: "Sign in" };
export default async function Login({ searchParams }: { searchParams: Promise<{ changed?: string }> }) {
  if (await currentActor()) redirect("/");
  return (
    <main className="login-page">
      <div className="login-top">
        <Logo />
        <span className="mono tag">
          <i /> ACADEMIC WORKSPACE
        </span>
      </div>
      <div className="login-layout">
        <section className="login-story">
          <div className="eyebrow">
            <i /> STUDENT INFORMATION SYSTEM
          </div>
          <h1>
            Your semesters,
            <br />
            <em>in focus.</em>
          </h1>
          <p>A private space to record assessments, understand your grades and plan what comes next.</p>
          <div className="orbit-art" aria-hidden="true">
            <div className="orbit o1" />
            <div className="orbit o2" />
            <div className="orbit o3" />
            <span className="orbit-center">
              <GraduationCap size={31} />
            </span>
            <span className="sat sat1" />
            <span className="sat sat2" />
            <span className="orbit-label mono">S1 — S8</span>
          </div>
          <div className="story-foot">
            <Network size={16} /> KTU B.Tech <b> / </b> Academic progress
          </div>
        </section>
        <section className="login-card glass-regular" data-glass="interactive">
          <span className="tile-icon">
            <LockKeyhole size={21} />
          </span>
          <div className="eyebrow">WORKSPACE ACCESS</div>
          <h2>Welcome back</h2>
          <p>Sign in with your institution-issued account.</p>
          {(await searchParams).changed && <p className="success-msg">Password changed. Sign in again.</p>}
          <LoginForm />
          <div className="login-note">
            <ShieldCheck size={17} />
            <span>
              Need an account or a password reset?
              <br />
              Contact your class administrator.
            </span>
          </div>
        </section>
      </div>
      <footer className="login-footer">
        <span>
          SemTrack <b>/</b> Academic performance platform
        </span>
        <Link href="/privacy">Privacy notice ↗</Link>
      </footer>
    </main>
  );
}
