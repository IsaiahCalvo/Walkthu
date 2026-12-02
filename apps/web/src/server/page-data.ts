import { getCurrentUser, getCurrentUserProfile } from "@/lib/auth";
import { enabledOAuthProviders } from "@/lib/auth-redirect";
import {
  isBlockedFromNightly,
  isWebFeatureOn,
  webReleaseChannel,
} from "@/lib/release-channel";
import { SIGN_IN_EMAIL_COOKIE } from "@/lib/sign-in-email-cookie";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { getTemplates, getWalkthroughsPage } from "@/lib/walkthroughs";
import {
  assemblePublicShareDetails,
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
  type PublicShareRows,
} from "@/lib/walkthrough-read-model/public-share-assembler";
import type { RawAnnotation } from "@/lib/walkthrough-read-model/details-mappers";
import { createPublicShareStorageUrlSigner } from "@/lib/walkthrough-read-model/public-share-asset-urls";
import { createStorageUrlSigner } from "@/lib/walkthrough-read-model/storage-urls";
import { cookies } from "@/lib/web-runtime/headers";
import { createClient } from "@/utils/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECT_WALK_URL_TTL_SECONDS = 60 * 60;
const PUBLIC_SHARE_ANNOTATION_LIMIT = 10_000;

async function hydrateFallbackPublicShareAnnotations(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  rows: PublicShareRows,
): Promise<PublicShareRows> {
  if (rows.annotations !== undefined) return rows;
  try {
    const walkthroughId = rows.walkthrough.id;
    const needsLayers = rows.walkthrough.annotation_layers === undefined;
    const [annotationsResult, layersResult] = await Promise.all([
      supabase
        .from("annotations")
        .select(
          "id, walkthrough_id, floor_id, page_index, kind, stroke, version, updated_at",
        )
        .eq("walkthrough_id", walkthroughId)
        .is("deleted_at", null)
        .order("created_at", { ascending: true })
        .limit(PUBLIC_SHARE_ANNOTATION_LIMIT),
      needsLayers
        ? supabase
            .from("walkthroughs")
            .select("annotation_layers")
            .eq("id", walkthroughId)
            .is("deleted_at", null)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
    ]);

    const annotations =
      !annotationsResult.error && Array.isArray(annotationsResult.data)
        ? (annotationsResult.data as RawAnnotation[])
        : [];
    const annotationLayers =
      needsLayers &&
      !layersResult.error &&
      layersResult.data &&
      typeof layersResult.data === "object" &&
      "annotation_layers" in layersResult.data
        ? (layersResult.data as { annotation_layers?: unknown }).annotation_layers
        : rows.walkthrough.annotation_layers;

    return {
      ...rows,
      walkthrough:
        annotationLayers !== undefined
          ? { ...rows.walkthrough, annotation_layers: annotationLayers }
          : rows.walkthrough,
      annotations,
    };
  } catch {
    return rows;
  }
}

export async function handleBootstrapRequest(): Promise<Response> {
  let user = null;
  try {
    user = await getCurrentUser();
  } catch (error) {
    // Allow unconfigured dev previews (e.g. /try) to boot cleanly.
    console.warn("[page-data:bootstrap] getCurrentUser failed:", error);
  }
  const channel = webReleaseChannel();
  const blockedFromNightly = isBlockedFromNightly(user, process.env);
  return Response.json({
    user,
    blockedFromNightly,
    stableUrl: process.env.WALKTHROUGH_STABLE_URL ?? null,
    isNightly: channel === "nightly",
    releaseChannel: channel,
    isDev: process.env.NODE_ENV === "development",
    oauthProviders: enabledOAuthProviders(),
  });
}

export async function handleAuthStateRequest(): Promise<Response> {
  const store = await cookies();
  const typedEmail = store.get(SIGN_IN_EMAIL_COOKIE)?.value ?? "";
  return Response.json({
    typedEmail,
    oauthProviders: enabledOAuthProviders(),
  });
}

export async function handleHomePageDataRequest(): Promise<Response> {
  const quickUser = await getCurrentUser();
  if (!quickUser) {
    return Response.json({ kind: "signed-out" });
  }

  if (quickUser.isGuest) {
    const supabase = await createClient();
    const { data: rows } = await supabase
      .from("walkthrough_guests")
      .select("walkthrough_id")
      .eq("user_id", quickUser.id)
      .order("joined_at", { ascending: false })
      .limit(5);
    for (const row of (rows ?? []) as { walkthrough_id: string }[]) {
      const { data: role } = await supabase.rpc(
        "current_user_walkthrough_guest_role",
        { p_walkthrough_id: row.walkthrough_id },
      );
      if (role === "editor") {
        return Response.json({
          kind: "guest-redirect",
          redirectTo: `/walkthroughs/${encodeURIComponent(row.walkthrough_id)}`,
        });
      }
    }
    return Response.json({ kind: "guest-ended" });
  }

  const [verifiedUser, walkthroughPage, templates] = await Promise.all([
    getCurrentUserProfile(),
    getWalkthroughsPage(),
    getTemplates(),
  ]);
  const user = verifiedUser ?? quickUser;

  return Response.json({
    kind: "home",
    initialUpdatedAtReferenceTimeMs: Date.now(),
    user: {
      id: user.id,
      email: user.email ?? null,
      verifiedDeletionEmail: verifiedUser?.email ?? null,
      displayName: user.displayName,
      preferences: user.preferences,
      accountPlan: user.accountPlan,
      billingPlanId: user.billingPlanId,
    },
    walkthroughs: walkthroughPage.walkthroughs,
    initialWalkthroughPageInfo: walkthroughPage.pageInfo,
    templates,
  });
}

export async function handleSharedWalkthroughDataRequest(
  token: string,
): Promise<Response> {
  const supabase = createSupabaseAdminClient();
  const { data, error } = await supabase.rpc("get_public_share_walkthrough", {
    p_token: token,
  });
  if (error) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | PublicShareBundleRow
    | null
    | undefined;
  const bundle = rowsFromPublicShareBundle(row);
  if (!bundle) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }

  const rows = await hydrateFallbackPublicShareAnnotations(supabase, bundle.rows);
  const details = await assemblePublicShareDetails({
    rows,
    signer: createPublicShareStorageUrlSigner(token),
  });

  return Response.json({
    details,
    linkMeta: bundle.linkMeta,
  });
}

export async function handleSurveyProjectWalkDataRequest(
  projectId: string,
  walkthroughId: string,
): Promise<Response> {
  if (!isWebFeatureOn("suite")) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }
  if (!UUID_RE.test(projectId) || !UUID_RE.test(walkthroughId)) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }

  const user = await getCurrentUser();
  if (!user) {
    return Response.json(
      {
        error: "Unauthorized",
        redirectTo: `/auth?next=${encodeURIComponent(
          `/survey-projects/${projectId}/walks/${walkthroughId}`,
        )}`,
      },
      { status: 401 },
    );
  }

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("get_project_walkthrough", {
    p_project_id: projectId,
    p_walkthrough_id: walkthroughId,
  });
  if (error) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }

  const row = (Array.isArray(data) ? data[0] : data) as
    | PublicShareBundleRow
    | null
    | undefined;
  const bundle = rowsFromPublicShareBundle(row);
  if (!bundle) {
    return Response.json({ error: "Not found." }, { status: 404 });
  }

  const signer = createStorageUrlSigner(createSupabaseAdminClient(), {
    signedUrlTtlSeconds: PROJECT_WALK_URL_TTL_SECONDS,
  });
  const details = await assemblePublicShareDetails({ rows: bundle.rows, signer });

  return Response.json({
    details,
    linkMeta: bundle.linkMeta,
  });
}
