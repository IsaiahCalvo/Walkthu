import Link from "next/link";
import { notFound } from "next/navigation";
import { EmbedPdfPrototype } from "@/components/dev/embedpdf-prototype";

export default async function EmbedPdfSamplePrototypePage() {
  if (process.env.NODE_ENV === "production") {
    notFound();
  }

  return (
    <main className="h-screen overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <EmbedPdfPrototype
        documentId="embedpdf-sample-floor-plan"
        documentName="EmbedPDF sample floor plan.pdf"
        documentUrl="/api/dev/embedpdf-sample/file"
        floorId="embedpdf-sample-floor"
        floorName="Sample floor plan"
        storagePath="api:/dev/embedpdf-sample/file"
        walkthroughId="embedpdf-sample"
        walkthroughName="EmbedPDF sample"
        backLink={<Link href="/">Back</Link>}
      />
    </main>
  );
}
