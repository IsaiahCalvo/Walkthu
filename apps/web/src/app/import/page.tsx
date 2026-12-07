import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { importSignInHref } from "@/lib/suite/import-link";
import { ImportTransfer } from "./import-transfer";

export default async function ImportPage({ searchParams }: {
  searchParams: Promise<{ project?: string | string[]; transfer?: string | string[] }>;
}) {
  const params = await searchParams;
  const project = typeof params.project === "string" ? params.project : "";
  const transfer = typeof params.transfer === "string" ? params.transfer : "";
  const user = await getCurrentUser();
  if (!user || user.isGuest) redirect(importSignInHref(project, transfer));
  return <ImportTransfer projectId={project} transferId={transfer} userId={user.id} />;
}
