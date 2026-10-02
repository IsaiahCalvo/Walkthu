import { FootnoteViewExtension } from '@blocksuite/affine/inlines/footnote/view';
import { LatexViewExtension as InlineLatexViewExtension } from '@blocksuite/affine/inlines/latex/view';
import { LinkViewExtension } from '@blocksuite/affine/inlines/link/view';
import { MentionViewExtension } from '@blocksuite/affine/inlines/mention/view';
import { ReferenceViewExtension } from '@blocksuite/affine/inlines/reference/view';
import { FoundationViewExtension } from '@blocksuite/affine/foundation/view';
import { RootViewExtension } from '@blocksuite/affine/blocks/root/view';
import { SurfaceViewExtension } from '@blocksuite/affine/blocks/surface/view';
import { NoteViewExtension } from '@blocksuite/affine/blocks/note/view';
import { ParagraphViewExtension } from '@blocksuite/affine/blocks/paragraph/view';
import { ListViewExtension } from '@blocksuite/affine/blocks/list/view';
import { TableViewExtension } from '@blocksuite/affine/blocks/table/view';
import { EdgelessTextViewExtension } from '@blocksuite/affine/blocks/edgeless-text/view';
import { ImageViewExtension } from '@blocksuite/affine/blocks/image/view';
import { AttachmentViewExtension } from '@blocksuite/affine/blocks/attachment/view';
import { FrameViewExtension } from '@blocksuite/affine/blocks/frame/view';
import { BrushViewExtension } from '@blocksuite/affine/gfx/brush/view';
import { ShapeViewExtension } from '@blocksuite/affine/gfx/shape/view';
import { PointerViewExtension } from '@blocksuite/affine/gfx/pointer/view';
import { TextViewExtension } from '@blocksuite/affine/gfx/text/view';
import { NoteViewExtension as GfxNoteViewExtension } from '@blocksuite/affine/gfx/note/view';
import { ConnectorViewExtension } from '@blocksuite/affine/gfx/connector/view';
import { InlinePresetViewExtension } from '@blocksuite/affine/inlines/preset/view';
import { DragHandleViewExtension } from '@blocksuite/affine/widgets/drag-handle/view';
import { EdgelessSelectedRectViewExtension } from '@blocksuite/affine-widget-edgeless-selected-rect/view';
import { EdgelessToolbarViewExtension } from '@blocksuite/affine/widgets/edgeless-toolbar/view';
import { EdgelessZoomToolbarViewExtension } from '@blocksuite/affine-widget-edgeless-zoom-toolbar/view';
import { EdgelessDraggingAreaViewExtension } from '@blocksuite/affine/widgets/edgeless-dragging-area/view';
import { ToolbarViewExtension } from '@blocksuite/affine/widgets/toolbar/view';
import { PageDraggingAreaViewExtension } from '@blocksuite/affine/widgets/page-dragging-area/view';
import { ViewportOverlayViewExtension } from '@blocksuite/affine/widgets/viewport-overlay/view';
import '@toeverything/theme/style.css';
import './style.css';
import { baseTheme, darkTheme, themeToVar } from '@toeverything/theme';
import { getInternalStoreExtensions } from '@blocksuite/affine/extensions/store';

import { StoreExtensionManager, ViewExtensionManager } from '@blocksuite/affine/ext-loader';
import { TestWorkspace } from '@blocksuite/store/test';
import { Text } from '@blocksuite/store';
import { BlockStdScope } from '@blocksuite/std';
import { GfxController } from '@blocksuite/std/gfx';
import { Bound } from '@blocksuite/global/gfx';
import { DocModeProvider, DocModeService } from '@blocksuite/affine/shared/services';
import * as Y from 'yjs';

document.documentElement.dataset.theme='dark';
const key='walkthru-blocksuite-lab-v1';
for(const [name,value] of Object.entries({...baseTheme,...darkTheme})) document.documentElement.style.setProperty(themeToVar(name as keyof typeof darkTheme),String(value));
const workspace=new TestWorkspace({id:'walkthru-canvas-lab'});
workspace.storeExtensions=new StoreExtensionManager(getInternalStoreExtensions()).get('store');
workspace.meta.initialize();
const doc=workspace.createDoc('notes');
doc.load();
const store=doc.getStore();
const raw=localStorage.getItem(key);
if(raw){try{Y.applyUpdate(doc.spaceDoc,Uint8Array.from(atob(raw),c=>c.charCodeAt(0)));}catch{localStorage.removeItem(key);}}
if(!store.root){
 const root=store.addBlock('affine:page',{title:new Text('Lobby walk notes')});
 const surfaceId=store.addBlock('affine:surface',{},root);
 const compactSample=innerWidth<=600;
 const note=store.addBlock('affine:note',{xywh:JSON.stringify([-220,-160,compactSample?320:560,540])},root);
 store.addBlock('affine:paragraph',{type:'h1',text:new Text('Lobby walk notes')},note);
 store.addBlock('affine:paragraph',{text:new Text('Check the entry door and record what needs work before the next site visit.')},note);
 store.addBlock('affine:list',{type:'todo',checked:false,text:new Text('Check the door closer')},note);
 store.addBlock('affine:list',{type:'todo',checked:false,text:new Text('Take a photo of the floor edge')},note);
 store.addBlock('affine:table',{
  rows:{r1:{rowId:'r1',order:'a0'},r2:{rowId:'r2',order:'a1'},r3:{rowId:'r3',order:'a2'}},
  columns:{c1:{columnId:'c1',order:'a0',width:compactSample?135:230},c2:{columnId:'c2',order:'a1',width:compactSample?135:230}},
  cells:Object.fromEntries([['r1:c1','Item'],['r1:c2','Status'],['r2:c1','Door closer'],['r2:c2','To check'],['r3:c1','Floor edge'],['r3:c2','Photo needed']].map(([id,text])=>[id,{text:new Text(text)}]))
 },note);
 const spare=store.addBlock('affine:note',{xywh:'[-900,-120,360,200]'},root);
 store.addBlock('affine:paragraph',{type:'h2',text:new Text('Space in every direction')},spare);
 store.addBlock('affine:paragraph',{text:new Text('This note starts at a negative X coordinate. Move it freely, or edit these blocks in Document view.')},spare);
 const surface=store.getBlock(surfaceId)!.model as any;
 surface.addElement({type:'shape',shapeType:'rect',xywh:'[460,-100,280,160]',shapeStyle:'General',filled:true,color:'#e8f5ec',fillColor:'#43544c',strokeColor:'#92b9a1',text:new Y.Text('Canvas shape')});
 store.resetHistory();
}
let saving=false;
doc.spaceDoc.on('update',()=>{if(saving)return;saving=true;queueMicrotask(()=>{saving=false;try{const update=Y.encodeStateAsUpdate(doc.spaceDoc);let s='';for(const byte of update)s+=String.fromCharCode(byte);localStorage.setItem(key,btoa(s));document.querySelector('#status')!.textContent='Saved in this browser';}catch{document.querySelector('#status')!.textContent='Could not save — browser storage is full';}})});
const views=new ViewExtensionManager([FootnoteViewExtension,InlineLatexViewExtension,LinkViewExtension,MentionViewExtension,ReferenceViewExtension,FoundationViewExtension,RootViewExtension,SurfaceViewExtension,NoteViewExtension,ParagraphViewExtension,ListViewExtension,TableViewExtension,EdgelessTextViewExtension,ImageViewExtension,AttachmentViewExtension,FrameViewExtension,BrushViewExtension,ShapeViewExtension,PointerViewExtension,TextViewExtension,GfxNoteViewExtension,ConnectorViewExtension,InlinePresetViewExtension,DragHandleViewExtension,EdgelessSelectedRectViewExtension,EdgelessToolbarViewExtension,EdgelessZoomToolbarViewExtension,EdgelessDraggingAreaViewExtension,ToolbarViewExtension,PageDraggingAreaViewExtension,ViewportOverlayViewExtension]);
let std:BlockStdScope;
let mode:'page'|'edgeless'='edgeless';
class LabDocMode extends DocModeService { override getEditorMode(){return mode;} override setEditorMode(next:typeof mode){void mount(next);} }
const labModeExtension={setup:(di:any)=>di.override(DocModeProvider,LabDocMode)};
async function mount(next:typeof mode){
 mode=next;
 std=new BlockStdScope({store,extensions:[...views.get(next),labModeExtension]});
 const host=std.render();
 document.querySelector('#editor')!.className=next==='edgeless'?'affine-edgeless-viewport':'affine-page-viewport';
 // EditorHost.disconnectedCallback unmounts the previous scope and its services.
 document.querySelector('#editor')!.replaceChildren(host);
 await host.updateComplete;
 if(mode==='edgeless'){
  const gfx=std.get(GfxController);
  requestAnimationFrame(()=>{
   if(innerWidth<=600){const note=store.getModelsByFlavour('affine:note')[0];const bound=Bound.deserialize((note.props as any).xywh);gfx.viewport.setViewport(1,[bound.x-24+innerWidth/2,bound.y-24+document.querySelector('#editor')!.clientHeight/2],false);}
   else gfx.fitToScreen({padding:[80,80,100,80],smooth:false});
  });
 }
 document.querySelectorAll('[data-mode]').forEach(button=>button.setAttribute('aria-pressed',String((button as HTMLElement).dataset.mode===next)));
 document.querySelector('#status')!.textContent=mode==='edgeless'?'Canvas · use the toolbar below to select, pan, draw, or add shapes':'Document · edit text, lists, and tables';
 (window as any).canvasLab={store,workspace,doc,get std(){return std},get mode(){return mode},get gfx(){return mode==='edgeless'?std.get(GfxController):null}};
}
document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(button=>button.onclick=()=>mount(button.dataset.mode as typeof mode));
document.querySelector<HTMLButtonElement>('#reset')!.onclick=()=>{if(confirm('Reset the sample and clear your edits in this browser?')){localStorage.removeItem(key);location.reload();}};
await mount('edgeless');
// The standalone 0.22.4 table loses its native caret after the root selection handler runs.
// Restore a missing cell range after that handler; preserve any range the user selected.
document.querySelector('#editor')!.addEventListener('click',(event)=>{
 const target=event.target as HTMLElement;
 const cell=target.closest('affine-table-cell') as any;
 if(!cell||!target.closest('rich-text'))return;
 const click=event as MouseEvent;
 const range=document.caretRangeFromPoint?.(click.clientX,click.clientY);
 setTimeout(()=>{
  if(!cell.isConnected||cell.readonly||cell.inlineEditor?.inlineRange$.value)return;
  const inlineRange=range?cell.inlineEditor?.toInlineRange(range):null;
  if(inlineRange)cell.inlineEditor?.setInlineRange(inlineRange);else cell.inlineEditor?.focusEnd();
 },0);
},true);
