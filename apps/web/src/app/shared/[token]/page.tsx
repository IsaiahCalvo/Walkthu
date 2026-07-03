// Public share-link viewer. This route is intentionally unauthenticated, so
// token-bound database reads stay behind the server-only service-role client.

import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { clientIpFromHeaders, limit } from "@/lib/rate-limit";
import { WalkthroughViewer } from "@/components/viewer/walkthrough-viewer";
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

  // Per-IP + per-token cap so an unauthenticated visitor can't loop the public
  // share render (each render fans out to a service-role RPC + asset signing).
  // Uses the dedicated `share-page` policy — NOT `share-asset` — so a single
  // page open's render hit does not draw down the same bucket that the viewer's
  // per-asset image/PDF requests consume (that shared-bucket collision would
  // 429 an ordinary multi-asset walkthrough on its first load).
  const requestHeaders = await headers();
  const ip = clientIpFromHeaders(requestHeaders);
  const [ipGate, tokenGate] = await Promise.all([
    limit("share-page", ip, "ip"),
    limit("share-page", token, "token"),
  ]);
  if (!ipGate.allowed || !tokenGate.allowed) {
    return <ShareRateLimited />;
  }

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

function ShareRateLimited() {
  return (
    <main className="flex h-full items-center justify-center bg-[var(--bg-canvas)] p-8 text-center text-[var(--text-primary)]">
      <div className="max-w-md">
        <h1 className="text-lg font-semibold">Too many requests</h1>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          This shared walkthrough is being opened too frequently. Please wait a
          moment and refresh.
        </p>
      </div>
    </main>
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
