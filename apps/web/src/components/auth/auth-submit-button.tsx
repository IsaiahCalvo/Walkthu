import type { ReactNode } from "react";
import { Spinner } from "@/components/spinner";
import { AUTH_PRIMARY } from "./auth-look";

/**
 * A sign-in form's main button. While the app waits on the server it shows
 * the spinner and the word for what is happening, as Survey's AuthModal, and
 * keeps its size (SUITE-RULES "Busy").
 */
export function AuthSubmitButton({
  busy,
  disabled = false,
  busyLabel,
  children,
}: {
  busy: boolean;
  /** Another control on the card is busy. */
  disabled?: boolean;
  busyLabel: string;
  children: ReactNode;
}) {
  return (
    <button
      type="submit"
      disabled={busy || disabled}
      aria-busy={busy || undefined}
      className={`${AUTH_PRIMARY} gap-2 disabled:cursor-not-allowed aria-busy:!cursor-progress`}
    >
      {busy ? (
        <Spinner
          color="var(--on-accent)"
          className="[--spinner-track:color-mix(in_srgb,var(--on-accent)_30%,transparent)]"
        />
      ) : null}
      {busy ? busyLabel : children}
    </button>
  );
}
