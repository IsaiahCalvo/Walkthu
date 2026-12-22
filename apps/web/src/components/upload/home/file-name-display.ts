// Survey's own home/fileNameDisplay.js (KAL-966, mirrored byte for byte in
// vendor/survey-home): a file name split into { head, tail } so a narrow row
// cuts the middle and keeps the distinguishing end (a sheet's suffix) in view.
// head + tail is always the whole name.
import { splitFileNameMiddle } from "@/vendor/survey-home/fileNameDisplay.js";

export { splitFileNameMiddle };

/**
 * The split for a phone row, where a long name's tail takes a second line
 * (Survey's splitFileNameLines): the space before the tail stays with the
 * head, so that line starts flush.
 */
export function splitFileNameLines(name: string, siblings: readonly string[] | null = null): { head: string; tail: string } {
  const { tail } = splitFileNameMiddle(name, siblings);
  const end = tail.trimStart();
  return { head: name.slice(0, name.length - end.length), tail: end };
}
