import { buildPageTextData, type PageTextData } from "../floor-rail-pdf";

/**
 * The sheet's loaded pdf.js pages, by page key, so the text highlight tool
 * can read a sheet's own text without opening the PDF a second time.
 */
export type TextPage = Parameters<typeof buildPageTextData>[0];

const pages = new Map<string, TextPage>();
const texts = new WeakMap<TextPage, Promise<PageTextData | null>>();

export function registerTextPage(pageKey: string, page: TextPage | null) {
  if (page) pages.set(pageKey, page);
  else pages.delete(pageKey);
}

export function hasTextPage(pageKey: string) {
  return pages.has(pageKey);
}

/** The page's text, read once per loaded page; null when it has none. */
export function loadTextForPage(pageKey: string): Promise<PageTextData | null> {
  const page = pages.get(pageKey);
  if (!page) return Promise.resolve(null);
  let promise = texts.get(page);
  if (!promise) {
    promise = buildPageTextData(page).then(
      (data) => (data.text.trim() ? data : null),
      () => null,
    );
    texts.set(page, promise);
  }
  return promise;
}

/** Tests only. */
export function resetTextPages() {
  pages.clear();
}
