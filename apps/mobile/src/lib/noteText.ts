// Use the same limit on insert and edit so local notes stay editable.
export const MAX_NOTE_LENGTH = 1_000_000;

export function notePreview(text: string) {
  if (text.length <= 300) return text;
  return text.slice(0, 300).replace(/[\uD800-\uDBFF]$/, "") + "…";
}
