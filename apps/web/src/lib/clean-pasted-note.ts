import { cleanPastedText } from "@/vendor/survey-viewer/src/utils/pastedText.js";

const LINE_ENDS = /[\v\u0085\u2028\u2029]/;

/**
 * Notes take a paste themselves, so Survey's cleanEveryPaste never sees it.
 * The same signs nobody sees come out of the words, styled or plain.
 */
export const cleanPastedNote = {
  transformPastedText: (text: string) => cleanPastedText(text),
  transformPastedHTML: (html: string) => {
    const page = new DOMParser().parseFromString(html, "text/html");
    const words = page.createTreeWalker(page.body, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (words.nextNode()) texts.push(words.currentNode as Text);
    let changed = false;
    for (const text of texts) {
      // The page's own line ends are only spacing here; a sign that breaks a line becomes one.
      const parts = text.data.split(LINE_ENDS).map((part) => cleanPastedText(part.replace(/\r\n?/g, "\n")));
      if (parts.length === 1 && parts[0] === text.data.replace(/\r\n?/g, "\n")) continue;
      changed = true;
      text.replaceWith(...parts.flatMap((part, at) => (at ? [page.createElement("br"), part] : [part])));
    }
    return changed ? page.body.innerHTML : html;
  },
};
