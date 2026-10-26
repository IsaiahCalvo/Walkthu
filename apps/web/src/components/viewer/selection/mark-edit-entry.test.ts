import {afterEach,expect,it,vi} from 'vitest';
import {createMarkEditEntry} from './mark-edit-entry';
afterEach(()=>vi.restoreAllMocks());
it('picks on the first mouse double-click and edits already selected text',()=>{
 let now=1000;vi.spyOn(Date,'now').mockImplementation(()=>now);
 const entry=createMarkEditEntry();entry.pick('a',false);
 expect(entry.canEditText('a',true,'select')).toBe(false);
 now=1700;expect(entry.canEditText('a',true,'select')).toBe(true);
 entry.pick('b',false);expect(entry.canEditText('b',true,'select')).toBe(false);
});
it('keeps Survey touch and Text Select entry, while rejecting a drag double-click',()=>{
 let now=1000;vi.spyOn(Date,'now').mockImplementation(()=>now);
 const entry=createMarkEditEntry();entry.pointer('touch');entry.pick('a',false);
 expect(entry.canEditText('a',true,'pan')).toBe(true);
 entry.pointer('mouse');expect(entry.canEditText('a',true,'text-select')).toBe(true);
 entry.dragged();expect(entry.canEditText('a',true,'text-select')).toBe(false);
 now+=401;expect(entry.canEditText('a',true,'text-select')).toBe(true);
});
