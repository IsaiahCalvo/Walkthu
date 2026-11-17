import { requireUser } from "@/lib/auth";
import { WalkthroughMount } from "@/components/tab-shell/walkthrough-mount";

// Keep the route lightweight: the authenticated shell streams immediately,
// then WalkthroughMount loads the staged initial payload after hydration.

type Params = Promise<{ id: string }>;

export default async function WalkthroughDetailPage({
  params,
}: {
  params: Params;
}) {
  const { id } = await params;
  await requireUser(`/walkthroughs/${encodeURIComponent(id)}`);
  return <WalkthroughMount walkthroughId={id} />;
}
