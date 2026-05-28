import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { getDevEmbedPdfAssetPayload } from "@/lib/dev/embedpdf-asset";
import { EmbedPdfTabCacheHarness } from "@/components/dev/embedpdf-tab-cache-harness";

type Params = Promise<{ assetId: string }>;

export default async function EmbedPdfTabCacheAssetPage({
  params,
}: {
  params: Params;
}) {
  if (process.env.NODE_ENV === "production") {
    await requireUser();
  }

  const { assetId } = await params;
  const assetPayload = await getDevEmbedPdfAssetPayload(assetId);

  return (
    <EmbedPdfTabCacheHarness
      documentId={assetId}
      documentDataBase64={assetPayload?.base64}
      documentName={assetPayload?.originalFilename ?? "PDF asset test.pdf"}
      documentUrl={`/api/floor-assets/${assetId}/file?embedpdf=1`}
      floorId="asset-test"
      floorName="PDF asset test"
      storagePath={assetPayload?.storagePath ?? `api:/floor-assets/${assetId}/file`}
      walkthroughId="asset-only"
      walkthroughName="EmbedPDF asset test"
      backLink={<Link href="/">Back</Link>}
    />
  );
}
