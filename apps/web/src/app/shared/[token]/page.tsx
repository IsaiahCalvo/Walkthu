// Public share-link viewer. This route is intentionally unauthenticated, so
// all database reads must stay behind token-bound SECURITY DEFINER RPCs.

import { notFound } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { WalkthroughViewer } from "@/components/viewer/walkthrough-viewer";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import {
  assemblePublicShareDetails,
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
  type PublicShareLinkMeta,
} from "@/lib/walkthrough-read-model/public-share-assembler";
import {
  createStorageUrlSigner,
  type StorageClient,
} from "@/lib/walkthrough-read-model/storage-urls";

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
    <WalkthroughViewer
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
  const supabase = await createClient();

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

  const storageClient = (await createServiceClient()) ?? supabase;
  const details = await assemblePublicShareDetails({
    rows: bundle.rows,
    signer: createStorageUrlSigner(storageClient as StorageClient),
  });

  return { details, linkMeta: bundle.linkMeta };
}

async function createServiceClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) return null;
  // Lazy import to avoid bundling on the client.
  const { createClient: createServiceRole } = await import(
    "@supabase/supabase-js"
  );
  return createServiceRole(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
