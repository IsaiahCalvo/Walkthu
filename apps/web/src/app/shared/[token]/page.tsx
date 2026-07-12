import { SharedWalkthroughBootstrap } from "@/components/viewer/shared-walkthrough-bootstrap";

type Params = Promise<{ token: string }>;

export default async function SharedWalkthroughPage({
  params,
}: {
  params: Params;
}) {
  const { token } = await params;
  return <SharedWalkthroughBootstrap token={token} />;
}
