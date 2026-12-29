// The phone plan page's stand-in for Survey's HEIC reader (KAL-953 step 2):
// native turns phone photos into JPEGs before they reach a plan, and photo
// floors open as a picture the WebView decodes itself.
/** Native has read the photo already. */
export const isCutOffPicture = () => false;

export const decodePicture = (blob: Blob, options?: ImageBitmapOptions) => createImageBitmap(blob, options);
