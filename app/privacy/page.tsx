import Link from "next/link";
import { Logo } from "@/components/ui/logo";
export default function Privacy() {
  return (
    <main className="center-stage">
      <article className="panel prose">
        <Logo />
        <h1>Privacy notice</h1>
        <p>
          SemTrack stores class assignments, login identifiers, assessments, corrections and access history
          for academic administration. Your institution controls these records and must authorize their use,
          including any consent needed for students under 18.
        </p>
        <h2>Who can see records?</h2>
        <p>
          Students see their own records. Authorized administrators can manage institutional records and
          export reports. Class comparisons require at least five contributors. There are no public rankings,
          advertising trackers or external AI services.
        </p>
        <h2>Corrections & retention</h2>
        <p>
          Ask your class administrator to correct or export your information, or request authorized deletion.
          Retention periods are set by the institution. Downloaded reports are private. Signing out ends
          access in this browser.
        </p>
        <Link href="/">Return to workspace →</Link>
      </article>
    </main>
  );
}
