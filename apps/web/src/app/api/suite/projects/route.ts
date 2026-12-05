import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { isWebFeatureOn } from "@/lib/release-channel";
import { createClient } from "@/utils/supabase/server";

const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export async function GET(request: Request): Promise<Response> {
  if (!isWebFeatureOn("suite")) return new Response(null, { status: 404 });
  const user = await getCurrentUser();
  if (!user || user.isGuest) return new Response(null, { status: 401 });

  const params = new URL(request.url).searchParams;
  const projectId = params.get("project");
  const offset = Number(params.get("offset") ?? 0);
  if ((projectId !== null && !UUID.test(projectId)) ||
      !Number.isSafeInteger(offset) || offset < 0) {
    return new Response(null, { status: 400 });
  }

  // Read projects as the signed-in user. Survey's policies determine access.
  const db = (await createClient()).schema("public");
  const headers = { "Cache-Control": "private, no-store" };
  if (projectId) {
    const { data, error } = await db.rpc("list_project_walkthroughs", { p_project_id: projectId });
    if (error) return new Response(null, { status: 502 });
    const walks = (data ?? []).map((walk: { walkthrough_id: string; name: string }) => ({
      id: walk.walkthrough_id,
      name: walk.name,
    }));
    return NextResponse.json({ walks }, { headers });
  }

  const { data, error } = await db
    .from("projects")
    .select("id,name")
    .is("user_archived_at", null)
    .order("name")
    .order("id")
    .range(offset, offset + PAGE_SIZE);
  if (error) return new Response(null, { status: 502 });
  const rows = data ?? [];
  const projects = rows.slice(0, PAGE_SIZE);
  const nextOffset = rows.length > PAGE_SIZE ? offset + PAGE_SIZE : null;
  const previousOffset = offset > 0 ? Math.max(0, offset - PAGE_SIZE) : null;
  return NextResponse.json({ projects, nextOffset, previousOffset }, { headers });
}
