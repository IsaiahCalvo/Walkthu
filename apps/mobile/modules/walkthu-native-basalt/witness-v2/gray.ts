// SPDX-License-Identifier: MIT
/// <reference path="./crypto-js-core.d.ts" />
import "crypto-js/sha256";
import CryptoJS from "crypto-js/core";
import {hash} from "../native-context";
/** CryptoJS4.2 accepts WordArray binary input. This never UTF8-encodes pixel bytes. */
export function sha256GrayBytes(bytes:Uint8Array):string{
 if(!(bytes instanceof Uint8Array)||bytes.length>307200)throw Error("native-v2-gray-byte-cap");
 const words:number[]=[];
 for(let i=0;i<bytes.length;i++)words[i>>>2]=(words[i>>>2]??0)|(bytes[i]<<((3-(i&3))*8));
 const owned=CryptoJS.lib.WordArray.create(words,bytes.length);
 return hash(CryptoJS.algo.SHA256.create().finalize(owned).toString());
}
/** Match native's pre-frontend packed row copy, preserving original row order. */
export function ownPackedGray(bytes:Uint8Array,width:number,height:number,stride:number):Readonly<{bytes:Uint8Array;sha256:string}>{
 if(!Number.isSafeInteger(width)||width<64||width>320||!Number.isSafeInteger(height)||height<64||height>240||!Number.isSafeInteger(stride)||stride<width||stride>16384||!(bytes instanceof Uint8Array)||bytes.length>307200||(height-1)*stride+width>bytes.length)throw Error("native-v2-gray-layout");
 const packed=new Uint8Array(width*height);
 for(let y=0;y<height;y++)packed.set(bytes.subarray(y*stride,y*stride+width),y*width);
 return Object.freeze({bytes:packed,sha256:sha256GrayBytes(packed)});
}
