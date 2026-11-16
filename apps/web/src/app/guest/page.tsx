import { isWebFeatureOn } from "@/lib/release-channel";
import { GuestJoin } from "./guest-join";

// Opening a guest edit link (Nightly, flag "guest-edit-links"): /guest#<secret>.
export default function GuestLinkPage() {
  return (
    <main className="flex min-h-full items-center justify-center bg-[var(--bg-canvas)] px-5 text-[var(--text-primary)]">
      {isWebFeatureOn("guest-edit-links") ? (
        <GuestJoin />
      ) : (
        <p className="text-[13px] text-[var(--text-muted)]">Guest links are not on in this version.</p>
      )}
    </main>
  );
}
