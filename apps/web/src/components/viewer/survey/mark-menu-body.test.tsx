// @vitest-environment jsdom
import {act,cleanup,fireEvent,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import MarkMenuBody from './components/MarkMenuBody';
import {TooltipProvider,resetTooltipTiming} from './tabs/Tooltip';

afterEach(()=>{cleanup();resetTooltipTiming();vi.useRealTimers();});
it('uses Survey hints for icon-only menu actions without a second browser tooltip',()=>{
 vi.useFakeTimers();resetTooltipTiming();
 render(<TooltipProvider><MarkMenuBody layout={{quick:[{key:'duplicate',label:'Duplicate',onClick:()=>{}}],rows:[]}} touchRows={false}/></TooltipProvider>);
 const duplicate=screen.getByRole('menuitem',{name:'Duplicate'});
 expect(duplicate.getAttribute('title')).toBeNull();
 fireEvent.mouseEnter(duplicate);
 act(()=>vi.advanceTimersByTime(399));expect(screen.queryByText('Duplicate')).toBeNull();
 act(()=>vi.advanceTimersByTime(1));expect(screen.getByText('Duplicate').style.fontSize).toBe('11.5px');
 fireEvent.pointerDown(duplicate,{pointerType:'mouse'});expect(screen.queryByText('Duplicate')).toBeNull();
});
