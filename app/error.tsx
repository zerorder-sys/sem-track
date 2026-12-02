"use client";
import { Button } from "@/components/ui/button";
export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="center-stage">
      <section className="panel">
        <h1>Workspace unavailable</h1>
        <p>We couldn’t load this page. Your saved records are unaffected.</p>
        <Button onClick={reset}>Try again</Button>
      </section>
    </main>
  );
}
