import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getWalkthroughDetails } from "@/lib/walkthroughs";
import { WalkthroughViewer } from "@/components/viewer/walkthrough-viewer";

// NEXT 16 NOTE — `next/dynamic({ ssr: false })` is NOT allowed inside a Server
// Component (per node_modules/next/dist/docs/01-app/02-guides/lazy-loading.md
// lines 94-95: "`ssr: false` is not supported in Server Components. You will
// see an error if you try to use it in Server Components"). The plan called
// for `dynamic({ ssr: false })` here, but Next 16 enforces this at compile
// time and the canonical workaround is to import the Client Component
// directly — Next's RSC boundary handles client-only execution. The Pitfall 4
// mitigation (no SSR for the react-pdf worker init module) is satisfied INSIDE
// `asset-canvas.tsx`, which uses `next/dynamic({ ssr: false })` from within a
// Client Component context to gate `pdf-renderer.tsx`. That's where the
// browser-only `pdfjs.GlobalWorkerOptions.workerSrc` write lives, and it
// stays out of the SSR pass.

type Params = Promise<{ id: string }>;

export default async function WalkthroughDetailPage({
  params,
}: {
  params: Params;
}) {
  await requireUser();
  const { id } = await params;
  const walkthrough = await getWalkthroughDetails(id);

  if (!walkthrough) {
    notFound();
  }

  return <WalkthroughViewer initialData={walkthrough} />;
}
