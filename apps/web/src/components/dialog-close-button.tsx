import { DIALOG_CLOSE } from "./dialog-look";

/** A dialog close button with a 13px cross. */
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
      className={`${DIALOG_CLOSE}${touchTarget ? " max-sm:h-11 max-sm:w-11 pointer-coarse:h-11 pointer-coarse:w-11" : ""}`}
    >
      <svg
        viewBox="0 0 16 16"
        width={13}
        height={13}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.4}
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M4 4l8 8M12 4l-8 8" />
      </svg>
    </button>
  );
}
