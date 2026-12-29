import { plainPicturePlan } from "./plain-picture-plan";
import { UNREADABLE_VISIO } from "./plan-file-words";

/** The file as it is stored: a Visio drawing becomes a PDF, a HEIC photo a JPEG. */
export async function planToStore(file: File): Promise<{ file: File } | { error: string }> {
  if (!/\.vsdx$/i.test(file.name)) return plainPicturePlan(file);
  try {
    const { importVisioFloor } = await import("./visio-import");
    return { file: await importVisioFloor(file) } as const;
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return { error: /^Choose a|has no pages|paper dimensions/.test(message) ? message : UNREADABLE_VISIO } as const;
  }
}
