import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { EmbedPdfPrototype } from "@/components/dev/embedpdf-prototype";
import { getDevEmbedPdfAssetPayload } from "@/lib/dev/embedpdf-asset";

type Params = Promise<{ assetId: string }>;

export default async function EmbedPdfAssetPrototypePage({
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
    <main className="h-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <EmbedPdfPrototype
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
    </main>
  );
}
