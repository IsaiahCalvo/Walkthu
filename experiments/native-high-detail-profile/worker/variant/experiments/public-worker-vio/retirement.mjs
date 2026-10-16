// MIT lifecycle adapter only. The actual host snapshot is authoritative; never re-enter poisoned ABI.
export function retireReactor(session, { expectedSourceRejection, finish }) {
  const before=session.snapshot();
  const valid=v=>v&&['active','disposed','poisoned'].includes(v.state)&&v.qualification===false&&v.sourceToHostMapping===null;
  if(!valid(before)||typeof finish!=='function')throw Error('host-retirement-contract');
  if(expectedSourceRejection&&(before.state!=='poisoned'||before.reason!=='source-failure-reset-required'))throw Error('source-rejection-host-poison-witness');
  let activeFinished=false;
  if(before.state==='active'){
    const end=finish();if(end.status!=='finished')throw Error('active-host-finish-not-complete');activeFinished=true;
  }
  // Actual host.dispose is explicitly non-ABI when already poisoned/disposed. No command(destroy) here.
  const disposed=session.dispose(),after=session.snapshot();
  if(!disposed||disposed.disposed!==true||!valid(after)||after.state==='active'||disposed.state!==after.state||
      before.state==='poisoned'&&(disposed.response!==null||after.state!=='poisoned'||after.reason!==before.reason))throw Error('host-retirement-not-attested');
  return Object.freeze({beforeState:before.state,afterState:after.state,reason:after.reason,activeFinished,
    poisonedAbiReentry:false,workerTerminationRequired:true,nativeQualified:false});
}
