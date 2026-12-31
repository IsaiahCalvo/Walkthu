// The other apps' files in New / Import: one question for all Projects, never
// one for each (KAL-1082), so an account with many Projects gets its list as
// fast as one with none.
import { createClient } from "@/utils/supabase/client";
import { webReleaseChannel } from "@/lib/release-channel";
import { plotAppUrl } from "@/lib/suite-apps";
import type { ProjectEntry } from "@/lib/suite/project-types";
import type { OtherApp } from "./use-other-app-work";

export type OtherAppFile = {
  id: string; name: string; projectId?: string; projectName?: string; path?: string; transferId?: string;
  openUrl?: string; hasCloudFile?: boolean; canImport?: boolean;
};
type Answer = { data: unknown; error: unknown };
type Transfer = { id: string; project_id: string; source_app: string; target_app: string; title: string | null; metadata: { sourceId?: unknown } | null };
type Job = { id: string; project_id: string | null; name: string | null; file_key: string | null };

/** More Plot jobs than one answer holds come a page at a time. */
const PAGE = 500;
const database = () => createClient().schema("public");
const rowsOf = <Row,>({ data, error }: Answer): Row[] => {
  if (error) throw error;
  return Array.isArray(data) ? (data as Row[]) : [];
};

async function myProjects(): Promise<ProjectEntry[]> {
  const rows = rowsOf<{ project_id: string; name: string; role: string }>(await database().rpc("plot_my_projects"));
  return rows.map(({ project_id, name, role }) => ({ id: project_id, name, role }));
}

/** What other apps sent to Walkthru in these projects. A list works without it. */
async function sentHere(projects: readonly { id: string }[], from: string): Promise<Transfer[]> {
  if (!projects.length) return [];
  try {
    const rows = rowsOf<Transfer>(await database().rpc("suite_list_transfers", { p_project_ids: projects.map(({ id }) => id) }));
    return rows.filter(({ source_app, target_app }) => source_app === from && target_app === "walkthru");
  } catch {
    return [];
  }
}

async function plotJobs(project?: ProjectEntry | null): Promise<Job[]> {
  const jobs: Job[] = [];
  for (let from = 0; ; from += PAGE) {
    const all = database().rpc("plot_list_jobs");
    const page = rowsOf<Job>(await (project ? all.eq("project_id", project.id) : all).order("id").range(from, from + PAGE - 1));
    jobs.push(...page);
    if (page.length < PAGE) return jobs;
  }
}

async function surveyFiles(userId: string, project?: ProjectEntry | null): Promise<OtherAppFile[]> {
  const query = database().from("documents").select("id,name,file_path,project_id")
    .is("user_archived_at", null).is("superseded_by", null).eq("archived", false);
  const [documents, projects, transfers] = await Promise.all([
    (project ? query.eq("project_id", project.id) : query.eq("user_id", userId)).order("name"),
    // The names are extra: a list without them still works.
    project ? [] : myProjects().catch(() => []),
    project ? sentHere([project], "survey") : [],
  ]);
  const names = new Map(projects.map(({ id, name }) => [id, name]));
  return rowsOf<{ id: string; name: string; file_path: string | null; project_id: string | null }>(documents).map((row) => ({
    id: row.id, name: row.name, path: row.file_path ?? undefined, projectId: row.project_id ?? undefined,
    projectName: names.get(row.project_id ?? ""),
    transferId: transfers.find((item) => item.metadata?.sourceId === row.id)?.id,
  }));
}

async function plotFiles(project?: ProjectEntry | null): Promise<OtherAppFile[]> {
  const asked = project ? Promise.resolve([project]) : myProjects();
  const [projects, jobs, transfers] = await Promise.all([
    asked, plotJobs(project), asked.then((all) => sentHere(all.filter(({ role }) => role !== "viewer"), "plot")),
  ]);
  const byId = new Map(projects.map((entry) => [entry.id, entry]));
  const channel = webReleaseChannel();
  const linked = new Set<string>();
  const files: OtherAppFile[] = [];
  for (const job of jobs) {
    const entry = byId.get(job.project_id ?? "");
    if (!entry) continue;
    const transferId = transfers.find((item) => item.project_id === entry.id && item.metadata?.sourceId === job.id)?.id;
    if (transferId) linked.add(transferId);
    files.push({
      id: job.id, name: job.name?.trim() || "Untitled", projectId: entry.id, projectName: project ? undefined : entry.name, transferId,
      hasCloudFile: Boolean(job.file_key), canImport: entry.role !== "viewer",
      openUrl: plotAppUrl(channel, { project: entry.id, job: job.id }),
    });
  }
  for (const item of transfers) {
    if (!linked.has(item.id)) files.push({ id: item.id, name: item.title || "Job file", projectId: item.project_id, projectName: project ? undefined : byId.get(item.project_id)?.name, transferId: item.id });
  }
  return files.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
}

export const otherAppFiles = (app: OtherApp, userId: string, project?: ProjectEntry | null) =>
  app === "Survey" ? surveyFiles(userId, project) : plotFiles(project);

export const fileKey = (file: OtherAppFile) => `${file.projectId ?? ""}:${file.id}`;

/** A list read again keeps every row where it stood; new ones come under them. */
export function inPlace(shown: readonly OtherAppFile[], next: readonly OtherAppFile[]): OtherAppFile[] {
  const byKey = new Map(next.map((file) => [fileKey(file), file]));
  const stay = shown.flatMap((file) => byKey.get(fileKey(file)) ?? []);
  const had = new Set(stay.map(fileKey));
  return [...stay, ...next.filter((file) => !had.has(fileKey(file)))];
}
