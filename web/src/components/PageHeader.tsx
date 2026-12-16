import type { ReactNode } from "react";

/** One h1 per screen, a noun (DESIGN.md §3), and an optional line under it. */
export function PageHeader({ title, lead, action }: { title: string; lead?: string; action?: ReactNode }) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        {lead && <p className="lead">{lead}</p>}
      </div>
      {action}
    </header>
  );
}
