import { NextResponse } from "next/server";
import { planConfigFor } from "@/lib/account-plan";
import { getCurrentUser } from "@/lib/auth";
import { loadHomeExtras } from "@/lib/walkthrough-read-model/home-extras";
import { createStorageUrlSigner } from "@/lib/walkthrough-read-model/storage-urls";
import type { FloorAssetRecord } from "@/lib/walkthrough-read-model/types";
import { createClient } from "@/utils/supabase/server";
import { LOOSE_SURVEY_DOCUMENTS, isLooseSurveyDocuments, type ProjectAsset, type ProjectEntry } from "@/lib/suite/project-types";

const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "private, no-store" };
const fail = (status: number) => new Response(null, { status, headers });
type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Last edited, Size and the plan picture: the project list is independent
 * of Home's paged documents, so those columns cannot come from that page. */
async function enrichWalkRows(supabase: Supabase, walks: ProjectAsset[]): Promise<ProjectAsset[]> {
  if (walks.length === 0) return walks;
  const ids = walks.map(({ id }) => id);
  const [meta, extras, thumbs] = await Promise.all([
    supabase.from("walkthroughs").select("id,updated_at").in("id", ids).is("deleted_at", null),
    loadHomeExtras(supabase, ids).catch(() => null),
    walkThumbnails(supabase, ids).catch(() => null),
  ]);
  const updated = new Map<string, string>();
  if (Array.isArray(meta?.data)) {
    for (const row of meta.data as { id?: unknown; updated_at?: unknown }[]) {
      if (typeof row?.id === "string" && typeof row.updated_at === "string") updated.set(row.id, row.updated_at);
    }
  }
  return walks.map((walk) => ({
    ...walk,
    ...(updated.has(walk.id) ? { updated_at: updated.get(walk.id) } : {}),
    ...(extras?.sizes.has(walk.id) ? { size_bytes: extras.sizes.get(walk.id) } : {}),
    ...(thumbs?.has(walk.id) ? { thumbnail: thumbs.get(walk.id) } : {}),
  }));
}

async function walkThumbnails(supabase: Supabase, ids: string[]) {
  const found = new Map<string, NonNullable<ProjectAsset["thumbnail"]>>();
  const { data, error } = await supabase
    .from("floor_assets")
    .select("id,walkthrough_id,kind,format,storage_path,original_filename,width,height")
    .in("walkthrough_id", ids)
    .eq("kind", "source")
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  if (error || !Array.isArray(data) || data.length === 0) return found;
  const first = new Map<string, FloorAssetRecord>();
  for (const raw of data as Record<string, unknown>[]) {
    if (typeof raw.walkthrough_id !== "string" || first.has(raw.walkthrough_id)) continue;
    if (typeof raw.id !== "string" || typeof raw.kind !== "string" || typeof raw.format !== "string" || typeof raw.storage_path !== "string") continue;
    first.set(raw.walkthrough_id, {
      id: raw.id,
      kind: raw.kind,
      format: raw.format,
      storage_path: raw.storage_path,
      original_filename: typeof raw.original_filename === "string" ? raw.original_filename : "",
      width: typeof raw.width === "number" ? raw.width : null,
      height: typeof raw.height === "number" ? raw.height : null,
    });
  }
  if (first.size === 0) return found;
  const signer = createStorageUrlSigner(supabase);
  await Promise.all([...first].map(async ([walkId, asset]) => {
    found.set(walkId, {
      format: asset.format,
      signedUrl: await signer.signedAssetUrl(asset),
      originalFilename: asset.original_filename,
      width: asset.width,
      height: asset.height,
    });
  }));
  return found;
}

function assets(rows: unknown, idKey: string): ProjectAsset[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row) => {
    const id = row?.[idKey] ?? row?.id;
    if (typeof id !== "string" || !UUID.test(id)) return [];
    const name = row.name ?? row.title;
    const transferId = row.transfer_id;
    return [{
      id,
      name: typeof name === "string" && name.trim() ? name : "Untitled",
      ...(typeof transferId === "string" && UUID.test(transferId) ? { transferId } : {}),
      ...("file_key" in row ? { hasCloudFile: typeof row.file_key === "string" && !!row.file_key } : {}),
    }];
  });
}

export async function GET(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user || user.isGuest) return fail(401);
  const params = new URL(request.url).searchParams;
  if (isLooseSurveyDocuments(params.get("project"))) {
    const { data, error } = await looseSurveyDocuments(user.id, "id,name");
    if (error) return fail(502);
    return NextResponse.json({
      project: LOOSE_SURVEY_DOCUMENTS, walks: [], documents: assets(data, "id"), drawings: [],
    }, { headers });
  }
  const projectId = params.get("project");
  const walkId = params.get("walk");
  const offset = Number(params.get("offset") ?? 0);
  if ([projectId, walkId].some((id) => id !== null && !UUID.test(id)) ||
      !Number.isSafeInteger(offset) || offset < 0 || offset > Number.MAX_SAFE_INTEGER - PAGE_SIZE) return fail(400);

  const supabase = await createClient();
  const db = supabase.schema("public");
  if (projectId) {
    const { data: member, error: memberError } = await db.rpc("plot_my_projects")
      .eq("project_id", projectId).maybeSingle();
    if (memberError) return fail(502);
    if (!member) return fail(403);
    const { name, role } = member as { name: string; role: string };
    const project: ProjectEntry = { id: projectId, name, role };
    const activeWalks = async (rows: unknown) => {
      const walks = assets(rows, "walkthrough_id");
      if (!walks.length) return walks;
      const active: ProjectAsset[] = [];
      for (let offset = 0; offset < walks.length; offset += 100) {
        const page = walks.slice(offset, offset + 100);
        const archived = await supabase.from("walkthroughs").select("id")
          .in("id", page.map(({ id }) => id)).not("archived_at", "is", null);
        const hidden = new Set((archived.data ?? []).map(({ id }) => id));
        active.push(...page.filter(({ id }) => !hidden.has(id)));
      }
      return active;
    };
    // The suite asset RPC lists the drawings but omits their cloud file status.
    const result = await db.rpc("suite_list_project_assets", { p_project_id: projectId });
    if (!result.error) {
      const drawings = assets(result.data?.plot_jobs, "job_id");
      const cloudJobs = drawings.length ? await db.rpc("plot_list_jobs").eq("project_id", projectId) : null;
      const status = new Map(assets(cloudJobs?.data, "id").map(({ id, hasCloudFile }) => [id, hasCloudFile]));
      return NextResponse.json({
        project,
        walks: await enrichWalkRows(supabase, await activeWalks(result.data?.walkthroughs)),
        documents: assets(result.data?.documents, "document_id"),
        drawings: drawings.map((drawing) => ({ ...drawing, hasCloudFile: status.get(drawing.id) ?? drawing.hasCloudFile })),
      }, { headers });
    }
    if (!["PGRST202", "42883"].includes(result.error.code)) return fail(result.error.code === "42501" ? 403 : 502);

    // The legacy walk RPC reads project_walkthroughs and applies membership rules.
    const [walks, documents, drawings] = await Promise.all([
      db.rpc("list_project_walkthroughs", { p_project_id: projectId }),
      db.from("documents").select("id,name").eq("project_id", projectId).is("user_archived_at", null),
      db.rpc("plot_list_jobs").eq("project_id", projectId),
    ]);
    if (walks.error || documents.error || drawings.error) return fail(502);
    return NextResponse.json({
      project,
      walks: await enrichWalkRows(supabase, await activeWalks(walks.data)),
      documents: assets(documents.data, "id"),
      drawings: assets(drawings.data, "id"),
    }, { headers });
  }

  const { data, error } = await db.rpc("plot_my_projects").order("updated_at", { ascending: false })
    .order("project_id").range(offset, offset + PAGE_SIZE);
  if (error) return fail(502);
  const rows: { project_id: string; name: string; role: string }[] = data ?? [];
  const loose = offset === 0 && params.get("survey") === "1"
    ? await looseSurveyDocuments(user.id, "id", true)
    : null;
  const projects: ProjectEntry[] = rows.slice(0, PAGE_SIZE).map(({ project_id: id, name, role }) => ({ id, name, role }));
  let linkedProjectId: string | undefined;
  if (walkId) {
    const { data: links, error } = await db.from("project_walkthroughs")
      .select("project_id").eq("walkthrough_id", walkId).order("created_at");
    if (error) return fail(502);
    linkedProjectId = links?.[0]?.project_id;
    if (linkedProjectId && !projects.some(({ id }) => id === linkedProjectId)) {
      const { data: linked } = await db.rpc("plot_my_projects").eq("project_id", linkedProjectId).maybeSingle();
      if (linked) {
        const { project_id: id, name, role } = linked as (typeof rows)[number];
        projects.unshift({ id, name, role });
      }
    }
  }
  return NextResponse.json({
    projects, linkedProjectId,
    nextOffset: rows.length > PAGE_SIZE ? offset + PAGE_SIZE : null,
    previousOffset: offset > 0 ? Math.max(0, offset - PAGE_SIZE) : null,
    ...(loose && !loose.error ? { looseSurveyCount: loose.count ?? 0 } : {}),
  }, { headers });
}

/** Your own live Survey documents in no project, as Survey's Documents page counts them. */
async function looseSurveyDocuments(userId: string, columns: string, head = false) {
  const supabase = await createClient();
  return supabase.schema("public").from("documents")
    .select(columns, head ? { head: true, count: "exact" } : undefined)
    .eq("user_id", userId)
    .is("project_id", null)
    .eq("archived", false)
    .is("superseded_by", null)
    .is("user_archived_at", null)
    .order("name")
    .order("id");
}

export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user || user.isGuest) return fail(401);
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415);
  const input = await request.json().catch(() => null);
  if (!input) return fail(400);

  const supabase = await createClient();
  const db = supabase.schema("public");
  if (input.op === "create-project") {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name || name.length > 200) return fail(400);
    const { data, error } = await db.from("projects").insert({ name, user_id: user.id })
      .select("id,name").single();
    if (error) return fail(502);
    return NextResponse.json({ ...data, role: "owner" }, { headers });
  }

  const { projectId } = input;
  if ((input.op === "link" || projectId !== undefined) && (typeof projectId !== "string" || !UUID.test(projectId))) return fail(400);
  if (input.op === "link") {
    if (typeof input.walkthroughId !== "string" || !UUID.test(input.walkthroughId)) return fail(400);
    const { error } = await db.from("project_walkthroughs")
      .upsert({ project_id: projectId, walkthrough_id: input.walkthroughId },
        { onConflict: "project_id,walkthrough_id", ignoreDuplicates: true });
    return error ? fail(error.code === "42501" ? 403 : 502) : new Response(null, { status: 204, headers });
  }

  if (input.op !== "new-walk") return fail(400);
  const limit = planConfigFor(user.accountPlan).activeWalkthroughLimit;
  if (projectId) {
    const { data: id, error } = await db.rpc("create_project_walkthrough", {
      p_project_id: projectId,
      p_active_walkthrough_limit: limit,
    });
    if (error?.code === "PT403") {
      return NextResponse.json({ error: "You need edit access to this project." }, { status: 403, headers });
    }
    if (error?.code === "PT409" && limit !== null) {
      return NextResponse.json({ error: `Your plan allows ${limit} active documents.` }, { status: 409, headers });
    }
    if (error || typeof id !== "string" || !UUID.test(id)) {
      console.error("[suite/projects] create_project_walkthrough failed", {
        projectId, code: error?.code, message: error?.message,
      });
      return NextResponse.json({
        error: error?.code === "PGRST202"
          ? "Project walkthrough creation is unavailable on this server."
          : "Could not create and link the walkthrough. Try again.",
      }, { status: 502, headers });
    }
    return NextResponse.json({ id }, { headers });
  }

  if (limit !== null) {
    const { count, error } = await supabase.from("walkthroughs").select("id", { head: true, count: "exact" })
      .eq("owner_id", user.id).is("deleted_at", null).is("archived_at", null);
    if (error) return fail(502);
    if ((count ?? 0) >= limit) {
      return NextResponse.json({ error: `Your plan allows ${limit} active documents.` }, { status: 409, headers });
    }
  }
  const id = crypto.randomUUID();
  const { error } = await supabase.from("walkthroughs").insert({
    id, owner_id: user.id, client_id: id, name: "Untitled document",
  });
  if (error) return fail(502);
  return NextResponse.json({ id }, { headers });
}
