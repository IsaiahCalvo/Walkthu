import { deleteWalkthroughsAction, renameWalkthroughAction } from "@/app/actions/walkthrough-management-actions";
import { uploadAndCreateWalkthrough, uploadFloorPlanToWalkthrough } from "@/lib/upload-flow";
import { createClient } from "@/utils/supabase/client";
import { parseImportKvjob, type ImportPage } from "./import-kvjob";
import { parsePlotJob } from "./import-plot-job";
import { downloadPlotJob } from "./plot-job";
import { linkProjectWalk } from "./project-client";
import { downloadSuiteTransfer } from "./suite-transfer";

async function requireProjectEditor(projectId: string) {
  const { data: allowed, error: roleError } = await createClient().schema("public").rpc("user_can_access_project", {
    proj_id: projectId, required_role: "editor",
  });
  if (roleError || allowed !== true) throw new Error("You need edit access to import into this project.");
}

export async function importSuiteWalkthrough(projectId: string, transferId: string, userId: string) {
  await requireProjectEditor(projectId);
  const { blob } = await downloadSuiteTransfer(projectId, transferId);
  return importLocalWalkthrough(blob, userId, projectId);
}

export async function importPlotWalkthrough(projectId: string, jobId: string, userId: string) {
  await requireProjectEditor(projectId);
  const { blob, title } = await downloadPlotJob(projectId, jobId);
  return saveImportedWalkthrough(await parsePlotJob(blob, title), userId, projectId);
}

export async function importLocalWalkthrough(blob: Blob, userId: string, projectId?: string) {
  const job = await parseImportKvjob(blob).catch((error: unknown) => {
    if (error instanceof Error && error.name !== "ZodError" && !(error instanceof SyntaxError)) throw error;
    throw new Error("The job package has an invalid manifest.");
  });
  return saveImportedWalkthrough(job, userId, projectId);
}

async function saveImportedWalkthrough(job: { title: string; pages: ImportPage[] }, userId: string, projectId?: string) {
  const db = createClient();
  const first = await uploadAndCreateWalkthrough({ file: job.pages[0].file, onProgress: () => {} });
  if (!first.ok) throw new Error(first.reason);
  const walkthroughId = first.walkthroughId;

  try {
    const renamed = await renameWalkthroughAction({ walkthroughId, name: job.title });
    if (!renamed.ok) throw new Error(renamed.reason);
    const categories = new Map<string, string>();
    for (const [levelIndex, page] of job.pages.entries()) {
      const plan = levelIndex === 0 ? first : await uploadFloorPlanToWalkthrough({
        walkthroughId, floorName: page.title, levelIndex, file: page.file, onProgress: () => {},
      });
      if (!plan.ok) throw new Error(plan.reason);
      if (levelIndex === 0) {
        const { error } = await db.from("floors").update({ name: page.title }).eq("id", plan.floorId);
        if (error) throw new Error("Could not name the first sheet.");
      }
      const rows = [];
      for (const pin of page.pins) {
        const category = pin.library?.categoryName?.trim();
        let categoryId = category ? categories.get(category) : undefined;
        if (category && !categoryId) {
          const id = crypto.randomUUID();
          const { error } = await db.from("node_types").insert({
            id, owner_id: userId, walkthrough_id: walkthroughId, client_id: id, name: category,
          });
          if (error) throw new Error("Could not create an imported node category.");
          categories.set(category, id);
          categoryId = id;
        }
        rows.push({
          owner_id: userId, walkthrough_id: walkthroughId, floor_id: plan.floorId,
          client_id: crypto.randomUUID(), node_type_id: categoryId ?? null,
          title: pin.tag.trim() || category || "Node", page_index: 0,
          x_pct: pin.position.x, y_pct: pin.position.y, x: pin.position.x, y: pin.position.y,
          suite_device_id: pin.suiteId ?? null, location: pin.location ?? null,
        });
      }
      for (let index = 0; index < rows.length; index += 250) {
        const { error } = await db.from("nodes").insert(rows.slice(index, index + 250));
        if (error) throw new Error("Could not save the editable nodes on an imported sheet.");
      }
    }
    if (projectId) await linkProjectWalk(projectId, walkthroughId);
    return walkthroughId;
  } catch (error) {
    const removed = await deleteWalkthroughsAction([walkthroughId]).catch(() => null);
    if (!removed?.ok) throw new Error("Import stopped. A partial document may still be in Documents.");
    throw error;
  }
}
