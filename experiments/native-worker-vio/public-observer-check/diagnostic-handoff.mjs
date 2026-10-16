// MIT. One research row, never a completion/consumption ACK. No automatic queue or discard.
export function createDiagnosticHandoff(write,trace=()=>{}){
 if(typeof write!=='function'||typeof trace!=='function')throw Error('diagnostic-owner-functions');
 let row=null,active=null,retired=false,failure=null,staged=0,drained=0;
 const snapshot=()=>({pendingOrdinal:row?.ordinal??null,completionPosted:row?.posted??null,active:active!==null,retired,failure,staged,drained});
 return Object.freeze({stage(value,ordinal){
  if(retired||failure||row||active||!Number.isSafeInteger(ordinal)||ordinal<0||ordinal!==staged)throw Error('diagnostic-one-row-or-order');
  trace('diagnostic-stage-begin',{transaction:ordinal});const text=JSON.stringify(value);
  if(typeof text!=='string'||text.length>1048576||new TextEncoder().encode(text).byteLength>1048576)throw Error('diagnostic-row-byte-cap');
  row={text,ordinal,posted:false};staged++;trace('diagnostic-stage-end',{transaction:ordinal});
 },completionPosted(ordinal){if(!row||row.ordinal!==ordinal||row.posted||retired)throw Error('diagnostic-completion-order');row.posted=true;},
 drain(ordinal=null){
  if(active)return active;
  if(failure)return Promise.reject(Error(failure));
  if(!row)return Promise.resolve(snapshot());
  if(ordinal!==null&&ordinal!==row.ordinal||!row.posted&&!retired)return Promise.reject(Error('diagnostic-drain-before-completion'));
  const owned=row;trace('diagnostic-drain-begin',{transaction:owned.ordinal});
  active=Promise.resolve().then(()=>write(owned.text)).then(()=>{row=null;drained++;trace('diagnostic-drain-end',{transaction:owned.ordinal});return snapshot();},error=>{failure=String(error.message||error).slice(0,256);trace('diagnostic-drain-error',{transaction:owned.ordinal,status:'error'});throw error;}).finally(()=>{active=null;});
  return active;
 },retire(){retired=true;},snapshot});
}
