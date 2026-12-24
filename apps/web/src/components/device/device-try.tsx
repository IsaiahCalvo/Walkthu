"use client";

// /try: Walkthru's Home over the files kept on this device with no account,
// and once signed in, the page that moves them into the account (KAL-673).

import { DeviceMove } from "./device-move";
import { GuestHome, type GuestHomeProps } from "./guest-home";

export function DeviceTry({ signedIn = false, ...home }: { signedIn?: boolean } & GuestHomeProps) {
  return signedIn ? <DeviceMove /> : <GuestHome {...home} />;
}
