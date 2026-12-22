import { KAL_VOE_SUITE_URL } from "@/lib/legal-info";
import { AUTH_LINK } from "./auth-look";

/** Survey's line under a sign-in button: what you agree to by going on. */
export function AuthTermsNote() {
  return (
    <p className="mt-3 text-center text-[12px] leading-[1.5] text-[var(--ink-muted)]">
      By continuing you agree to the{" "}
      <a href={`${KAL_VOE_SUITE_URL}/terms`} target="_blank" rel="noreferrer" className={AUTH_LINK}>
        Terms of Service
      </a>{" "}
      and{" "}
      <a href={`${KAL_VOE_SUITE_URL}/privacy`} target="_blank" rel="noreferrer" className={AUTH_LINK}>
        Privacy Policy
      </a>
      .
    </p>
  );
}
