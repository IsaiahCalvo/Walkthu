/**
 * The one loading spinner, Survey's (its components/Spinner.jsx, KAL-810): a
 * faint full ring with a coral top arc, one turn every 0.8s. 14px beside a
 * word in a button or menu row; 18px centred on an empty surface, with words
 * saying what is loading. "Reduce motion" stops the turn.
 */
export function Spinner({ size = 14, thickness = 2, className }: { size?: number; thickness?: number; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`app-spinner ${className ?? ""}`}
      style={{ width: size, height: size, borderWidth: thickness }}
    />
  );
}
