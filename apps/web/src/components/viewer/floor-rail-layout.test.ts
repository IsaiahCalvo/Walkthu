// @vitest-environment jsdom
import {afterEach,expect,it,vi} from 'vitest';
import {isPhonePageRail,PHONE_PAGE_RAIL_MEDIA,subscribePhonePageRail} from './floor-rail-layout';
afterEach(()=>{vi.unstubAllGlobals();});
it('uses Source screen media rather than a narrow viewport or touch',()=>{
 const matchMedia=vi.fn(()=>({matches:false}));vi.stubGlobal('matchMedia',matchMedia);
 expect(isPhonePageRail()).toBe(false);expect(matchMedia).toHaveBeenCalledWith(PHONE_PAGE_RAIL_MEDIA);
 matchMedia.mockReturnValue({matches:true});expect(isPhonePageRail()).toBe(true);
});
it('keeps Electron on desktop and subscribes to screen changes',()=>{
 const addEventListener=vi.fn(),removeEventListener=vi.fn(),onChange=vi.fn();
 vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener,removeEventListener}));
 const stop=subscribePhonePageRail(onChange);expect(addEventListener).toHaveBeenCalledWith('change',onChange);stop();expect(removeEventListener).toHaveBeenCalledWith('change',onChange);
 vi.stubGlobal('electronAPI',{});expect(isPhonePageRail()).toBe(false);
});
