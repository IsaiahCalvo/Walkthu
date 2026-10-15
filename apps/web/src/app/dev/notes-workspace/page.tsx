import { notFound } from "next/navigation";
import { NotesWorkspaceHarness } from "@/components/dev/notes-workspace-harness";

export default function NotesWorkspaceDevPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <NotesWorkspaceHarness />;
}
