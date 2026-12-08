import { redirect } from "next/navigation";

export default async function ProjectPage({ params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  redirect(`/?${new URLSearchParams({ section: "projects", project: projectId })}`);
}
