// Walkthru with no account (KAL-666): open a PDF, mark it up, change its
// pages and export it. The file stays in this browser and never reaches the
// server. Walkthroughs, nodes, recording and sharing need an account. Once
// signed in, the page moves those files into the account (KAL-673).

import type { Metadata } from "next";
import { DeviceTry } from "@/components/device/device-try";
import { getCurrentUser } from "@/lib/auth";
import { enabledOAuthProviders } from "@/lib/auth-redirect";

export const metadata: Metadata = { title: "Try Walkthru" };

export default async function TryPage() {
  return <DeviceTry signedIn={Boolean(await getCurrentUser())} oauthProviders={enabledOAuthProviders()} />;
}
