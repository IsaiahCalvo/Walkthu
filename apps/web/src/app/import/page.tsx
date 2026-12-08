import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { importSignInHref } from "@/lib/suite/import-link";
import { ImportTransfer } from "./import-transfer";

export default async function ImportPage({ searchParams }: {
  searchParams: Promise<{ project?: string | string[]; transfer?: string | string[]; plotJob?: string | string[] }>;
}) {
  const params = await searchParams;
  const project = typeof params.project === "string" ? params.project : "";
  const transfer = typeof params.transfer === "string" ? params.transfer : "";
  const plotJob = typeof params.plotJob === "string" ? params.plotJob : "";
  const user = await getCurrentUser();
  if (!user || user.isGuest) redirect(importSignInHref(project, transfer, plotJob));
  return <ImportTransfer projectId={project} transferId={transfer} plotJobId={plotJob} userId={user.id} />;
}
