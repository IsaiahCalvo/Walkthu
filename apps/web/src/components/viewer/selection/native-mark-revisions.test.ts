import {it,expect} from "vitest";
import {recordNativeMarkRevision,nativeMarkReplayRevision} from "./native-mark-revisions";
it("allows chronological own Undo transitions but never skips an outside revision",()=>{recordNativeMarkRevision("test","mark",1,2);recordNativeMarkRevision("test","mark",2,3);recordNativeMarkRevision("test","mark",3,4);expect(nativeMarkReplayRevision("test","mark",2)).toBe(4);recordNativeMarkRevision("test","mark",4,6);expect(nativeMarkReplayRevision("test","mark",2)).toBe(4);expect(nativeMarkReplayRevision("other","mark",2)).toBe(2);});
