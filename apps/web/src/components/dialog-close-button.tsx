import { CloseIcon } from "@/components/ui/action-icons";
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
      <CloseIcon size={13} />
    </button>
  );
}
