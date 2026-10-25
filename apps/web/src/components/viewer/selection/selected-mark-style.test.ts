import {it,expect} from 'vitest';
import {selectedMarkStyle,selectedMarksUsePaintSwatch} from './selected-mark-style';
import type {SelectedMarkHost} from './selected-mark-host';
export const mixedHosts=[{data:{native:[{kind:'pen',stroke:{color:'#ff0000',widthPx:2,opacity:1}}]}},{data:{imported:{annotations:[{subtype:'Square',metadata:{color:'#0000ff',borderWidth:3},style:{fillColor:'#00ff00'}}]}}}] as unknown as SelectedMarkHost[];
it('reports mixed native/imported color and width with the source border/fill capability',()=>{expect(selectedMarksUsePaintSwatch(mixedHosts)).toBe(true);expect(selectedMarkStyle(mixedHosts)).toMatchObject({mixed:{color:true,width:true,fillColor:true},paintSwatch:true,toolbarGroup:"selection"});});
it('keeps selected native text markup in Select rather than Draw',()=>{
 const hosts=[{data:{native:[{kind:'pen',stroke:{color:'#ffff00',widthPx:1.2,opacity:.4,textMarkup:{kind:'highlight'}}}]}}] as unknown as SelectedMarkHost[];
 expect(selectedMarkStyle(hosts)).toMatchObject({tool:'text-markup',toolbarGroup:'selection'});expect(selectedMarksUsePaintSwatch(hosts)).toBe(false);
});
