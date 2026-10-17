declare module "crypto-js/core" {
 export interface NativeWordArray {readonly words:number[];readonly sigBytes:number;toString():string}
 const core:{lib:{WordArray:{create(words:number[],sigBytes:number):NativeWordArray}};algo:{SHA256:{create():{finalize(bytes:NativeWordArray):NativeWordArray}}}};
 export default core;
}
