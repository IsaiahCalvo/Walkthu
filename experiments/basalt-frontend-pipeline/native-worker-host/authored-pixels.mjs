// SPDX-License-Identifier: MIT
// Storage/encoding adapter only; exact original authored checker equation preserved.
export function authoredPixels(width,height,ordinal){
 const pixels=new Uint8Array(width*height);for(let y=0;y<height;y++)for(let x=0;x<width;x++)pixels[y*width+x]=((Math.floor((x+ordinal)/5)^Math.floor(y/5))*71+x*13+y*23)&255;
 let binary='';for(const value of pixels)binary+=String.fromCharCode(value);return btoa(binary);
}
