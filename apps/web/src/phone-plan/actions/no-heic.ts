// The phone plan page's stand-in for heic-decode (KAL-953 step 2): native
// turns phone photos into JPEGs before they reach a plan, and photo floors
// open as a picture the WebView decodes itself.
export default async function decode(): Promise<never> {
  throw new Error("HEIC pictures are not read on the phone plan page.");
}
