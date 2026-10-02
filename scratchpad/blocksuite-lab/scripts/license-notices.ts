import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

export function licenseNotices(): Plugin {
 return {
  name:'bundled-license-notices',
  generateBundle(){
   const roots=new Set<string>();
   for(const id of this.getModuleIds()){
    const match=id.match(/^(.*\/node_modules\/(?:@[^/]+\/)?[^/]+)/);
    if(match&&existsSync(join(match[1],'package.json')))roots.add(match[1]);
   }
   const notices=['Walkthru BlockSuite engine lab — third-party notices\n\nOnly compiled static assets are published. Exact upstream package sources are available at the source URLs below. The lab wrapper source is kept with this artifact in the Walkthru scratchpad.\n'];
   for(const root of [...roots].sort()){
    const pkg=JSON.parse(readFileSync(join(root,'package.json'),'utf8'));
    notices.push(`\n=== ${pkg.name} ${pkg.version} ===\nDeclared license: ${JSON.stringify(pkg.license??'not specified')}\nExact source: https://registry.npmjs.org/${pkg.name}/-/${pkg.name.split('/').at(-1)}-${pkg.version}.tgz\n`);
    const licenses=readdirSync(root).filter(name=>/^licen[cs]e(?:\.|$)/i.test(name));
    for(const name of licenses)notices.push(readFileSync(join(root,name),'utf8'));
   }
   const embedded=[
    'node_modules/@blocksuite/icons/LICENSE',
    'node_modules/@blocksuite/global/src/gfx/perfect-freehand/LICENSE',
    'node_modules/@blocksuite/affine-block-surface/src/utils/points-on-path/LICENSE',
    'node_modules/@blocksuite/affine-block-surface/src/utils/points-on-curve/LICENSE',
    'node_modules/@blocksuite/affine-block-surface/src/utils/rough/LICENSE',
    'node_modules/@blocksuite/affine-block-surface/src/utils/path-data-parser/LICENSE',
   ];
   for(const file of embedded)if(existsSync(file))notices.push(`\n=== ${file} ===\n${readFileSync(file,'utf8')}`);
   this.emitFile({type:'asset',fileName:'THIRD_PARTY_NOTICES.txt',source:notices.join('\n')});
  }
 }
}
