import { notFound } from "next/navigation";
import { NotesEditorHarness } from "@/components/dev/notes-editor-harness";

export default function NotesDevPage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <NotesEditorHarness />;
}
