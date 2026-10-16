// SPDX-License-Identifier: MIT
// Same authored raster equation; explicit encoding avoids a browser-only btoa dependency.
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function authoredPixels(width,height,ordinal){
 const pixels=new Uint8Array(width*height);for(let y=0;y<height;y++)for(let x=0;x<width;x++)pixels[y*width+x]=((Math.floor((x+ordinal)/5)^Math.floor(y/5))*71+x*13+y*23)&255;
 let encoded='';for(let i=0;i<pixels.length;i+=3){const a=pixels[i],b=pixels[i+1],c=pixels[i+2];encoded+=alphabet[a>>2]+alphabet[((a&3)<<4)|((b??0)>>4)]+(i+1<pixels.length?alphabet[((b&15)<<2)|((c??0)>>6)]:'=')+(i+2<pixels.length?alphabet[c&63]:'=');}return encoded;
}
