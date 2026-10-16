// Original MIT. Real transport control; one source event follows each ACK.
async function freshOwners(metadata, events, send, command) {
  const retained=[];
  for(let index=0;index<2;index++) {
    const scope=Object.fromEntries(['source_clock','clock_epoch','frame_epoch'].map(key=>[key,metadata[key]]));
    scope.frame_epoch+=':observer-owner-control-'+index;
    const created=await send({action:'create',mode:'stereo',qualification:metadata.qualification,...scope});
    if(created.status!=='created')throw Error('control-create');
    const call=detail=>send({...detail,handle:created.handle,...scope});
    let pending=false,row=null;
    for(const event of events) {
      const input=command(event);
      if(input.action==='camera'&&pending)throw Error('control-backpressure');
      const response=await call(input);
      if(response.status!==(input.action==='camera'?'accepted-camera':'accepted-imu'))throw Error('control-ingress');
      if(input.action==='camera')pending=true;
      if(pending) {
        const value=await call({action:'pump'});
        if(value.status==='waiting-imu'&&!value.diagnostic_output)continue;
        if(value.status!=='emitted'||!value.diagnostic_output)throw Error('control-emission');
        row=value.diagnostic_output;break;
      }
    }
    if(!row||row.source_support_observer?.reactor_handle!==created.handle)throw Error('control-owned-output');
    const epoch=row.source_support_observer.local_instance_epoch;
    if(typeof epoch!=='string'||!/^[1-9][0-9]*$/.test(epoch))throw Error('control-epoch');
    if(index&&BigInt(epoch)<=BigInt(retained[0].row.source_support_observer.local_instance_epoch))throw Error('control-stale-owner');
    retained.push({row,bytes:JSON.stringify(row)});
    if((await call({action:'destroy'})).status!=='destroyed')throw Error('control-destroy');
    if(retained.some(value=>JSON.stringify(value.row)!==value.bytes))throw Error('control-snapshot-mutated');
  }
  return {status:'completed',passed:true,actual_emissions:2,fresh_instance_epochs:2,immutable_owned_snapshots:true,native_qualified_positions:0};
}
module.exports={freshOwners};
