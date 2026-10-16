// MIT bounded process adapter; numerical frontend state stays inside original Flow.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { Reader } from '../jsfeat-device-profiles/frontend.mjs';

const text = value => typeof value === 'string' && value.length > 0 && value.length <= 128;
export function decodeAffines(reply, expected) {
  if(!['320x240','240x240','480x480'].includes([expected.width,expected.height].join('x')))throw Error('expected-resolution-required');
  if (reply?.status !== 'processed' || reply.source_ns !== expected.source_ns || reply.ordinal !== expected.ordinal || reply.capture_id !== expected.capture_id ||
      reply.full_affine_state_retained !== true || reply.native_acquisition_qualified !== false ||
      !reply.scope || Object.keys(reply.scope).length !== 3 || ['source_clock','clock_epoch','frame_epoch'].some(key => reply.scope[key] !== expected[key]) ||
      !Array.isArray(reply.affines) || reply.affines.length > 512) throw Error('native-frontend-owner-or-cap');
  let previous = -1;
  const features = reply.affines.map(row => {
    if (!Array.isArray(row) || row.length !== 2 || !Number.isSafeInteger(row[0]) || row[0] < 0 || row[0] > 2147483647 || row[0] <= previous ||
        !Array.isArray(row[1]) || row[1].length !== 6 || row[1].some(x => typeof x !== 'number' || !Number.isFinite(x))) throw Error('native-exact-ordered-id-affine');
    previous = row[0];
    const x = row[1][4], y = row[1][5];
    if (x < 0 || x >= expected.width || y < 0 || y >= expected.height) throw Error('native-current-translation-bounds');
    return [row[0], x, y];
  });
  return { features, affines: reply.affines };
}

export function nativeRequest(header, ordinal, scope, resolution = [320,240]) {
  if (typeof header.source_ns !== 'string' || !Number.isSafeInteger(ordinal) || ordinal < 0 || ordinal > 10000 || !/^(0|[1-9][0-9]{0,18})$/.test(header.source_ns) ||
      BigInt(header.source_ns) > 9223372036854775807n || !Number.isSafeInteger(header.source_camera_index) || header.source_camera_index < 0 ||
      ['source_clock','clock_epoch','frame_epoch'].some(key => !text(scope[key]))) throw Error('native-request-clock-owner');
  if (!['320x240','240x240','480x480'].includes(resolution.join('x'))) throw Error('declared-resolution');
  return { action: 'frame', source_ns: header.source_ns, ordinal, width: resolution[0], height: resolution[1], bytes: resolution[0]*resolution[1],
    capture_id: 'room1-cam0-'+header.source_camera_index, source_clock: scope.source_clock, clock_epoch: scope.clock_epoch, frame_epoch: scope.frame_epoch };
}

export async function openNativePeer(binary, calibration, config, logFile, resolution = [320,240]) {
  if(!Array.isArray(resolution)||!['320x240','240x240','480x480'].includes(resolution.join('x')))throw Error('declared-resolution');
  resolution=Object.freeze([...resolution]);
  const log = fs.openSync(logFile, 'wx');
  const child = spawn(binary, [calibration, config], { stdio: ['pipe','pipe',log] });fs.closeSync(log);
  let retired = false, pending = false, frames = 0, failure = null;
  const closed = new Promise(resolve => {child.once('error',error=>resolve({error}));child.once('close',(code,signal)=>resolve({code,signal}));});
  child.stdin.on('error',error=>{ failure = error.name;child.kill('SIGTERM'); });
  const reader = new Reader(child.stdout);
  const receive = async () => {
    const count = (await reader.exact(4)).readUInt32LE();
    if (count < 1 || count > 262144) throw Error('native-response-cap');
    return JSON.parse((await reader.exact(count)).toString('utf8'));
  };
  const deadline = async (operation, ms) => {
    let timer;const sent=performance.now();
    try { const value=await Promise.race([operation(), new Promise((_,reject)=>{timer=setTimeout(()=>{failure='native-process-deadline';child.kill('SIGTERM');reject(Error(failure));},ms);})]);
      const now=performance.now();if(now<sent||now-sent>=ms){failure='native-process-deadline';child.kill('SIGTERM');throw Error(failure);}return value; }
    finally { clearTimeout(timer); }
  };
  const send = async (header, pixels = null) => {
    if (retired || pending || failure) throw Error('native-one-flight-or-retired');
    pending = true;
    try {
      const data = Buffer.from(JSON.stringify(header));if(data.length<1||data.length>16384)throw Error('native-header-cap');
      const prefix=Buffer.alloc(4);prefix.writeUInt32LE(data.length);
      for(const chunk of pixels===null?[prefix,data]:[prefix,data,pixels]){
        if(!child.stdin.write(chunk))await new Promise((resolve,reject)=>{child.stdin.once('drain',resolve);child.stdin.once('error',reject);});
      }
      return await receive();
    } finally { pending=false; }
  };
  const close = async () => {
    retired=true;child.stdin.destroy();
    if(child.exitCode===null&&child.signalCode===null)child.kill('SIGTERM');
    const timer=setTimeout(()=>child.kill('SIGKILL'),1000);
    try { return await closed; } finally {clearTimeout(timer);}
  };
  try {
    const ready=await deadline(receive,20000);
    if(ready.status!=='ready'||ready.protocol!=='walkthu-basalt-frontend-stream-v1'||ready.id_zero_preserved!==true||ready.native_acquisition_qualified!==false||JSON.stringify(ready.resolution)!==JSON.stringify(resolution))throw Error('native-ready-contract');
  } catch(error) {await close();throw error;}
  return {
    async accept(pixels, header, scope) {
      if(!Buffer.isBuffer(pixels)||pixels.length!==resolution[0]*resolution[1])throw Error('native-gray8-cap');
      const request=nativeRequest(header,frames,scope,resolution);
      try {const reply=await deadline(()=>send(request,pixels),10000);const result=decodeAffines(reply,request);frames++;return result;}
      catch(error){failure??=error.name;throw error;}
    },
    async finish() {
      if(retired)throw Error('native-already-retired');
      if(failure)return {status:'failed-retired',failure,...await close()};
      try {
        return await deadline(async()=>{
          const reply=await send({action:'finish'});
          if(reply.status!=='finished'||reply.frames!==frames)throw Error('native-finish-denominator');
          retired=true;child.stdin.end();const trailing=await reader.iterator.next(),exit=await closed;
          if(reader.buffer.length||!trailing.done||exit.code!==0||exit.error)throw Error('native-finish-or-trailing-output');
          return {status:'finished',frames,zeroIdSeen:reply.zero_id_seen,exitCode:exit.code};
        },5000);
      } catch(error) {await close();throw error;}
    },
    async retire() {return {status:'retired',frames,failure,...await close()};}
  };
}
