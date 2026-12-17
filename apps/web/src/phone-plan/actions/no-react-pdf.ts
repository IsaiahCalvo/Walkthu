// The phone plan page's stand-in for react-pdf (KAL-953 step 2). Nothing on
// the phone page reaches it: the text tools that load it lazily on the web
// are not among the phone's tools. Any use fails at once, and its caller
// already treats a failed load as "no text here".
const missing = (): never => {
  throw new Error("react-pdf is not on the phone plan page.");
};

export const pdfjs = new Proxy({}, { get: missing });
export const Document = missing;
export const Page = missing;
