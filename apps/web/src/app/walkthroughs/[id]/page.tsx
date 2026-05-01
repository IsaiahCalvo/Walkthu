import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getWalkthroughDetails } from "@/lib/walkthroughs";
import { WalkthroughMount } from "@/components/tab-shell/walkthrough-mount";

// The route does NOT mount `<WalkthroughViewer>` directly — that tree lives in
// the always-mounted `<TabShell>` so tab switches don't unmount it (HANDOFF
// 2026-04-30: lift viewer out of route into TabShell). The route fetches the
// payload server-side and hands it to TabShell via a custom event fired by
// `<WalkthroughMount>`.

type Params = Promise<{ id: string }>;

export default async function WalkthroughDetailPage({
  params,
}: {
  params: Params;
}) {
  await requireUser();
  const { id } = await params;
  const walkthrough = await getWalkthroughDetails(id);

  if (!walkthrough) {
    notFound();
  }

  return <WalkthroughMount details={walkthrough} />;
}
