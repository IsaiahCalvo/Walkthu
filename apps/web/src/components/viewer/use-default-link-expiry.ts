import { useEffect, useState } from "react";
import { readDefaultLinkExpiry } from "@/lib/account-settings-sync";
import type { GuestLinkExpiry } from "@/lib/guest-links";
import { defaultLinkExpiry } from "@/lib/user-preferences";

/** The time picked in Settings for a new guest link: the one known now, then
 * the account's own once it answers. */
export function useDefaultLinkExpiry(): GuestLinkExpiry {
  const [expiry, setExpiry] = useState(defaultLinkExpiry);
  useEffect(() => {
    let gone = false;
    void readDefaultLinkExpiry().then((next) => {
      if (!gone) setExpiry(next);
    });
    return () => {
      gone = true;
    };
  }, []);
  return expiry;
}
