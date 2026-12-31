import { getCurrentUser, getCurrentUserProfile, getCurrentUserResult } from "@/lib/auth";
import { enabledOAuthProviders } from "@/lib/auth-redirect";
import { isCloudAiEnabled } from "@/lib/paid-ai-guard";
import { localTranscriptionConfigured } from "@/lib/transcription-ready";
import {
  isBlockedFromNightly,
  webReleaseChannel,
} from "@/lib/release-channel";
import {
  SIGN_IN_EMAIL_COOKIE,
  SIGN_IN_EMAIL_PAGE_DATA_COOKIE,
} from "@/lib/sign-in-email-cookie";
import { createSupabaseAdminClient } from "@/lib/supabase-admin";
import { getTemplates, getWalkthroughsPage } from "@/lib/walkthroughs";
import { ListReadError } from "@/lib/walkthrough-read-model/errors";
import {
  assemblePublicShareDetails,
  rowsFromPublicShareBundle,
  type PublicShareBundleRow,
} from "@/lib/walkthrough-read-model/public-share-assembler";
import { withCategoriesAndPlaces } from "@/lib/walkthrough-read-model/public-share-categories";
import { createPublicShareStorageUrlSigner } from "@/lib/walkthrough-read-model/public-share-asset-urls";
import { openShareLink } from "@/lib/share-link-password-server";
import { hashShareToken } from "@/lib/share-links-server";
import { createStorageUrlSigner } from "@/lib/walkthrough-read-model/storage-urls";
import { cookies } from "@/lib/web-runtime/headers";
import { createClient } from "@/utils/supabase/server";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PROJECT_WALK_URL_TTL_SECONDS = 60 * 60;

// A session check that timed out or hit a 5xx says nothing about whether the
// person is signed in. Answering 503 lets the app try again instead of drawing
// the signed-out page over a session that is still good (KAL-957).
export function sessionCheckUnavailable(): Response {
  return Response.json(
    { error: "session_check_unavailable" },
    { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "5" } },
  );
}

export function listUnavailable(): Response {
  return Response.json(
    { error: "Couldn’t load your documents." },
    { status: 503, headers: { "Cache-Control": "no-store" } },
  );
}

export async function handleBootstrapRequest(): Promise<Response> {
  let user = null;
  try {
    const result = await getCurrentUserResult();
    if (result.transientError) return sessionCheckUnavailable();
    user = result.user;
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
  const typedEmail =
    store.get(SIGN_IN_EMAIL_PAGE_DATA_COOKIE)?.value ??
    store.get(SIGN_IN_EMAIL_COOKIE)?.value ??
    "";
  return Response.json({
    typedEmail,
    oauthProviders: enabledOAuthProviders(),
  });
}

export async function handleHomePageDataRequest(): Promise<Response> {
  const { user: quickUser, transientError } = await getCurrentUserResult();
  if (transientError) return sessionCheckUnavailable();
  if (!quickUser) {
    return Response.json({ kind: "signed-out" });
  }

  if (quickUser.isGuest) {
    const supabase = await createClient();
    const { data: rows, error: rowsError } = await supabase
      .from("walkthrough_guests")
      .select("walkthrough_id")
      .eq("user_id", quickUser.id)
      .order("joined_at", { ascending: false })
      .limit(5);
    // A read that failed says nothing about the link: never "it has ended".
    if (rowsError) return sessionCheckUnavailable();
    for (const row of (rows ?? []) as { walkthrough_id: string }[]) {
      const { data: role, error: roleError } = await supabase.rpc(
        "current_user_walkthrough_guest_role",
        { p_walkthrough_id: row.walkthrough_id },
      );
      if (roleError) return sessionCheckUnavailable();
      if (role === "editor") {
        return Response.json({
          kind: "guest-redirect",
          redirectTo: `/walkthroughs/${encodeURIComponent(row.walkthrough_id)}`,
        });
      }
    }
    return Response.json({ kind: "guest-ended" });
  }

  // Not an answer Home may show or keep: it stays on the last one (spa/pages.tsx).
  const lists = await Promise.all([
    getCurrentUserProfile(),
    getWalkthroughsPage(),
    getTemplates(),
  ]).catch((error: unknown) => {
    if (error instanceof ListReadError) return null;
    throw error;
  });
  if (!lists) return listUnavailable();
  const [verifiedUser, walkthroughPage, templates] = lists;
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
  cookieHeader: string | null = null,
): Promise<Response> {
  const { status } = await openShareLink(token, { cookieHeader });
  if (status !== "ok") {
    return status === "unknown"
      ? Response.json({ error: "Try again." }, { status: 503 })
      : Response.json({ error: "This link has a password." }, { status: 401 });
  }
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
    rows: await withCategoriesAndPlaces(supabase, bundle.rows),
    signer: createPublicShareStorageUrlSigner(token),
  });

  return Response.json({
    details,
    linkMeta: bundle.linkMeta,
  });
}

/**
 * Whether a view link still opens, for a page that already has the walk on
 * screen. Reads two rows and does not count as a view (#1017).
 */
export async function handleSharedWalkthroughCheckRequest(
  token: string,
): Promise<Response> {
  const { data, error } = await createSupabaseAdminClient()
    .from("share_links")
    .select("revoked_at,expires_at,walkthroughs(deleted_at)")
    .eq("token_hash", hashShareToken(token))
    .maybeSingle();
  if (error) return Response.json({ error: "Try again." }, { status: 503 });
  const link = data as {
    revoked_at: string | null;
    expires_at: string | null;
    walkthroughs: { deleted_at: string | null } | null;
  } | null;
  const open =
    link !== null &&
    link.revoked_at === null &&
    link.expires_at !== null &&
    Date.parse(link.expires_at) > Date.now() &&
    link.walkthroughs !== null &&
    link.walkthroughs.deleted_at === null;
  return Response.json({ open }, { headers: { "Cache-Control": "no-store" } });
}

/** The address of a walk that isn't in `projectId` any more: its own page for someone on the walk,
 * else another Project of theirs that holds it (KAL-1055). The database's own rules say who sees which. */
async function whereWalkIs(
  supabase: Awaited<ReturnType<typeof createClient>>,
  projectId: string,
  walkthroughId: string,
): Promise<string | null> {
  const [own, links] = await Promise.all([
    supabase.from("walkthroughs").select("id").eq("id", walkthroughId).is("deleted_at", null).maybeSingle(),
    supabase.schema("public").from("project_walkthroughs").select("project_id")
      .eq("walkthrough_id", walkthroughId).neq("project_id", projectId).order("created_at").limit(1),
  ]);
  if (own.data) return `/walkthroughs/${walkthroughId}`;
  const other = (links.data as { project_id: string }[] | null)?.[0];
  return other ? `/survey-projects/${other.project_id}/walks/${walkthroughId}` : null;
}

export async function handleSurveyProjectWalkDataRequest(
  projectId: string,
  walkthroughId: string,
): Promise<Response> {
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
  // The server didn't say: that is not "not here".
  if (error) return Response.json({ error: "Could not load." }, { status: 503 });

  const row = (Array.isArray(data) ? data[0] : data) as
    | PublicShareBundleRow
    | null
    | undefined;
  const bundle = rowsFromPublicShareBundle(row);
  if (!bundle) {
    const movedTo = await whereWalkIs(supabase, projectId, walkthroughId);
    if (movedTo) return Response.json({ movedTo }, { headers: { "Cache-Control": "no-store" } });
    return Response.json({ error: "Not found." }, { status: 404 });
  }

  const admin = createSupabaseAdminClient();
  const signer = createStorageUrlSigner(admin, {
    signedUrlTtlSeconds: PROJECT_WALK_URL_TTL_SECONDS,
  });
  const details = await assemblePublicShareDetails({
    rows: await withCategoriesAndPlaces(admin, bundle.rows),
    signer,
  });

  return Response.json({
    details,
    linkMeta: bundle.linkMeta,
  });
}
