import { defineConfig, transformWithEsbuild } from 'vite';
import { licenseNotices } from './scripts/license-notices';
import { vanillaExtractPlugin } from '@vanilla-extract/vite-plugin';
export default defineConfig({
 base:'./',
 plugins:[{
  name:'blocksuite-stage-three-decorators',enforce:'pre',
  async transform(code,id){
   // This isolated lab only needs a small set of preview grammars and two themes.
   if(id.endsWith('/shiki/dist/langs.mjs')){
    const languages=['javascript','typescript','json','html','css'];
    const info=languages.map(id=>`{id:'${id}',name:'${id}',import:()=>import('@shikijs/langs/${id}')}`).join(',');
    return code.replace(/const bundledLanguagesInfo = \[[\s\S]*?\];/,`const bundledLanguagesInfo = [${info}];`);
   }
   if(id.endsWith('/shiki/dist/themes.mjs')){
    const info=['dark-plus','light-plus'].map(id=>`{id:'${id}',displayName:'${id}',type:'${id.startsWith('dark')?'dark':'light'}',import:()=>import('@shikijs/themes/${id}')}`).join(',');
    return code.replace(/const bundledThemesInfo = \[[\s\S]*?\];/,`const bundledThemesInfo = [${info}];`);
   }
   if(id.includes('/node_modules/@blocksuite/')&&/\.[jt]s$/.test(id))return transformWithEsbuild(code,id,{loader:id.endsWith('.ts')?'ts':'js',target:'es2022',tsconfigRaw:{compilerOptions:{experimentalDecorators:false,useDefineForClassFields:false}}});}
 },vanillaExtractPlugin(),licenseNotices()],
 build:{target:'es2022',chunkSizeWarningLimit:3000}
});
