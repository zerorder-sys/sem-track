export function MarkLogo() {
  return (
    <svg viewBox="0 0 40 40" width="36" height="36" fill="none" aria-hidden="true">
      <rect width="40" height="40" rx="11" fill="#75dcf4" />
      <path d="m8 15 13-7 12 6-13 7-7-3.5v5l7 3.5 10-5v5l-10 5-12-6V15Z" fill="#10242d" />
    </svg>
  );
}
export function Logo({ name = "SemTrack" }: { name?: string }) {
  return (
    <span className="logo">
      <MarkLogo />
      <span>{name}</span>
    </span>
  );
}
