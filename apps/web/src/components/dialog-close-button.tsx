import { DIALOG_CLOSE } from "./dialog-look";

/** A dialog close button with Survey's 13px cross. */
export function DialogCloseButton({
  onClick,
  label = "Close",
  disabled,
  touchTarget = false,
}: {
  onClick: () => void;
  label?: string;
  disabled?: boolean;
  touchTarget?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      disabled={disabled}
      data-plain-states
      className={`${DIALOG_CLOSE}${touchTarget ? " phone:h-11 phone:w-11 pointer-coarse:h-11 pointer-coarse:w-11" : ""}`}
    >
      {/* Survey's close (Icons.jsx close): 24-unit grid, 1.5 stroke, 13px. */}
      <svg viewBox="0 0 24 24" width={13} height={13} fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M18 6L6 18M6 6L18 18" />
      </svg>
    </button>
  );
}
