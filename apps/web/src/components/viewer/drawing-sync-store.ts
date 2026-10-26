export type DrawingWriter = 'native' | 'imported' | 'selected' | 'page';
export type DrawingSyncSnapshot = Readonly<{
  state: 'unverified' | 'pending' | 'synced' | 'error' | 'offline';
  pending: number;
  failed: number;
  errors: readonly string[];
  acknowledgedAt: number | null;
}>;
export const EMPTY_DRAWING_SYNC: DrawingSyncSnapshot = Object.freeze({state:'unverified',pending:0,failed:0,errors:[],acknowledgedAt:null});
export function createDrawingSyncStore() {
  let online = true;
  const scopes = new Map<string, ReturnType<typeof makeScope>>();
  function makeScope() {
    let current = true, verified = false, acknowledgedAt: number | null = null;
    let snapshot: DrawingSyncSnapshot = online ? EMPTY_DRAWING_SYNC : {...EMPTY_DRAWING_SYNC,state:'offline'};
    const writes = new Map<string, {token: object; error: string | null}>();
    const listeners = new Set<()=>void>();
    function update() {
      const errors = [...writes.values()].flatMap(write=>write.error===null?[]:[write.error]);
      const pending = writes.size-errors.length;
      snapshot = {state:!online?'offline':pending?'pending':errors.length?'error':verified?'synced':'unverified',pending,failed:errors.length,errors,acknowledgedAt};
      listeners.forEach(listener=>listener());
    }
    return {
      snapshot:()=>snapshot,
      subscribe(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};},
      begin(writer:DrawingWriter,id:string){
        const key=`${writer}:${id}`,token={};writes.set(key,{token,error:null});update();
        return {
          ack(){if(!current||writes.get(key)?.token!==token)return;writes.delete(key);verified=true;acknowledgedAt=Date.now();update();},
          fail(reason:string){if(!current||writes.get(key)?.token!==token)return;writes.set(key,{token,error:reason});update();},
        };
      },
      invalidate(){current=false;writes.clear();verified=false;acknowledgedAt=null;update();},
      update,
    };
  }
  return {
    open(accountId:string,walkthroughId:string){const key=JSON.stringify([accountId,walkthroughId]);let scope=scopes.get(key);if(!scope){scope=makeScope();scopes.set(key,scope);}return scope;},
    online(value:boolean){online=value;scopes.forEach(scope=>scope.update());},
    clear(){scopes.forEach(scope=>scope.invalidate());scopes.clear();},
  };
}
