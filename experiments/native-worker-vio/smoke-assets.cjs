// MIT. Keep manifest byte count and immutable HTTP body distinct; never accepts sensor inputs.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function readAssets(folder,expectedManifestSha){
 const raw=fs.readFileSync(path.join(folder,'manifest.json'));if(sha(raw)!==expectedManifestSha)throw Error('actual-manifest-hash');const m=JSON.parse(raw),routes=new Map();
 if(m.protocol!=='walkthu-vio-assets/v1'||Object.keys(m.files).length!==7)throw Error('seven-assets');
 for(const[name,item]of Object.entries(m.files)){if(!/^[A-Za-z0-9_.-]+$/.test(name))throw Error('asset-name');const body=fs.readFileSync(path.join(folder,name));if(body.length!==item.bytes||sha(body)!==item.sha256)throw Error('actual-static-asset-hash');routes.set('/'+name,Object.freeze({...item,body}));}
 return routes;
}
module.exports={readAssets};
