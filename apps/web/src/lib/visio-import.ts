// A Visio drawing comes in through Survey's reader, one copy for the apps.
import { MAX_UPLOAD_BYTES } from "@walkthrough/shared";
import { visioPagesPdf } from "@/vendor/survey-viewer/src/utils/visio/visio-page-import.ts";
import { readVisio } from "@/vendor/survey-viewer/src/utils/visio/visio-read.ts";

export async function importVisioFloor(file: File): Promise<File> {
  if (!/\.vsdx$/i.test(file.name) || file.size > MAX_UPLOAD_BYTES) {
    throw new Error("Choose a Visio drawing (.vsdx) up to 50 MB.");
  }
  const { pages, masters } = readVisio(new Uint8Array(await file.arrayBuffer()), file.name);
  if (!pages.length) throw new Error("The Visio drawing has no pages.");
  return new File([new Uint8Array(await visioPagesPdf(pages, masters))], file.name.replace(/\.vsdx$/i, ".pdf"), {
    type: "application/pdf",
  });
}
