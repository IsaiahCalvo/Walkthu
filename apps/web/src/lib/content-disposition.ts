/**
 * The Content-Disposition header for a file name a person chose. A header
 * holds plain characters only: a long dash, an accent or an emoji put in raw
 * makes the whole answer fail, so those go in the encoded `filename*`.
 */
export function contentDisposition(
  disposition: "inline" | "attachment",
  filename: string,
): string {
  const sanitized = filename.toWellFormed().replace(/\p{Cc}/gu, "") || "asset";
  const fallback = sanitized
    .replace(/[^\x20-\x7e]/gu, "_")
    .replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(sanitized).replace(
    /['()*]/g,
    (character) =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `${disposition}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}
