// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { keepTranslatedPageWhole } from "@/vendor/survey-home/translatedPage.js";

let stop = () => {};
afterEach(() => {
  cleanup();
  stop();
});

/** What Chrome's "Translate this page" leaves: each text inside two <font> tags. */
async function translate(root: Element) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walk.nextNode()) texts.push(walk.currentNode as Text);
  for (const text of texts) {
    if (text.parentElement?.closest("font")) continue;
    const font = document.createElement("font");
    font.append(document.createElement("font"));
    font.firstElementChild!.textContent = text.data.toUpperCase();
    text.replaceWith(font);
  }
  await act(async () => new Promise((done) => setTimeout(done, 0)));
}

function Pages({ saving, page }: { saving: boolean; page: number }) {
  return (
    <p>
      {saving ? "Saving " : null}
      <b>Plan</b>
      Page {page} of 9
    </p>
  );
}

it("goes on working on a page the browser has translated (KAL-1054)", async () => {
  stop = keepTranslatedPageWhole(window);
  const view = render(<Pages saving page={1} />);
  await translate(view.container);
  expect(view.container.textContent).toBe("SAVING PLANPAGE 1 OF 9");
  // Taking a translated text away threw, and the whole app stopped.
  view.rerender(<Pages saving={false} page={2} />);
  await act(async () => new Promise((done) => setTimeout(done, 0)));
  expect(view.container.textContent).toBe("PLANPAGE 2 OF 9");
  view.rerender(<Pages saving page={2} />);
  expect(view.container.textContent).toBe("Saving PLANPAGE 2 OF 9");
});
