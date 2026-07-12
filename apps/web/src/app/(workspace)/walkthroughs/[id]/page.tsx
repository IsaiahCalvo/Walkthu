import { requireUser } from "@/lib/auth";
import { WalkthroughMount } from "@/components/tab-shell/walkthrough-mount";

// The route stays lightweight so the workspace shell can close immediately.
// WalkthroughMount loads the token-bound initial payload after hydration and
// hands it to the always-mounted TabShell viewer registry.

type Params = Promise<{ id: string }>;

export default async function WalkthroughDetailPage({
  params,
}: {
  params: Params;
}) {
  await requireUser();
  const { id } = await params;
  return <WalkthroughMount walkthroughId={id} />;
}
