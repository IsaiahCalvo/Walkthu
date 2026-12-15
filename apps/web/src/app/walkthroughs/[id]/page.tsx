import { walkthroughReturnPath } from "@/lib/walkthrough-return-path";
import { requireUser } from "@/lib/auth";
import { WalkthroughMount } from "@/components/tab-shell/walkthrough-mount";

// Keep the route lightweight: the authenticated shell streams immediately,
// then WalkthroughMount loads the staged initial payload after hydration.

type Params = Promise<{ id: string }>;

export default async function WalkthroughDetailPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams?: Promise<{ share?: string | string[]; sheet?: string | string[] }>;
}) {
  const { id } = await params;
  const { share, sheet } = (await searchParams) ?? {};
  const query = new URLSearchParams();
  if (share) query.set("share", Array.isArray(share) ? share[0] ?? "" : share);
  if (typeof sheet === "string") query.set("sheet", sheet);
  await requireUser(walkthroughReturnPath(id, query));
  return <WalkthroughMount walkthroughId={id} />;
}
