import "server-only";

import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import {
  assemblePublicShareDetails,
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
  type PublicShareLinkMeta,
} from "@/lib/walkthrough-read-model/public-share-assembler";
import { createPublicShareStorageUrlSigner } from "@/lib/walkthrough-read-model/public-share-asset-urls";

export type PublicShareWalkthrough = {
  details: WalkthroughDetails;
  linkMeta: PublicShareLinkMeta;
};

export async function resolvePublicShareWalkthrough(
  token: string,
): Promise<PublicShareWalkthrough | null> {
  const tokenPrefix = `${token.slice(0, 8)}...`;
  console.log("[share:public-resolve-attempt]", { tokenPrefix });
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.rpc("get_public_share_walkthrough", {
    p_token: token,
  });

  if (error) {
    console.warn(
      "[share:public-resolve-error] get_public_share_walkthrough failed",
      { tokenPrefix, message: error.message },
    );
    return null;
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | PublicShareBundleRow
    | null
    | undefined;
  const bundle = rowsFromPublicShareBundle(row);
  if (!bundle) {
    console.warn("[share:public-resolve-not-found]", { tokenPrefix });
    return null;
  }

  const details = await assemblePublicShareDetails({
    rows: bundle.rows,
    signer: createPublicShareStorageUrlSigner(token),
  });
  console.log("[share:public-resolve-success]", {
    tokenPrefix,
    walkthroughId: details.id,
    floorCount: details.floors.length,
    nodeCount: details.nodes.length,
  });
  return { details, linkMeta: bundle.linkMeta };
}
