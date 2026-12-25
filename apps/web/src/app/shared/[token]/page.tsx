// Public share-link viewer. This route is intentionally unauthenticated, so
// token-bound database reads stay behind the server-only service-role client.

import { cache } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { webReleaseChannel } from "@/lib/release-channel";
import { shareTitle } from "@/lib/share-links";
import { openShareLink } from "@/lib/share-link-password-server";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { PublicShareViewer } from "@/components/viewer/public-share-viewer";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import {
  assemblePublicShareDetails,
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
  type PublicShareLinkMeta,
} from "@/lib/walkthrough-read-model/public-share-assembler";
import { withCategoriesAndPlaces } from "@/lib/walkthrough-read-model/public-share-categories";
import { createPublicShareStorageUrlSigner } from "@/lib/walkthrough-read-model/public-share-asset-urls";

type Params = Promise<{ token: string }>;

// The title and the page both need the walk; one load per request.
const loadShare = cache(fetchWalkthroughForShare);

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { token } = await params;
  const result = await loadShare(token);
  return {
    title: shareTitle(result?.details.name, webReleaseChannel() === "nightly"),
    robots: { index: false, follow: false },
  };
}

export default async function SharedWalkthroughPage({
  params,
}: {
  params: Params;
}) {
  const { token } = await params;

  console.log("[share:public-resolve-attempt]", {
    tokenPrefix: token.slice(0, 8) + "...",
  });

  const result = await loadShare(token);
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
  const { status } = await openShareLink(token, { cookieHeader: (await headers()).get("cookie") });
  if (status !== "ok") return null;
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
    rows: await withCategoriesAndPlaces(supabase, bundle.rows),
    signer: createPublicShareStorageUrlSigner(token),
  });

  return { details, linkMeta: bundle.linkMeta };
}
