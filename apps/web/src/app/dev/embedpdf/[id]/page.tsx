import Link from "next/link";
import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getDevEmbedPdfAssetPayload } from "@/lib/dev/embedpdf-asset";
import { getWalkthroughDetails, type FloorAssetRecord } from "@/lib/walkthroughs";
import { EmbedPdfPrototype } from "@/components/dev/embedpdf-prototype";

type Params = Promise<{ id: string }>;

function pickPrototypePdf(walkthrough: Awaited<ReturnType<typeof getWalkthroughDetails>>) {
  if (!walkthrough) return null;

  for (const floor of walkthrough.floors) {
    const activeAsset =
      floor.floor_assets.find((asset) => asset.id === floor.active_asset_id) ??
      floor.floor_assets.find((asset) => asset.signedUrl) ??
      floor.floor_assets[0];

    if (activeAsset?.format === "pdf") {
      return { floorId: floor.id, floorName: floor.name, asset: activeAsset };
    }
  }

  return null;
}

function pdfUrl(asset: FloorAssetRecord) {
  return `/api/floor-assets/${asset.id}/file?embedpdf=1`;
}

export default async function EmbedPdfPrototypePage({
  params,
}: {
  params: Params;
}) {
  if (process.env.NODE_ENV === "production") {
    await requireUser();
  }
  const { id } = await params;
  const walkthrough = await getWalkthroughDetails(id);

  if (!walkthrough) {
    notFound();
  }

  const pickedPdf = pickPrototypePdf(walkthrough);
  const assetPayload = pickedPdf
    ? await getDevEmbedPdfAssetPayload(pickedPdf.asset.id)
    : null;

  return (
    <main className="min-h-screen bg-[#f4f3ef] text-[#171717]">
      <header className="flex h-14 items-center justify-between border-b border-black/10 bg-white px-4">
        <div className="min-w-0">
          <div className="truncate text-sm font-semibold">
            EmbedPDF Prototype
          </div>
          <div className="truncate text-xs text-black/55">{walkthrough.name}</div>
        </div>
        <Link
          href={`/walkthroughs/${walkthrough.id}`}
          className="rounded border border-black/15 bg-white px-3 py-1.5 text-xs font-medium hover:bg-black/[0.03]"
        >
          Back to viewer
        </Link>
      </header>

      {pickedPdf ? (
        <EmbedPdfPrototype
          documentId={pickedPdf.asset.id}
          documentDataBase64={assetPayload?.base64}
          documentName={
            pickedPdf.asset.original_filename ?? `${pickedPdf.floorName}.pdf`
          }
          documentUrl={pdfUrl(pickedPdf.asset)}
          floorId={pickedPdf.floorId}
          floorName={pickedPdf.floorName}
          storagePath={pickedPdf.asset.storage_path}
          walkthroughId={walkthrough.id}
          walkthroughName={walkthrough.name}
        />
      ) : (
        <section className="mx-auto mt-12 max-w-xl rounded border border-black/10 bg-white p-6 text-sm">
          This walkthrough does not have a PDF floor asset to test.
        </section>
      )}
    </main>
  );
}
