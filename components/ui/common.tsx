import { FolderOpen, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button";
export function Empty({ title = "No records yet", children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <FolderOpen size={25} />
      <strong>{title}</strong>
      <span>{children ?? "Records will appear here when available."}</span>
    </div>
  );
}
export function Loading() {
  return (
    <div className="loading" role="status" aria-label="Loading records">
      <div />
      <div />
      <div />
    </div>
  );
}
export function LoadError({ error, retry }: { error: string; retry: () => void }) {
  return (
    <div className="panel error" role="alert">
      <p>{error}</p>
      <Button variant="secondary" onClick={retry}>
        <RefreshCw size={15} /> Retry
      </Button>
    </div>
  );
}
export function Badge({ children, tone = "" }: { children: ReactNode; tone?: string }) {
  return <span className={`badge ${tone}`}>{children}</span>;
}
export function Heading({
  kicker,
  title,
  description,
  children,
}: {
  kicker: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        <div className="eyebrow">
          <i />
          {kicker}
        </div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {children}
    </header>
  );
}
