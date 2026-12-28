import { AUTH_INPUT, AUTH_LABEL } from "./auth-look";
import { TermsLinks } from "./auth-terms-note";
import { NewPasswordFields } from "./new-password-fields";

/**
 * Survey's Create account fields, in its order: email, first and last name
 * side by side, the password with its rules, and the "I agree" tick. One
 * account serves all three apps, so each app asks for the same things.
 */
export function SignUpFields({ email = "" }: { email?: string }) {
  return (
    <>
      <label className={AUTH_LABEL} htmlFor="signup-email">
        Email
      </label>
      <input
        id="signup-email"
        name="email"
        type="email"
        required
        autoComplete="email"
        defaultValue={email}
        placeholder="you@example.com"
        className={AUTH_INPUT}
      />
      <div className="mt-3.5 grid grid-cols-2 gap-3 max-[480px]:grid-cols-1 [&_label]:!mt-0">
        <div className="min-w-0">
          <label className={AUTH_LABEL} htmlFor="signup-first-name">
            First name
          </label>
          <input
            id="signup-first-name"
            name="firstName"
            required
            autoComplete="given-name"
            placeholder="John"
            className={AUTH_INPUT}
          />
        </div>
        <div className="min-w-0">
          <label className={AUTH_LABEL} htmlFor="signup-last-name">
            Last name
          </label>
          <input
            id="signup-last-name"
            name="lastName"
            required
            autoComplete="family-name"
            placeholder="Doe"
            className={AUTH_INPUT}
          />
        </div>
      </div>
      <NewPasswordFields idPrefix="signup" inputClassName={AUTH_INPUT} labelClassName={AUTH_LABEL} />
      <label className="mt-4 flex cursor-pointer items-start gap-2 text-[12px] leading-[1.45] text-[var(--ink-soft)]">
        <input
          type="checkbox"
          name="agreedToTerms"
          value="yes"
          required
          className="mt-0.5 shrink-0 accent-[var(--accent)]"
        />
        <span>
          I agree to the <TermsLinks />.
        </span>
      </label>
    </>
  );
}
