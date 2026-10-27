import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import type { Plugin } from "vite";

type Manifest = { name:string;version:string;license?:unknown;homepage?:string;repository?:string|{url?:string} };
const blocksuiteSource="https://github.com/toeverything/blocksuite/tree/v0.22.4";

function packageRoot(moduleId:string) {
  const id=moduleId.replace(/^\0/,"").split("?")[0],marker="/node_modules/",at=id.lastIndexOf(marker);
  if(at<0)return null;
  const parts=id.slice(at+marker.length).split("/"),name=parts[0].startsWith("@") ? parts.slice(0,2).join("/") : parts[0];
  return id.slice(0,at+marker.length)+name;
}

export function thirdPartyNotices():Plugin {
  let projectRoot="";
  return {
    name:"notes-runtime-third-party-notices",
    configResolved:config=>{projectRoot=config.root;},
    async generateBundle(_options,bundle) {
      const roots=new Set<string>();
      for(const item of Object.values(bundle))if(item.type === "chunk")for(const [id,info] of Object.entries(item.modules)) {
        if(!info.renderedLength)continue;
        const root=packageRoot(id);if(root)roots.add(root);
      }
      const packages=new Map<string,{root:string;manifest:Manifest}>();
      for(const root of roots) {
        const manifest=JSON.parse(await readFile(join(root,"package.json"),"utf8")) as Manifest;
        packages.set(`${manifest.name}@${manifest.version}`,{root,manifest});
      }
      const ordered=[...packages.entries()].sort(([a],[b])=>a.localeCompare(b)),sections=[
        "Walkthru Notes browser runtime — third-party notices",
        "Generated from the third-party modules included in the distributed browser bundle. Copyright and license notices below are preserved from installed distributions or the pinned upstream release.",
      ];
      const isBlocksuiteRelease=(manifest:Manifest)=>manifest.name.startsWith("@blocksuite/") && manifest.name !== "@blocksuite/icons";
      const blocksuite=ordered.filter(([,value])=>isBlocksuiteRelease(value.manifest));
      if(blocksuite.length) {
        const mismatched=blocksuite.filter(([,value])=>value.manifest.version !== "0.22.4");
        if(mismatched.length)this.error(`BlockSuite license source must match the exact bundled release: ${mismatched.map(([key])=>key).join(", ")}`);
        sections.push(`BlockSuite 0.22.4\nIncluded packages:\n${blocksuite.map(([key])=>key).join("\n")}\n\nLicense: Mozilla Public License 2.0\nSource Code Form: ${blocksuiteSource}\nRelease license: https://raw.githubusercontent.com/toeverything/blocksuite/v0.22.4/LICENSE\n\nThe exact upstream release LICENSE is used here; the npm packages declare MIT but do not include a license file. Unmodified published BlockSuite sources are bundled with the standard JavaScript/TypeScript compilation transforms.\n\n${await readFile(join(projectRoot,"vendor-licenses/blocksuite-LICENSE"),"utf8")}`);
      }
      const missing:string[]=[],vendorSources=JSON.parse(await readFile(join(projectRoot,"vendor-licenses/sources.json"),"utf8")) as Record<string,string>;
      for(const [key,{root,manifest}] of ordered) {
        if(isBlocksuiteRelease(manifest))continue;
        const names=(await readdir(root)).filter(name=>/^(?:licen[cs]e|copying|notice|copyright)(?:[.\-_]|$)/i.test(name)).sort();
        const texts:string[]=[];
        for(const name of names) {
          try { texts.push(`${name}\n${await readFile(join(root,name),"utf8")}`); } catch(error) { if((error as NodeJS.ErrnoException).code !== "EISDIR")throw error; }
        }
        if(!texts.length) {
          const vendor=join(projectRoot,"vendor-licenses",`${manifest.name.replaceAll("/","__")}@${manifest.version}-LICENSE`);
          try {
            if(!vendorSources[key])this.error(`Pinned upstream license source is missing for ${key}.`);
            texts.push(`Pinned license source: ${vendorSources[key]}\n\n${await readFile(vendor,"utf8")}`);
          } catch { missing.push(key); }
        }
        const repository=typeof manifest.repository === "string" ? manifest.repository : manifest.repository?.url;
        sections.push(`${key}\nDeclared license: ${typeof manifest.license === "string" ? manifest.license : JSON.stringify(manifest.license ?? "not specified")}\n${repository ? `Upstream: ${repository.replace(/^git\+/,"")}` : manifest.homepage ? `Upstream: ${manifest.homepage}` : ""}\n\n${texts.join("\n\n")}`);
      }
      if(missing.length)this.error(`Bundled dependencies lack required license text: ${missing.join(", ")}. Preserve their pinned upstream licenses under vendor-licenses before distributing.`);
      this.emitFile({type:"asset",fileName:"THIRD_PARTY_NOTICES.txt",source:sections.join("\n\n============================================================\n\n")+"\n"});
    },
  };
}
