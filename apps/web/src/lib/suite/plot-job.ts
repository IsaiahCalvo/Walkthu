import { createClient } from "@/utils/supabase/client";
import { downloadSuiteFile, SUITE_UUID } from "./suite-transfer";

export const LOCAL_PLOT_JOB = "Saved locally in Plot — open in Plot to sync";
const MAX_PLOT_FILE_BYTES = 200 * 1024 * 1024;

export async function downloadPlotJob(projectId: string, jobId: string) {
  if (!SUITE_UUID.test(projectId) || !SUITE_UUID.test(jobId)) throw new Error("This Plot drawing link is invalid.");
  const db = createClient();
  const { data: job, error: jobError } = await db.schema("public").rpc("plot_list_jobs")
    .eq("project_id", projectId).eq("id", jobId).maybeSingle();
  if (jobError || !job) throw new Error("Could not find that Plot drawing in this project.");

  // Supabase sends the signed-in user's shared JWT. The file service checks project access before signing the download.
  const { data, error } = await db.functions.invoke("plot-job-file", { body: { op: "download", jobId } });
  const failure = error ? await (error as { context?: Response }).context?.json().catch(() => null) : null;
  if (failure?.error === "no_file" || data?.error === "no_file") throw new Error(LOCAL_PLOT_JOB);
  if (error || data?.stored !== true || typeof data.url !== "string") {
    throw new Error("Could not reach Plot’s cloud file store. Try again.");
  }
  const bytes = data.bytes ?? null;
  if (bytes !== null && (!Number.isSafeInteger(bytes) || bytes <= 0 || bytes > MAX_PLOT_FILE_BYTES)) {
    throw new Error("The Plot drawing is too large or its size is invalid.");
  }
  const blob = await downloadSuiteFile(data.url, bytes, MAX_PLOT_FILE_BYTES, "Plot drawing");
  const { name } = job as { name?: unknown };
  return { blob, title: typeof name === "string" ? name : "Plot drawing" };
}
