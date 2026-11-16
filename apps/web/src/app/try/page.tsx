// Walkthru with no account (KAL-666): open a PDF, mark it up, change its
// pages and export it. The file stays in this browser and never reaches the
// server. Walkthroughs, nodes, recording and sharing need an account.

import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { DeviceTry } from "@/components/device/device-try";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = { title: "Try Walkthru" };

export default async function TryPage() {
  // Someone signed in has a home of their own.
  if (await getCurrentUser()) redirect("/");
  return <DeviceTry />;
}
