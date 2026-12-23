/** One h1 per screen, a noun, with an optional quiet line beside it. */
export function PageHeader({ title, lead }: { title: string; lead?: string }) {
  return (
    <header className="page__title">
      <h1>{title}</h1>
      {lead && <p className="muted">{lead}</p>}
    </header>
  );
}
