// MIT. Browser-compatible bounded client for the separate original-Flow module.
// No source→host clock mapping or acquisition/calibration authority is inferred.
const CAP=16384,RESPONSE=262144,PIXELS=230400;
const exactNs=value=>{if(typeof value!=='string'||!/^(0|[1-9][0-9]{0,18})$/.test(value)||BigInt(value)>9223372036854775807n)throw Error('exact-source-ns');return BigInt(value);};
export class BasaltFrontendClient {
  #exports;#memory;#failure=null;#created=false;#closed=false;#busy=false;#frames=0;#last=-1n;#scope=null;#end=null;#width=0;#height=0;#pixelCount=0;
  constructor(exports){for(const key of ['walkthu_front_gray_ptr','walkthu_front_gray_len','walkthu_front_alloc','walkthu_front_free','walkthu_front_result_ptr','walkthu_front_result_len','walkthu_front_call'])if(typeof exports[key]!=='function')throw Error('missing-real-frontend-ABI:'+key);if(!(exports.memory instanceof WebAssembly.Memory))throw Error('missing-frontend-memory');this.#exports=exports;this.#memory=exports.memory;}
  get failed(){return this.#failure;}
  // Local frontend existence witness only; never a backend reactor identity.
  get handle(){return this.#created&&!this.#closed?1:null;}
  #text(value){if(typeof value!=='string'||!value.length||new TextEncoder().encode(value).length>128)throw Error('bounded-source-text');return value;}
  #range(pointer,length,cap){if(!Number.isSafeInteger(pointer)||pointer<=0||!Number.isSafeInteger(length)||length<=0||length>cap||pointer+length>this.#memory.buffer.byteLength)throw Error('owned-frontend-memory-range');}
  #invoke(packet){let pointer=null,returned=false;try{const bytes=new TextEncoder().encode(JSON.stringify(packet));if(!bytes.length||bytes.length>CAP)throw Error('frontend-command-cap');pointer=this.#exports.walkthu_front_alloc(bytes.length);this.#range(pointer,bytes.length,CAP);new Uint8Array(this.#memory.buffer,pointer,bytes.length).set(bytes);if(this.#exports.walkthu_front_call(pointer,bytes.length)!==0)throw Error('frontend-ABI-status');returned=true;const start=this.#exports.walkthu_front_result_ptr(),length=this.#exports.walkthu_front_result_len();this.#range(start,length,RESPONSE);const owned=new Uint8Array(this.#memory.buffer,start,length).slice();return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(owned));}finally{if(returned&&pointer!==null)this.#exports.walkthu_front_free(pointer);}}
  call(input,pixels=null){if(this.#failure)throw Error('fresh-frontend-module-required:'+this.#failure);if(this.#busy){this.#failure='frontend-reentrant-call';throw Error(this.#failure);}this.#busy=true;
    try{
      if(!input||typeof input!=='object'||Array.isArray(input))throw Error('frontend-command-object');
      let out;
      if(input.action==='create'){
        if(this.#created||Object.keys(input).length!==1||pixels!==null)throw Error('fresh-frontend-world-required');out=this.#invoke(input);
        if(out.status!=='ready'||out.protocol!=='walkthu-basalt-wasi-high-detail-frontend-v1'||out.capacity_profile!=='experimental-isotropic-cap480-square/v1'||out.maximum_pixels!==230400||out.detection_grid_size!==40||JSON.stringify(out.maximum_resolution)!=='[480,480]'||out.id_zero_preserved!==true||out.native_acquisition_qualified!==false||!Array.isArray(out.resolution)||out.resolution.length!==2||!Number.isSafeInteger(out.resolution[0])||out.resolution[0]<64||out.resolution[0]>480||!Number.isSafeInteger(out.resolution[1])||out.resolution[1]<64||out.resolution[1]>480)throw Error('frontend-created-contract');this.#width=out.resolution[0];this.#height=out.resolution[1];this.#pixelCount=this.#width*this.#height;this.#created=true;
      }else{
        if(!this.#created||this.#closed)throw Error('fresh-frontend-world-required');
        if(input.action==='finish'){
          if(Object.keys(input).length!==1||pixels!==null)throw Error('frontend-finish-fields');out=this.#invoke(input);if(out.status!=='finished'||out.frames!==this.#frames)throw Error('frontend-finish-count');this.#closed=true;this.#end=Object.freeze(out);
        }else{
          const keys=['action','source_ns','ordinal','width','height','bytes','capture_id','source_clock','clock_epoch','frame_epoch'];if(input.action!=='frame'||Object.keys(input).sort().join()!==keys.sort().join()||!Number.isSafeInteger(input.ordinal)||input.ordinal!==this.#frames||input.ordinal>10000||input.width!==this.#width||input.height!==this.#height||input.bytes!==this.#pixelCount||!(pixels instanceof Uint8Array)||pixels.byteLength!==this.#pixelCount)throw Error('bounded-frontend-frame');
          const stamp=exactNs(input.source_ns);if(stamp<=this.#last)throw Error('frontend-source-clock-order');this.#text(input.capture_id);
          const scope=Object.fromEntries(['source_clock','clock_epoch','frame_epoch'].map(k=>[k,this.#text(input[k])]));if(this.#scope!==null&&Object.keys(scope).some(k=>scope[k]!==this.#scope[k]))throw Error('frontend-scope-reset-required');
          const pointer=this.#exports.walkthu_front_gray_ptr(),length=this.#exports.walkthu_front_gray_len();if(length!==this.#pixelCount)throw Error('frontend-pixel-buffer-contract');this.#range(pointer,length,PIXELS);new Uint8Array(this.#memory.buffer,pointer,length).set(pixels);
          out=this.#invoke(input);if(out.status!=='processed'||out.source_ns!==input.source_ns||out.ordinal!==input.ordinal||out.capture_id!==input.capture_id||out.full_affine_state_retained!==true||out.native_acquisition_qualified!==false||!out.scope||Object.keys(scope).some(k=>out.scope[k]!==scope[k])||!Array.isArray(out.affines)||out.affines.length>512)throw Error('frontend-response-owner-or-cap');
          let previous=-1;const features=[];
          for(const row of out.affines){if(!Array.isArray(row)||row.length!==2||!Number.isSafeInteger(row[0])||row[0]<0||row[0]>2147483647||row[0]<=previous||!Array.isArray(row[1])||row[1].length!==6||row[1].some(v=>typeof v!=='number'||!Number.isFinite(v)))throw Error('frontend-full-affine-ID-contract');const x=row[1][4],y=row[1][5];if(x<0||x>=this.#width||y<0||y>=this.#height)throw Error('frontend-coordinate-bounds');previous=row[0];features.push(Object.freeze([row[0],x,y]));Object.freeze(row[1]);Object.freeze(row);}
          this.#last=stamp;this.#frames++;this.#scope=Object.freeze(scope);out={...out,features:Object.freeze(features),affines:Object.freeze(out.affines)};
        }
      }
      return Object.freeze(out);
    }catch(error){this.#failure=error instanceof Error?error.message:'frontend-call-failed';throw error;}finally{this.#busy=false;}
  }
  command(action){if(action!=='destroy')throw Error('frontend-lifecycle-command');if(this.#closed)return this.#end;if(this.#failure)throw Error('poisoned-frontend-no-ABI-reentry');return this.call({action:'finish'});}
}
