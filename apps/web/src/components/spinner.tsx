/**
 * The one loading spinner, Survey's (its components/Spinner.jsx, KAL-810): a
 * faint full ring with a coral top arc, one turn every 0.8s. 14px beside a
 * word in a button or menu row; 18px centred on an empty surface, with words
 * saying what is loading. "Reduce motion" stops the turn.
 */
export function Spinner({
  size = 14,
  thickness = 2,
  color,
  className,
  still = false,
}: {
  size?: number;
  thickness?: number;
  /** The arc's colour, as Survey's Spinner `color` (the sync status tints it). */
  color?: string;
  className?: string;
  /** Hold the ring still (a pull-to-refresh spinner turns with the finger). */
  still?: boolean;
}) {
  return (
    <span
      aria-hidden="true"
      className={`app-spinner ${className ?? ""}`}
      style={{ width: size, height: size, borderWidth: thickness, ...(color ? { borderTopColor: color } : null), ...(still ? { animation: "none" } : null) }}
    />
  );
}
