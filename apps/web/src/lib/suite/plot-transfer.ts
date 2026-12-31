import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getPublicSupabaseEnv } from "@/lib/env";
import { withSecondStep } from "@/lib/supabase/second-step";
import { isBlockedFromNightly } from "@/lib/release-channel";
import { accountPlanFromMetadata } from "@/lib/account-plan";
import { KVJOB_COMMENTS_LEFT_OUT_HEADER } from "./kvjob-comments-left-out";
import { KVJOB_MEDIA_LEFT_OUT_HEADER } from "./kvjob-media-left-out";
import { KVJOB_MARKS_LEFT_OUT_HEADER } from "./kvjob-redactions";
import { KVJOB_NODES_LEFT_OUT_HEADER } from "./kvjob-nodes-left-out";
import { KVJOB_PLANS_LEFT_OUT_HEADER } from "./kvjob-plans-left-out";

const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function plotTransferHeaders(request: Request): Headers | null {
  const origin = request.headers.get("Origin");
  if (!origin || (origin !== "https://plot.kalvoe.com" && origin !== "https://survey.kalvoe.com" && origin !== process.env.KALVOE_PLOT_TRANSFER_ORIGIN)) return null;
  return new Headers({
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization",
    "Access-Control-Expose-Headers": `${KVJOB_MEDIA_LEFT_OUT_HEADER}, ${KVJOB_NODES_LEFT_OUT_HEADER}, ${KVJOB_MARKS_LEFT_OUT_HEADER}, ${KVJOB_PLANS_LEFT_OUT_HEADER}, ${KVJOB_COMMENTS_LEFT_OUT_HEADER}`,
    "Cache-Control": "private, no-store",
    Vary: "Origin",
  });
}

export async function plotTransferClient(request: Request, projectId: string, walkId: string) {
  if (!UUID.test(projectId) || !UUID.test(walkId)) return { status: 400 } as const;
  const token = request.headers.get("Authorization")?.match(/^Bearer ([^\s,]+)$/i)?.[1];
  if (!token) return { status: 401 } as const;

  const { url, publishableKey, dbSchema } = getPublicSupabaseEnv("Walkthru transfer to Plot");
  const auth = createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: { user }, error } = await withSecondStep(auth.auth).getUser(token);
  if (error || !user || user.is_anonymous || user.role !== "authenticated") return { status: 401 } as const;
  const accountPlan = accountPlanFromMetadata({}, user.email_confirmed_at ? user.email : null, process.env, user.app_metadata);
  if (isBlockedFromNightly({ email: user.email, accountPlan }, process.env)) return { status: 403 } as const;

  const db = createClient(url, publishableKey, { accessToken: async () => token, db: { schema: dbSchema } });
  const catalog = db.schema("public");
  const { data: allowed, error: roleError } = await catalog.rpc("user_can_access_project", {
    proj_id: projectId, required_role: "editor",
  });
  if (roleError) return { status: 502 } as const;
  if (allowed !== true) return { status: 403 } as const;

  const { data: links, error: linkError } = await catalog.rpc("list_project_walkthroughs", { p_project_id: projectId })
    .eq("walkthrough_id", walkId).limit(1);
  if (linkError) return { status: 502 } as const;
  if (!links?.length) return { status: 404 } as const;

  // The existing export still checks the source walk and each file with this user's row policies.
  return { db } as const;
}
