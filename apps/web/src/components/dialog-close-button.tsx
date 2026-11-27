import { DIALOG_CLOSE } from "./dialog-look";

/** The 24px close button in a dialog's top corner, with a 14px cross. */
export function DialogCloseButton({
  onClick,
  label = "Close",
  disabled,
}: {
  onClick: () => void;
  label?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      disabled={disabled}
      data-plain-states
      className={DIALOG_CLOSE}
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
