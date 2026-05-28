import { requireUser } from "@/lib/auth";
import { getDevEmbedPdfAssetPayload } from "@/lib/dev/embedpdf-asset";
import { OriginalPdfComparison } from "@/components/dev/original-pdf-comparison";

type Params = Promise<{ assetId: string }>;

export default async function OriginalPdfAssetComparisonPage({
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
    <OriginalPdfComparison
      assetId={assetId}
      documentName={assetPayload?.originalFilename ?? "PDF asset test.pdf"}
    />
  );
}
