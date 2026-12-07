import type { Metadata } from "next";
import { isWebFeatureOn, nightlyTitle, webReleaseChannel } from "@/lib/release-channel";
import { GuestJoin } from "./guest-join";

const TITLE = "Join as a guest · Walkthru";

export const metadata: Metadata = {
  title: webReleaseChannel() === "nightly" ? nightlyTitle(TITLE) : TITLE,
  robots: { index: false, follow: false },
};

// Opening a guest edit link (Nightly, flag "guest-edit-links"): /guest#token=<secret>.
export default function GuestLinkPage() {
  return (
    <main className="flex min-h-full items-center justify-center bg-[var(--bg-canvas-deep)] px-5 text-[var(--text-primary)]">
      {isWebFeatureOn("guest-edit-links") ? (
        <GuestJoin />
      ) : (
        <p className="text-[13px] text-[var(--text-muted)]">Guest links are not on in this version.</p>
      )}
    </main>
  );
}
