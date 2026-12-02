import { getCurrentUser, getCurrentUserProfile } from "@/lib/auth";
import { enabledOAuthProviders } from "@/lib/auth-redirect";
import { isCloudAiEnabled } from "@/lib/paid-ai-guard";
import { localTranscriptionConfigured } from "@/lib/transcription-ready";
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
} from "@/lib/walkthrough-read-model/public-share-assembler";
import { createPublicShareStorageUrlSigner } from "@/lib/walkthrough-read-model/public-share-asset-urls";
import { createStorageUrlSigner } from "@/lib/walkthrough-read-model/storage-urls";
import { cookies } from "@/lib/web-runtime/headers";
import { createClient } from "@/utils/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECT_WALK_URL_TTL_SECONDS = 60 * 60;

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
    // The web app runs in the browser, which can't read the server's
    // settings, so the server says whether Transcribe can run (#605).
    transcriptionReady: {
      cloud: isCloudAiEnabled(process.env),
      local: localTranscriptionConfigured(process.env),
    },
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

  const details = await assemblePublicShareDetails({
    rows: bundle.rows,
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
