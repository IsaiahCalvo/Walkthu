import { signInParts } from "@/lib/sign-in-parts";
import { inIdChunks } from "@/lib/in-id-chunks";
import { NextResponse } from "next/server";
import { projectNamePattern } from "@walkthrough/shared";
import { planConfigFor } from "@/lib/account-plan";
import { getCurrentUserResult, type CurrentUser } from "@/lib/auth";
import { createClient } from "@/utils/supabase/server";
import { LOOSE_SURVEY_DOCUMENTS, PROJECT_NAME_MAX, PROJECT_NAME_TAKEN, isLooseSurveyDocuments, type ArchivedProject, type ProjectAsset, type ProjectEntry } from "@/lib/suite/project-types";

const PAGE_SIZE = 50;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const headers = { "Cache-Control": "private, no-store" };
/** Any case, and any run of spaces, reads as the same name (Survey's rule). */
const sameNamePattern = (name: string) => `^\\s*${name.split(/\s+/).map(projectNamePattern).join("\\s+")}\\s*$`;
const fail = (status: number) => new Response(null, { status, headers });

// A stall at the sign-in service is not a sign-out: answer 503 so the app
// tries again instead of treating the person as signed out (KAL-957).
async function signedInUser(): Promise<CurrentUser | Response> {
  const { user, transientError } = await getCurrentUserResult();
  if (transientError) return new Response(null, { status: 503, headers: { ...headers, "Retry-After": "5" } });
  if (!user || user.isGuest) return fail(401);
  return user;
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
  const user = await signedInUser();
  if (user instanceof Response) return user;
  const params = new URL(request.url).searchParams;
  if (isLooseSurveyDocuments(params.get("project"))) {
    const { data, error } = await looseSurveyDocuments(user.id, "id,name");
    if (error) return fail(502);
    return NextResponse.json({
      project: LOOSE_SURVEY_DOCUMENTS, walks: [], documents: assets(data, "id"), drawings: [],
    }, { headers });
  }
  if (params.get("archived") === "1") return archivedProjects(user.id);
  const roleIds = params.get("roles");
  if (roleIds !== null) return projectRoles(roleIds);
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
    // Only the person who made the project may delete it (archive_project
    // checks projects.user_id), not a member promoted to owner. The same row
    // holds the description and the cover the project page shows.
    const { data: look, error: lookError } = await db.from("projects").select("user_id,description,cover_path").eq("id", projectId).maybeSingle();
    const row = look as { user_id?: string | null; description?: string | null; cover_path?: string | null } | null;
    const project: ProjectEntry = {
      id: projectId, name, role,
      ...(role === "owner" && !lookError ? { creator: row?.user_id === user.id } : {}),
      ...(row?.description ? { description: row.description } : {}),
      ...(row?.cover_path ? { coverPath: row.cover_path } : {}),
    };
    // Each Survey document's owner, so Delete's confirm counts only the ones
    // that go to Archive with the project (archive_project takes the
    // creator's own and leaves the members' where they are). The asset RPC
    // also lists documents in Survey's Archive (#1071) and older versions of a
    // document (#1085): both are left out, as in Survey.
    const ownedDocuments = async (documents: ProjectAsset[]) => {
      if (!documents.length) return documents;
      const owners = new Map<string, string>();
      const leftOut = new Set<string>();
      for (let at = 0; at < documents.length; at += 100) {
        const page = documents.slice(at, at + 100);
        const found = await db.from("documents").select("id,user_id,superseded_by,user_archived_at").in("id", page.map(({ id }) => id));
        if (found.error) return documents;
        for (const row of (found.data ?? []) as { id: string; user_id?: string | null; superseded_by?: string | null; user_archived_at?: string | null }[]) {
          if (row.superseded_by || row.user_archived_at) leftOut.add(row.id);
          if (typeof row.user_id === "string") owners.set(row.id, row.user_id);
        }
      }
      return documents.filter(({ id }) => !leftOut.has(id)).map((document) => {
        const ownerId = owners.get(document.id);
        return ownerId ? { ...document, ownerId } : document;
      });
    };
    // A walk's own row is only readable by the people on it. The project's
    // list names the rest for everyone else on the project (KAL-1017).
    const withTeammateRows = async (walks: ProjectAsset[], rows: unknown) => {
      const told = new Map((Array.isArray(rows) ? rows : []).map((row) => [row?.id, row] as const));
      const paths = [...told.values()].flatMap((row) => typeof row?.preview?.path === "string" && row.owner_id !== user.id ? [row.preview.path as string] : []);
      const signed = paths.length
        ? await signInParts((some) => supabase.storage.from("walkthrough-assets").createSignedUrls(some, 3600), paths).catch(() => null)
        : null;
      const urls = new Map((signed?.data ?? []).map(({ path, signedUrl }) => [path, signedUrl] as const));
      return walks.map((walk) => {
        const row = told.get(walk.id);
        const signedUrl = urls.get(row?.preview?.path);
        return {
          ...walk,
          ...(typeof row?.owner_id === "string" ? { ownerId: row.owner_id } : {}),
          ...(typeof row?.owner_name === "string" && row.owner_name.trim() ? { ownerName: row.owner_name.trim() } : {}),
          ...(typeof row?.updated_at === "string" ? { updatedAt: row.updated_at } : {}),
          ...(signedUrl ? { preview: {
            format: typeof row.preview.format === "string" ? row.preview.format : "jpeg", signedUrl, originalFilename: null,
            width: Number(row.preview.width) || null, height: Number(row.preview.height) || null,
            ...([90, 180, 270].includes(row.preview.rotation) ? { rotation: row.preview.rotation as 90 | 180 | 270 } : {}),
          } } : {}),
        };
      });
    };
    // Leaves out documents in Archive and adds each one's owner, so Home can
    // tell whether this person may delete it (not only the ones on its own
    // paginated list).
    const activeWalks = async (rows: unknown) => {
      const walks = await withTeammateRows(assets(rows, "walkthrough_id"), rows);
      if (!walks.length) return walks;
      const active: ProjectAsset[] = [];
      for (let offset = 0; offset < walks.length; offset += 100) {
        const page = walks.slice(offset, offset + 100);
        const found = await supabase.from("walkthroughs").select("id,owner_id,archived_at")
          .in("id", page.map(({ id }) => id));
        const rows = (found.data ?? []) as { id: string; owner_id?: string | null; archived_at?: string | null }[];
        const hidden = new Set(rows.filter((row) => row.archived_at).map(({ id }) => id));
        const owners = new Map(rows.flatMap((row) => typeof row.owner_id === "string" ? [[row.id, row.owner_id] as const] : []));
        active.push(...page.filter(({ id }) => !hidden.has(id)).map((walk) => {
          const ownerId = owners.get(walk.id);
          return ownerId ? { ...walk, ownerId } : walk;
        }));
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
        walks: await activeWalks(result.data?.walkthroughs),
        documents: await ownedDocuments(assets(result.data?.documents, "document_id")),
        drawings: drawings.map((drawing) => ({ ...drawing, hasCloudFile: status.get(drawing.id) ?? drawing.hasCloudFile })),
      }, { headers });
    }
    if (!["PGRST202", "42883"].includes(result.error.code)) return fail(result.error.code === "42501" ? 403 : 502);

    // The legacy walk RPC reads project_walkthroughs and applies membership rules.
    const [walks, documents, drawings] = await Promise.all([
      db.rpc("list_project_walkthroughs", { p_project_id: projectId }),
      db.from("documents").select("id,name,user_id").eq("project_id", projectId).is("superseded_by", null).is("user_archived_at", null),
      db.rpc("plot_list_jobs").eq("project_id", projectId),
    ]);
    if (walks.error || documents.error || drawings.error) return fail(502);
    return NextResponse.json({
      project,
      walks: await activeWalks(walks.data),
      documents: assets(documents.data, "id").map((document) => {
        const row = (documents.data as { id: string; user_id?: string | null }[] | null)?.find(({ id }) => id === document.id);
        return typeof row?.user_id === "string" ? { ...document, ownerId: row.user_id } : document;
      }),
      drawings: assets(drawings.data, "id"),
    }, { headers });
  }

  const list = db.rpc("plot_my_projects");
  const pattern = projectNamePattern(params.get("q") ?? "");
  if (pattern) list.regexIMatch("name", pattern);
  const { data, error } = await list.order("updated_at", { ascending: false })
    .order("project_id").range(offset, offset + PAGE_SIZE);
  if (error) return fail(502);
  const rows: { project_id: string; name: string; role: string }[] = data ?? [];
  const loose = offset === 0 && params.get("survey") === "1"
    ? await looseSurveyDocuments(user.id, "id", true)
    : null;
  const pageRows = rows.slice(0, PAGE_SIZE);
  // Which of these this person made: only the maker may delete a project
  // (archive_project), not a member promoted to owner. Left out when it
  // can't be read; Home then goes by the role. The same rows hold the
  // description and the cover, so a project opens with them in place and
  // nothing moves down when the rest of the project arrives.
  const looks = pageRows.length
    ? await db.from("projects").select("id,user_id,description,cover_path").in("id", pageRows.map(({ project_id: id }) => id))
    : null;
  const lookOf = looks && !looks.error
    ? new Map(((looks.data ?? []) as { id: string; user_id?: string | null; description?: string | null; cover_path?: string | null }[]).map((row) => [row.id, row]))
    : null;
  const projects: ProjectEntry[] = pageRows.map(({ project_id: id, name, role }) => {
    const look = lookOf?.get(id);
    return {
      id, name, role,
      ...(lookOf && role === "owner" ? { creator: look?.user_id === user.id } : {}),
      ...(look?.description ? { description: look.description } : {}),
      ...(look?.cover_path ? { coverPath: look.cover_path } : {}),
    };
  });
  let linkedProjectId: string | undefined;
  let archivedProject: { id: string; name: string } | undefined;
  if (walkId) {
    const { data: links, error } = await db.from("project_walkthroughs")
      .select("project_id").eq("walkthrough_id", walkId).order("created_at");
    if (error) return fail(502);
    // The first of its projects this person can open: one in Archive, or no longer shared, is passed over.
    for (const { project_id: linkId } of (links ?? []) as { project_id: string }[]) {
      if (projects.some(({ id }) => id === linkId)) {
        linkedProjectId = linkId;
        break;
      }
      const { data: linked } = await db.rpc("plot_my_projects").eq("project_id", linkId).maybeSingle();
      if (!linked) continue;
      const { project_id: id, name, role } = linked as (typeof rows)[number];
      projects.unshift({ id, name, role });
      linkedProjectId = id;
      break;
    }
    // None: its project may be in your own Archive, where only its owner sees it (KAL-1055).
    if (!linkedProjectId && links?.length) {
      const { data: away } = await db.from("projects").select("id,name").eq("user_id", user.id)
        .in("id", links.map(({ project_id: id }: { project_id: string }) => id))
        .not("user_archived_at", "is", null).order("user_archived_at", { ascending: false }).limit(1);
      const row = (away as { id: string; name: string | null }[] | null)?.[0];
      if (row) archivedProject = { id: row.id, name: row.name?.trim() || "Untitled project" };
    }
  }
  return NextResponse.json({
    projects, linkedProjectId, archivedProject,
    nextOffset: rows.length > PAGE_SIZE ? offset + PAGE_SIZE : null,
    previousOffset: offset > 0 ? Math.max(0, offset - PAGE_SIZE) : null,
    ...(loose && !loose.error ? { looseSurveyCount: loose.count ?? 0 } : {}),
  }, { headers });
}

/**
 * Your projects in Survey's Archive (KAL-426), newest first, with how many
 * Survey documents went with each, for Home's Archive to list and restore.
 */
async function archivedProjects(userId: string): Promise<Response> {
  const supabase = await createClient();
  const db = supabase.schema("public");
  const { data, error } = await db.from("projects")
    .select("id,name,user_archived_at,user_archive_expires_at,archive_group_id")
    .eq("user_id", userId)
    .not("user_archived_at", "is", null)
    .order("user_archived_at", { ascending: false });
  // A database without Survey's Archive columns has nothing archived.
  if (error) return error.code === "42703" ? NextResponse.json({ projects: [] }, { headers }) : fail(502);
  const rows = (data ?? []) as {
    id: string; name: string | null; user_archived_at: string | null;
    user_archive_expires_at: string | null; archive_group_id: string | null;
  }[];
  const groups = rows.flatMap(({ archive_group_id: group }) => (group ? [group] : []));
  const counts = new Map<string, number>();
  if (groups.length) {
    const children = await inIdChunks<{ archive_group_id: string | null }>(groups, (some) =>
      db.from("documents").select("archive_group_id").in("archive_group_id", some));
    for (const row of children.data ?? []) {
      if (row.archive_group_id) counts.set(row.archive_group_id, (counts.get(row.archive_group_id) ?? 0) + 1);
    }
  }
  const projects: ArchivedProject[] = rows.filter(({ id }) => UUID.test(id)).map((row) => ({
    id: row.id,
    name: row.name?.trim() || "Untitled project",
    archivedAt: row.user_archived_at,
    expiresAt: row.user_archive_expires_at,
    documentCount: row.archive_group_id ? counts.get(row.archive_group_id) ?? 0 : 0,
  }));
  return NextResponse.json({ projects }, { headers });
}

/** This person's role in each of up to 50 projects (none: not a member). */
async function projectRoles(list: string): Promise<Response> {
  const ids = [...new Set(list.split(",").filter(Boolean))];
  if (!ids.length || ids.length > PAGE_SIZE || !ids.every((id) => UUID.test(id))) return fail(400);
  const supabase = await createClient();
  const { data, error } = await supabase.schema("public").rpc("plot_my_projects").in("project_id", ids);
  if (error) return fail(502);
  const roles: Record<string, string> = {};
  for (const row of (data ?? []) as { project_id?: unknown; role?: unknown }[]) {
    if (typeof row.project_id === "string" && typeof row.role === "string") roles[row.project_id] = row.role;
  }
  return NextResponse.json({ roles }, { headers });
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

/**
 * Why the database refused a new project, when the plan is the reason. Its
 * row rule holds the limit (one project on Free) and says only "refused".
 */
async function projectLimitReason(
  db: ReturnType<Awaited<ReturnType<typeof createClient>>["schema"]>,
  userId: string,
): Promise<string | null> {
  const [limit, count] = await Promise.all([
    db.rpc("get_project_limit", { p_user_id: userId }),
    db.rpc("get_active_project_count", { p_user_id: userId }),
  ]);
  if (limit.error || count.error || typeof limit.data !== "number" || Number(count.data) < limit.data) return null;
  return `Your plan allows ${limit.data} active ${limit.data === 1 ? "project" : "projects"}.`;
}

export async function POST(request: Request): Promise<Response> {
  const user = await signedInUser();
  if (user instanceof Response) return user;
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415);
  const input = await request.json().catch(() => null);
  if (!input) return fail(400);

  const supabase = await createClient();
  const db = supabase.schema("public");
  if (input.op === "create-project") {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name || name.length > PROJECT_NAME_MAX) return fail(400);
    const taken = await db.rpc("plot_my_projects").regexIMatch("name", sameNamePattern(name)).limit(1);
    if (taken.data?.length) return NextResponse.json({ error: PROJECT_NAME_TAKEN }, { status: 409, headers });
    const { data, error } = await db.from("projects").insert({ name, user_id: user.id })
      .select("id,name").single();
    if (error) {
      const reason = error.code === "42501" ? await projectLimitReason(db, user.id) : null;
      return reason ? NextResponse.json({ error: reason }, { status: 409, headers }) : fail(502);
    }
    return NextResponse.json({ ...data, role: "owner" }, { headers });
  }

  const { projectId } = input;
  const needsProject = ["link", "unlink", "rename-project", "archive-project", "restore-project"].includes(input.op);
  if ((needsProject || projectId !== undefined) && (typeof projectId !== "string" || !UUID.test(projectId))) return fail(400);
  if (input.op === "link") {
    if (typeof input.walkthroughId !== "string" || !UUID.test(input.walkthroughId)) return fail(400);
    const { error } = await db.from("project_walkthroughs")
      .upsert({ project_id: projectId, walkthrough_id: input.walkthroughId },
        { onConflict: "project_id,walkthrough_id", ignoreDuplicates: true });
    return error ? fail(error.code === "42501" ? 403 : 502) : new Response(null, { status: 204, headers });
  }
  // Takes a document out of a project (Move's second half, and "Remove from
  // project"). The document itself stays; the row rules allow it to a project
  // editor only.
  if (input.op === "unlink") {
    if (typeof input.walkthroughId !== "string" || !UUID.test(input.walkthroughId)) return fail(400);
    const { data, error } = await db.from("project_walkthroughs").delete()
      .eq("project_id", projectId).eq("walkthrough_id", input.walkthroughId)
      .select("walkthrough_id");
    if (error) return fail(error.code === "42501" ? 403 : 502);
    // No row back: the row rules hid it (a viewer), or it was not there.
    return Array.isArray(data) && data.length ? new Response(null, { status: 204, headers }) : fail(403);
  }
  if (input.op === "rename-project") {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name || name.length > PROJECT_NAME_MAX) return fail(400);
    // The same rule as a new project: two you can see never share a name.
    const taken = await db.rpc("plot_my_projects").regexIMatch("name", sameNamePattern(name)).neq("project_id", projectId).limit(1);
    if (taken.data?.length) return NextResponse.json({ error: PROJECT_NAME_TAKEN }, { status: 409, headers });
    const { data, error } = await db.from("projects").update({ name }).eq("id", projectId)
      .select("id").maybeSingle();
    if (error) return fail(error.code === "42501" ? 403 : 502);
    // No row back: the row rules hid it, so this person may not rename it.
    return data ? new Response(null, { status: 204, headers }) : fail(403);
  }
  // Survey's own project Archive (KAL-429): the project and its Survey
  // documents go to Archive as one item, owner only, and come back together.
  if (input.op === "archive-project" || input.op === "restore-project") {
    const { data, error } = await db.rpc(input.op === "archive-project" ? "archive_project" : "restore_project",
      { p_project_id: projectId });
    const restoring = input.op === "restore-project";
    if (error) {
      const missing = ["PGRST202", "42883"].includes(error.code);
      return NextResponse.json({
        error: missing
          ? `${restoring ? "Restoring" : "Deleting"} projects is not available on this server yet.`
          : `The project could not be ${restoring ? "restored" : "deleted"}.`,
      }, { status: missing ? 501 : 502, headers });
    }
    const result = data as { ok?: boolean; reason?: string } | null;
    if (result?.ok === true) return new Response(null, { status: 204, headers });
    const reason = result?.reason;
    return NextResponse.json({
      error: reason === "not_owner" ? `Only the project’s owner can ${restoring ? "restore" : "delete"} it.`
        : reason === "not_found" ? "That project no longer exists."
        : `The project could not be ${restoring ? "restored" : "deleted"}.`,
    }, { status: reason === "not_owner" ? 403 : reason === "not_found" ? 404 : 409, headers });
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
