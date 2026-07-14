// Public share-link viewer. This route is intentionally unauthenticated, so
// token-bound database reads stay behind the server-only service-role client.

import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { PublicShareViewer } from "@/components/viewer/public-share-viewer";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import {
  assemblePublicShareDetails,
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
  type PublicShareLinkMeta,
} from "@/lib/walkthrough-read-model/public-share-assembler";
import { createPublicShareStorageUrlSigner } from "@/lib/walkthrough-read-model/public-share-asset-urls";

type Params = Promise<{ token: string }>;

export default async function SharedWalkthroughPage({
  params,
}: {
  params: Params;
}) {
  const { token } = await params;

  console.log("[share:public-resolve-attempt]", {
    tokenPrefix: token.slice(0, 8) + "...",
  });

  const result = await fetchWalkthroughForShare(token);
  if (!result) {
    console.warn("[share:public-resolve-not-found]", {
      tokenPrefix: token.slice(0, 8) + "...",
    });
    notFound();
  }

  const walkthroughId = result.details.id;
  console.log("[share:public-resolve-success]", {
    tokenPrefix: token.slice(0, 8) + "...",
    walkthroughId,
    floorCount: result.details.floors.length,
    nodeCount: result.details.nodes.length,
  });

  return (
    <PublicShareViewer
      initialData={result.details}
      mode="readonly"
      shareCreatedAt={result.linkMeta.createdAt}
      shareExpiresAt={result.linkMeta.expiresAt}
    />
  );
}

async function fetchWalkthroughForShare(
  token: string,
): Promise<{ details: WalkthroughDetails; linkMeta: PublicShareLinkMeta } | null> {
  const supabase = createSupabaseAdminClient();

  const { data, error } = await supabase.rpc(
    "get_public_share_walkthrough",
    { p_token: token },
  );

  if (error) {
    console.warn("[share:public-resolve-error] get_public_share_walkthrough failed", {
      tokenPrefix: token.slice(0, 8) + "...",
      message: error.message,
    });
    return null;
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | PublicShareBundleRow
    | null
    | undefined;
  const bundle = rowsFromPublicShareBundle(row);
  if (!bundle) return null;

  const details = await assemblePublicShareDetails({
    rows: bundle.rows,
    signer: createPublicShareStorageUrlSigner(token),
  });

  return { details, linkMeta: bundle.linkMeta };
}
