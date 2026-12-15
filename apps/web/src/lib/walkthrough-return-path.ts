// The phone passes a stable page identity, never a display ordinal or a
// destination URL. Reject partial, repeated and out-of-range sheet keys.
const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export function mobileSheet(params: URLSearchParams) {
  const values = params.getAll("sheet");
  if (values.length !== 1 || params.get("share") === "1") return null;
  const [floor, page, asset, ...extra] = values[0]!.split(":");
  if (extra.length || !floor || !uuid.test(floor) || !page || !/^(0|[1-9]\d{0,9})$/.test(page) ||
      Number(page) > 2147483647 || (asset !== undefined && !uuid.test(asset))) return null;
  return { floorId: floor.toLowerCase(), pageIndex: Number(page), assetId: asset?.toLowerCase(), value: values[0]! };
}

// Rebuild the destination for sign-in. Share and Open sheet are separate
// requests, and neither can change the document or carry arbitrary options.
export function walkthroughReturnPath(id: string, params: URLSearchParams, pathname?: string) {
  const path = `/walkthroughs/${encodeURIComponent(id)}`;
  if (pathname !== undefined && pathname !== path) return path;
  if (params.get("share") === "1") return path + "?share=1";
  const target = mobileSheet(params);
  return target ? path + "?sheet=" + target.value : path;
}
