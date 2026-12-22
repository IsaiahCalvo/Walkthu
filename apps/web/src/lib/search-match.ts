const fold = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Home's searches: any case, and "cafe" finds "Café" (#1057). */
export function matchesSearch(text: string, query: string): boolean {
  return fold(text).includes(fold(query));
}
