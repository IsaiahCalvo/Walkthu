// SPDX-License-Identifier: MIT
import {describe,it,expect,vi} from 'vitest';
import {auxiliaryEncoded,auxiliaryJson,auxiliaryUtf8Bytes} from './transport';
describe('portable bounded native auxiliary codec',()=>{
 it('works without a browser TextEncoder global',()=>{vi.stubGlobal('TextEncoder',undefined);try{const data=auxiliaryEncoded({source:'authored',value:'µT'});expect(data).not.toBeNull();expect(auxiliaryJson(data)).toEqual({source:'authored',value:'µT'});}finally{vi.unstubAllGlobals();}});
 it('counts astral UTF8 bytes rather than UTF16 code units',()=>{expect(auxiliaryUtf8Bytes('Aµ中💠')).toBe(1+2+3+4);expect(auxiliaryEncoded({value:'💠'.repeat(40000)})).toBeNull();expect(auxiliaryJson('{"value":"'+'💠'.repeat(40000)+'"}')).toBeNull();});
 it('rejects getter payloads without executing them',()=>{let reads=0;const raw={};Object.defineProperty(raw,'private',{enumerable:true,get(){reads++;return 'never-read';}});expect(auxiliaryEncoded(raw)).toBeNull();expect(reads).toBe(0);});
});
