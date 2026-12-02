import Link from "next/link";
export default function NotFound() {
  return (
    <main className="center-stage">
      <section className="panel">
        <div className="eyebrow">404 / WORKSPACE</div>
        <h1>Page not found</h1>
        <p>This destination is unavailable.</p>
        <Link href="/">Return to workspace →</Link>
      </section>
    </main>
  );
}
