import { HomeIcon } from "@/components/upload/home/home-icons";
import { DIALOG_CLOSE } from "./dialog-look";

/** A dialog close button with Survey's 13px cross. A finger gets 44px round it. */
export function DialogCloseButton({
  onClick,
  label = "Close",
  disabled,
  touchTarget = true,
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
      data-tip={label}
      disabled={disabled}
      data-plain-states
      className={`${DIALOG_CLOSE}${touchTarget ? " relative phone:after:absolute phone:after:-inset-2.5 phone:after:content-[''] pointer-coarse:after:absolute pointer-coarse:after:-inset-2.5 pointer-coarse:after:content-['']" : ""}`}
    >
      <HomeIcon name="close" size={13} style={{ width: 13, height: 13 }} />
    </button>
  );
}
