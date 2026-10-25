import {it,expect} from 'vitest';
import {selectedMarkStyle,selectedMarksUsePaintSwatch} from './selected-mark-style';
import type {SelectedMarkHost} from './selected-mark-host';
export const mixedHosts=[{data:{native:[{kind:'pen',stroke:{color:'#ff0000',widthPx:2,opacity:1}}]}},{data:{imported:{annotations:[{subtype:'Square',metadata:{color:'#0000ff',borderWidth:3},style:{fillColor:'#00ff00'}}]}}}] as unknown as SelectedMarkHost[];
it('reports mixed native/imported color and width with the source border/fill capability',()=>{expect(selectedMarksUsePaintSwatch(mixedHosts)).toBe(true);expect(selectedMarkStyle(mixedHosts)).toMatchObject({mixed:{color:true,width:true,fillColor:true},paintSwatch:true,toolbarGroup:"selection"});});
it('keeps selected native text markup in Select rather than Draw',()=>{
 const hosts=[{data:{native:[{kind:'pen',stroke:{color:'#ffff00',widthPx:1.2,opacity:.4,textMarkup:{kind:'highlight'}}}]}}] as unknown as SelectedMarkHost[];
 expect(selectedMarkStyle(hosts)).toMatchObject({tool:'text-markup',toolbarGroup:'selection'});expect(selectedMarksUsePaintSwatch(hosts)).toBe(false);
});
it('reads mixed text box paint independently of font ink and size',()=>{
 const base={kind:'native',data:{native:[{kind:'pen',stroke:{color:'#000000',widthPx:2,opacity:1,text:{kind:'text',fontSizePx:24,format:{borderColor:'#ff0000',borderWidth:4,borderOpacity:.3,fillColor:'#00ff00'}}}}]}};
 const other={kind:'imported',data:{imported:{annotations:[{subtype:'FreeText',contents:'Text',metadata:{},style:{color:'#0000ff',widthPx:8,borderOpacity:.6,text:{color:'#000000',fontSizePx:24}}}]}}};
 const style=selectedMarkStyle([base,other] as unknown as SelectedMarkHost[],'box');expect(style).toMatchObject({color:'#ff0000',widthPx:4,opacity:.3,mixed:{color:true,width:true,opacity:true}});
});

it('clears box-role Mixed flags for equal borders and fills despite different text ink and alpha',()=>{
 const native={data:{native:[{kind:'pen',stroke:{color:'#ff0000',widthPx:2,opacity:.2,text:{kind:'text',fontSizePx:16,format:{borderColor:'#00ff00',borderWidth:4,borderOpacity:.3,fillColor:'#ffffff',fillOpacity:.4}}}}]}};
 const imported={data:{imported:{annotations:[{subtype:'FreeText',metadata:{},style:{color:'#00ff00',widthPx:4,borderOpacity:.3,fillColor:'#ffffff',fillOpacity:.4,opacity:.8,text:{color:'#0000ff',fontSizePx:24}}}]}}};
 expect(selectedMarkStyle([native,imported] as unknown as SelectedMarkHost[],'box')).toMatchObject({mixed:{color:false,width:false,opacity:false,fillColor:false,fillOpacity:false}});
});
