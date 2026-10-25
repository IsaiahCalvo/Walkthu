// Follow only revision transitions confirmed by this mounted app, so another
// writer's revision still conflicts with an older Undo command.
const chains=new Map<string,Map<number,number>>();
export function recordNativeMarkRevision(walkthroughId:string,id:string,expected:number,revision:number){if(revision!==expected+1)return;const key=`${walkthroughId}:${id}`,chain=chains.get(key)??new Map();chain.set(expected,revision);chains.set(key,chain);}
export function nativeMarkReplayRevision(walkthroughId:string,id:string,expected:number){const chain=chains.get(`${walkthroughId}:${id}`);let revision=expected;while(chain?.has(revision))revision=chain.get(revision)!;return revision;}
