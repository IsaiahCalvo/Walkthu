/** Walkthru's own Node: the tool in the bar, and Nodes in Settings. */
export function NodeToolIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className}>
      <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="12" cy="12" r="3.6" fill="currentColor" />
    </svg>
  );
}
