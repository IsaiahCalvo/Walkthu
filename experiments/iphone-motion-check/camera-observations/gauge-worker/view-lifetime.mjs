// SPDX-License-Identifier: MIT
/** Callbacks and view ref belong to one exact native effect lease. Retained old
 * native events cannot change a successor's transport or logical authority.
 */
export function createWorkerViewLease(bridge,transport,injection){
 let active=true,view=null;
 const send=message=>{if(!active||!view)throw Error('worker-host-unavailable');view.injectJavaScript(injection(message));};
 transport.current=send;
 return Object.freeze({
  bindView(value){if(active){view=value;if(value)bridge.transportAttached();}},
  onMessage(event){if(active)bridge.receive(event.nativeEvent.data);},
  onFailure(){if(active)bridge.workerFailed();},
  allowNavigation(request){if(!active)return false;if(request.url==='about:blank')return true;bridge.workerFailed();return false;},
  close(){if(!active)return;active=false;view=null;if(transport.current===send)transport.current=null;bridge.workerDetached();},
 });
}
