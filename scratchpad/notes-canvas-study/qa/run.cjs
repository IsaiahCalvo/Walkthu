const {spawnSync}=require('node:child_process');
for(const name of ['tools','editing','tables-zoom','erase-pixels','erase-cancel']){const r=spawnSync(process.execPath,[require('node:path').join(__dirname,name+'.cjs')],{stdio:'inherit',env:process.env});if(r.status!==0)process.exit(r.status||1);}
