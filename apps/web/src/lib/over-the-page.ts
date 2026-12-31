/**
 * Where a bar that floats over the page is drawn: in the app's own frame, not
 * at the end of the body. The frame is one layer to the browser, so at the end
 * of the body such a bar lay over every menu that hangs in a bar of the app
 * (the bar over a picked mark lay across Share's rows).
 */
export function overThePage(): Element {
  return document.querySelector(".app-viewport") ?? document.body;
}
