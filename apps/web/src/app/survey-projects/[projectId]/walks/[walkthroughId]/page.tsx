// A Walkthru walk inside a Survey Project, read only (KAL-595, Nightly flag
// `suite`). Survey's Project Walkthru tab links here. The gate is the Survey
// Project, not the walk: walkthru.get_project_walkthrough() runs as the signed-in
// person and returns the walk only when it was added to a Project they can
// open. So a Project member with no Walkthru access still sees the whole walk
// (nodes, notes, photos, audio, transcript), and nobody can change it here.

import { cache } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { webReleaseChannel } from "@/lib/release-channel";
import { shareTitle } from "@/lib/share-links";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { createClient } from "@/utils/supabase/server";
import { PublicShareViewer } from "@/components/viewer/public-share-viewer";
import type { WalkthroughDetails } from "@/lib/walkthroughs";
import {
  assemblePublicShareDetails,
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
  type PublicShareLinkMeta,
} from "@/lib/walkthrough-read-model/public-share-assembler";
import { withCategoriesAndPlaces } from "@/lib/walkthrough-read-model/public-share-categories";
import { createStorageUrlSigner } from "@/lib/walkthrough-read-model/storage-urls";

type Params = Promise<{ projectId: string; walkthroughId: string }>;

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Long enough to listen to a recording through; the access check has already
// run for this person when the links are made.
const PROJECT_WALK_URL_TTL_SECONDS = 60 * 60;

const loadProjectWalk = cache(fetchProjectWalk);

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { projectId, walkthroughId } = await params;
  const result = await loadProjectWalk(projectId, walkthroughId);
  return {
    title: shareTitle(result?.details.name, webReleaseChannel() === "nightly"),
    robots: { index: false, follow: false },
  };
}

export default async function SurveyProjectWalkPage({
  params,
}: {
  params: Params;
}) {
  const { projectId, walkthroughId } = await params;
  if (!UUID_RE.test(projectId) || !UUID_RE.test(walkthroughId)) notFound();

  const user = await getCurrentUser();
  if (!user) {
    redirect(
      `/auth?next=${encodeURIComponent(
        `/survey-projects/${projectId}/walks/${walkthroughId}`,
      )}`,
    );
  }

  const result = await loadProjectWalk(projectId, walkthroughId);
  if (!result) notFound();

  return (
    <PublicShareViewer
      initialData={result.details}
      mode="readonly"
      // Opened through the project: no link, so no link dates in the bar.
      shareCreatedAt={null}
    />
  );
}

async function fetchProjectWalk(
  projectId: string,
  walkthroughId: string,
): Promise<{ details: WalkthroughDetails; linkMeta: PublicShareLinkMeta } | null> {
  if (!UUID_RE.test(projectId) || !UUID_RE.test(walkthroughId)) return null;
  // The person's own session: the database checks the Project for them.
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_project_walkthrough", {
    p_project_id: projectId,
    p_walkthrough_id: walkthroughId,
  });
  if (error) {
    console.warn("[suite:project-walk-error]", {
      projectId,
      walkthroughId,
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

  // Files sit behind walk-only storage rules this person may not pass, so the
  // server signs them once the Project check above has let them in.
  const admin = createSupabaseAdminClient();
  const signer = createStorageUrlSigner(admin, {
    signedUrlTtlSeconds: PROJECT_WALK_URL_TTL_SECONDS,
  });
  const details = await assemblePublicShareDetails({
    rows: await withCategoriesAndPlaces(admin, bundle.rows),
    signer,
  });
  return { details, linkMeta: bundle.linkMeta };
}
