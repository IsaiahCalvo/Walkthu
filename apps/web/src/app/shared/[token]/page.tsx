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
import type { RawImportedPdfAnnotationEdit } from "@/lib/walkthrough-read-model/details-annotations";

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

  const [bundleResult, importedEditResult] = await Promise.all([
    supabase.rpc("get_public_share_walkthrough", { p_token: token }),
    supabase.rpc("get_public_imported_pdf_annotation_edits", {
      p_token: token,
    }),
  ]);

  if (bundleResult.error) {
    console.warn("[share:public-resolve-error] get_public_share_walkthrough failed", {
      tokenPrefix: token.slice(0, 8) + "...",
      message: bundleResult.error.message,
    });
    return null;
  }
  if (importedEditResult.error) {
    console.warn(
      "[share:public-resolve-error] imported PDF edit lookup failed",
      {
        tokenPrefix: token.slice(0, 8) + "...",
        message: importedEditResult.error.message,
      },
    );
    return null;
  }

  const row = (Array.isArray(bundleResult.data)
    ? bundleResult.data[0]
    : bundleResult.data) as
    | PublicShareBundleRow
    | null
    | undefined;
  const importedPdfAnnotationEdits = (
    Array.isArray(importedEditResult.data) ? importedEditResult.data : []
  ) as RawImportedPdfAnnotationEdit[];
  const bundle = rowsFromPublicShareBundle(
    row,
    importedPdfAnnotationEdits,
  );
  if (!bundle) return null;

  const details = await assemblePublicShareDetails({
    rows: bundle.rows,
    signer: createPublicShareStorageUrlSigner(token),
  });

  return { details, linkMeta: bundle.linkMeta };
}
