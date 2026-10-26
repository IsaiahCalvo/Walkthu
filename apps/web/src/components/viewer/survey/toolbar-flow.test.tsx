// @vitest-environment jsdom
import {cleanup,render,screen} from '@testing-library/react';
import {afterEach,expect,it,vi} from 'vitest';
import {SurveyToolbarChrome} from './toolbar-chrome';

afterEach(()=>{cleanup();vi.restoreAllMocks();vi.unstubAllGlobals();});
it('centres formatting under the group icons instead of the whole scrolling tool row',()=>{
 vi.stubGlobal('matchMedia',()=>({matches:true,addEventListener:()=>{},removeEventListener:()=>{}}));
 vi.spyOn(Element.prototype,'getBoundingClientRect').mockImplementation(function(this:Element){
  let left=0,width=0;
  if(this.classList.contains('survey-toolbar-main'))width=662;
  else if(this.matches('[data-undo-redo-controls]'))width=56;
  else if(this.matches('[data-toolbar-left-block]')){left=70;width=107;}
  else if(this.matches('[data-toolbar-group-icons]')){left=183;width=96;}
  else if(this.matches('[data-tool-toolbar]')){left=70;width=492;}
  else if(this.matches('[data-toolbar-export]')){left=568;width=220;}
  else if(this.matches('[data-chrome-format-row]')){left=48;width=566;}
  else if(this.matches('[data-chrome-settings-holder],button'))width=211;
  return {x:left,y:0,left,top:0,width,height:36,right:left+width,bottom:36,toJSON:()=>({})};
 });
 render(<SurveyToolbarChrome left={<button>Pan</button>} groups={<button>Shapes</button>} loadout={<button>Line</button>} extras={<button>Pin</button>} history={<button>Undo</button>} actions={<button>Start</button>} formatting={<button>Width</button>}/>);
 const holder=screen.getByRole('button',{name:'Width'}).closest<HTMLElement>('[data-chrome-settings-holder]')!;
 expect(holder.style.left).toBe('78px');
});
