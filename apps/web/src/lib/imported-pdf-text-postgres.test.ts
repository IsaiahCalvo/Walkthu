import {it,expect} from 'vitest';
import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {validImportedPdfAnnotationStyle} from './imported-pdf-annotation-edit-contract';
const sql=readFileSync(new URL('../../../../supabase/migrations/20261025180000_selected_imported_text.sql',import.meta.url),'utf8');
it('validates bounded optional text styles in PostgreSQL and preserves private-only execution',async()=>{
 const db=new PGlite();try{
  await db.exec('create schema private; create role anon; create role authenticated; create role service_role;');
  await db.exec(sql);
  for(const value of [{},{lineStyle:"cloud",cloudIntensity:8},{cloudIntensity:0},{cloudIntensity:21},{cloudIntensity:null},{cloudIntensity:"8"},{widthPx:4,color:'#f00'},{text:{value:'Two\nlines',fontSizePx:24,fontFamily:'Times New Roman',bold:true,italic:false,underline:true,strike:true,textAlign:'justify',verticalAlign:'bottom',color:'#112233'},borderOpacity:.3},{text:{fontSizePx:0}},{text:{fontSizePx:201}},{text:{value:'x'.repeat(8193)}},{text:{fontFamily:'x;url()'}},{text:{bold:'yes'}},{text:{unknown:true}},{text:null},{text:{textAlign:null}},{borderOpacity:null}]){
   const result=await db.query<{valid:boolean}>('select coalesce(private.valid_imported_annotation_style($1::jsonb),false) valid',[JSON.stringify(value)]);
   expect(result.rows[0]!.valid,JSON.stringify(value).slice(0,100)).toBe(validImportedPdfAnnotationStyle(value));
  }
  const privileges=await db.query<{allowed:boolean}>("select has_function_privilege('authenticated','private.valid_imported_text_style(jsonb)','EXECUTE') allowed");expect(privileges.rows[0]!.allowed).toBe(false);
 }finally{await db.close();}
},15000);
