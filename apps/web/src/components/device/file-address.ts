// `?file=<id>` names the file open on the no-account pages (/ and /try).

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function fileIdFromLocation(search: string = window.location.search): string | null {
  const id = new URLSearchParams(search).get("file");
  return id && UUID.test(id) ? id.toLowerCase() : null;
}

/** This address with that file open, or with none. */
export function fileAddress(href: string, id: string | null): string {
  const url = new URL(href);
  if (id) url.searchParams.set("file", id);
  else url.searchParams.delete("file");
  return `${url.pathname}${url.search}${url.hash}`;
}
