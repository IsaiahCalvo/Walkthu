/** Survey's count band (hub.css .crumb b): the number in bright semibold,
 * the words after it quiet. */
export function CountWords({ label }: { label: string }) {
  const match = /^(\d+\+?)(.*)$/.exec(label);
  if (!match) return <>{label}</>;
  return (
    <>
      <b className="font-semibold text-[var(--ink)]">{match[1]}</b>
      {/* One box, so a flex row keeps the space before the words. */}
      <span className="whitespace-pre">{match[2]}</span>
    </>
  );
}
