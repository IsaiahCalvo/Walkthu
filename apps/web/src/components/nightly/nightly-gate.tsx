import { signOutAction } from "@/app/auth/actions";
import { NIGHTLY_COLOR, NIGHTLY_NAME } from "@/lib/release-channel";

// Shown in place of the app when someone not on the tester list signs in to
// the nightly copy. Checked on the server, so the app never renders for them.
export function NightlyGate({ stableUrl }: { stableUrl: string | null }) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="nightly-gate-title"
      className="flex h-full items-center justify-center bg-[#0d0f14] px-4 text-[#f4f1ea]"
    >
      <div className="max-w-[420px] text-center">
        <h1 id="nightly-gate-title" className="mb-2 text-[22px] font-semibold">
          {NIGHTLY_NAME} is for testers
        </h1>
        <p className="mb-5 text-[#c9c4b8]">
          This test copy has features that are not finished. Your account is not
          on the tester list, so use the normal app instead.
        </p>
        {stableUrl ? (
          <a
            href={stableUrl}
            className="inline-flex min-h-11 items-center rounded-[6px] px-5 font-semibold text-white"
            style={{ background: NIGHTLY_COLOR }}
          >
            Open Walkthrough
          </a>
        ) : null}
        <form action={signOutAction} className="mt-3">
          <button
            type="submit"
            className="min-h-11 px-4 text-[#c9c4b8] underline"
          >
            Sign out
          </button>
        </form>
      </div>
    </div>
  );
}
