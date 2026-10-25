import {expect,it} from 'vitest';
import {validImportedCopyOrigin} from './imported-annotation-copy-origin';
export const originFixture={walkthroughId:'11111111-1111-4111-8111-111111111111',floorId:'10000000-0000-4000-8000-000000000001',assetId:'20000000-0000-4000-8000-000000000001',sourceAssetId:'20000000-0000-4000-8000-000000000001',sourcePageIndex:0,annotation:{id:'8R',subtype:'Square',label:'',contents:'',left:10,top:10,width:40,height:40,rotation:0,originalRect:[10,10,50,50],metadata:{modificationDate:null}}};
it('accepts the actual PDF null modification date so a copied mark can undo and hydrate',()=>{expect(validImportedCopyOrigin(originFixture)).toBe(true);});
it('rejects invalid origin geometry and metadata',()=>{expect(validImportedCopyOrigin({...originFixture,annotation:{...originFixture.annotation,width:Infinity}})).toBe(false);expect(validImportedCopyOrigin({...originFixture,annotation:{...originFixture.annotation,metadata:{hasAppearance:'yes'}}})).toBe(false);});
