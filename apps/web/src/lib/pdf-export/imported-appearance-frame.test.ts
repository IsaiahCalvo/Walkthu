import {it,expect} from 'vitest';
import {PDFDocument,PDFName,decodePDFRawStream} from 'pdf-lib';
import {frameImportedAppearance,appearanceBounds} from './imported-appearance-frame';
import {importedEditAppearance} from './imported-edit-appearance';
it.each([0,90])('keeps glyph page placement while exposing Cloud outside nonzero BBox/Matrix at %s degrees',async rotation=>{
 const doc=await PDFDocument.create();doc.addPage([600,600]);
 const source=doc.context.flateStream('BT /F 16 Tf 12 30 Td (glyphs) Tj ET',{Type:'XObject',Subtype:'Form',BBox:[10,20,240,100],Matrix:[1,.2,.1,1,7,11],Resources:{}});
 const edited=importedEditAppearance(doc,source,{lineStyle:'cloud',cloudIntensity:8,widthPx:8},'FreeText',0);
 const old=appearanceBounds(source),grown=appearanceBounds(edited);
 expect(grown.left).toBeLessThan(old.left);expect(grown.bottom).toBeLessThan(old.bottom);expect(grown.right).toBeGreaterThan(old.right);expect(grown.top).toBeGreaterThan(old.top);
 const frame=frameImportedAppearance(doc,source,edited,230,80,rotation);
 const p={x:12+30*.1+7,y:12*.2+30+11},mapped={x:(p.x-old.left)*230/(old.right-old.left),y:(p.y-old.bottom)*80/(old.top-old.bottom)};
 const a=-rotation*Math.PI/180,c=Math.cos(a),s=Math.sin(a),expected={x:c*(mapped.x-115)-s*(mapped.y-40)+115,y:s*(mapped.x-115)+c*(mapped.y-40)+40};
 const m=frame.matrix,actual={x:m[0]*p.x+m[2]*p.y+m[4],y:m[1]*p.x+m[3]*p.y+m[5]};
 expect(actual.x).toBeCloseTo(expected.x);expect(actual.y).toBeCloseTo(expected.y);
 expect(frame.bounds.left).toBeLessThan(rotation?75:0);expect(frame.bounds.width).toBeGreaterThan(rotation?80:230);
 expect(edited.dict.lookup(PDFName.of('Matrix'))?.toString()).toBe(source.dict.lookup(PDFName.of('Matrix'))?.toString());
 expect(Buffer.from(decodePDFRawStream(edited).decode()).toString()).toContain('BT /F 16 Tf 12 30 Td (glyphs) Tj ET');
 expect(appearanceBounds(source)).toEqual(old);
});
it('writes an upright appearance BBox, a separate rotation Matrix, and logical text insets',async()=>{
 const doc=await PDFDocument.create();doc.addPage([600,600]);const source=doc.context.flateStream('BT /F 16 Tf (text) Tj ET',{Type:'XObject',Subtype:'Form',BBox:[0,0,230,80],Resources:{}});
 const cloud=importedEditAppearance(doc,source,{lineStyle:'cloud',cloudIntensity:8,widthPx:8},'FreeText',0);
 const frame=frameImportedAppearance(doc,source,cloud,230,80,90);
 expect(frame.appearance.dict.lookup(PDFName.of('Matrix'))).toBeDefined();
 expect(frame.insets[0]).toBeGreaterThan(0);expect(frame.insets[1]).toBeGreaterThan(0);
 const box=frame.appearance.dict.lookup(PDFName.of('BBox'))!.toString();expect(box).not.toBe('[ 0 0 80 230 ]');
 expect(frame.logicalBounds).toEqual({left:0,bottom:0,right:230,top:80});
});
