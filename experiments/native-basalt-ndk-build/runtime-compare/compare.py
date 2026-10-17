"""MIT. One historical strip transform; compare owned copies, never load a library."""
from pathlib import Path
import hashlib,json,re,shutil,struct,subprocess,sys,zipfile
HERE=Path(__file__).resolve().parent
raw=(HERE/'plan.json').read_bytes();assert len(sys.argv)==3 and hashlib.sha256(raw).hexdigest()==sys.argv[1]
p=json.loads(raw);OUT=Path(sys.argv[2]);OUT.mkdir(mode=0o700,exist_ok=False)
def sha(path):
    value=hashlib.sha256()
    with Path(path).open('rb')as stream:
        for block in iter(lambda:stream.read(1024**2),b''):value.update(block)
    return value.hexdigest()
def exact(row):
    path=Path(row['path'])
    if path.stat().st_size!=row['bytes']or sha(path)!=row['sha256']:raise ValueError('selected-artifact-drift')
def header(path):
    with Path(path).open('rb')as stream:b=stream.read(64)
    if len(b)!=64 or b[:6]!=b'\x7fELF\x02\x01'or struct.unpack_from('<HH',b,16)!=(3,62):raise ValueError('expected-x86_64-ELF64-shared-object')
def execute(name,argv):
    with(OUT/(name+'.txt')).open('xb')as stream:
        result=subprocess.run(argv,stdout=stream,stderr=subprocess.STDOUT,timeout=8,check=False)
    if result.returncode:raise ValueError('tool-exit-nonzero:'+name)
def symbols(name,path):
    execute(name,[p['readelf'],'--notes','--dyn-syms','--wide',str(path)])
    body=(OUT/(name+'.txt')).read_text();rows=[]
    for line in body.splitlines():
        fields=line.split(None,7)
        if len(fields)==8 and re.fullmatch(r'\d+:',fields[0]):rows.append(tuple(fields[1:]))
    if not rows:raise ValueError('dynamic-symbol-records-required')
    build_ids=re.findall(r'Build ID:\s*([0-9a-fA-F]+)',body)
    ordered=sorted(rows)
    return {'build_ids':build_ids,'dynamic_symbol_rows':len(rows),'dynamic_symbols_sha256':hashlib.sha256(json.dumps(ordered,separators=(',',':')).encode()).hexdigest(),'readelf_stdout_sha256':sha(OUT/(name+'.txt'))},set(rows)
for key in ['apk','NDK_runtime']:exact(p[key])
with zipfile.ZipFile(p['apk']['path'])as archive:
    found=[i for i in archive.infolist()if i.filename==p['member']['name']]
    if len(found)!=1:raise ValueError('exact-one-runtime-member')
    item=found[0]
    if item.file_size!=p['member']['bytes']or item.file_size>2*1024**2 or item.CRC!=p['member']['CRC32']:raise ValueError('bounded-central-directory-member')
    data=archive.read(item)
    if len(data)!=item.file_size:raise ValueError('complete-bounded-member-read')
    actual=OUT/'APK-libc++_shared.so';actual.write_bytes(data)
source=OUT/'NDK-libc++_shared.so';shutil.copyfile(p['NDK_runtime']['path'],source);exact({**p['NDK_runtime'],'path':str(source)})
stripped=OUT/'NDK-stripped-libc++_shared.so'
execute('historical-strip',[p['strip'],'--strip-unneeded','-o',str(stripped),str(source)])
for path in [actual,source,stripped]:header(path)
source_meta,source_symbols=symbols('source-runtime',source)
apk_meta,apk_symbols=symbols('APK-runtime',actual)
stripped_meta,stripped_symbols=symbols('stripped-runtime',stripped)
equal=actual.read_bytes()==stripped.read_bytes()
for key in ['apk','NDK_runtime']:exact(p[key])
r={'protocol':'walkthu-cached-runtime-strip-comparison/v1','status':'compared-byte-identical'if equal else'compared-different-unqualified',
   'single_prospectively_selected_flags':['--strip-unneeded','-o','fresh-output','fresh-input-copy'],
   'original_archive_unchanged':True,'original_NDK_runtime_unchanged':True,'ELF_loaded':False,'Android_executed':False,
   'files':{path.name:{'bytes':path.stat().st_size,'sha256':sha(path)}for path in [actual,source,stripped]},
   'source_runtime':source_meta,'APK_runtime':apk_meta,'stripped_runtime':stripped_meta,
   'exact_bytes_equal':equal,'build_IDs_equal':apk_meta['build_ids']==stripped_meta['build_ids']and bool(apk_meta['build_ids']),
   'dynamic_symbols_equal':apk_symbols==stripped_symbols,'dynamic_symbols_only_in_APK':len(apk_symbols-stripped_symbols),
   'dynamic_symbols_only_in_stripped':len(stripped_symbols-apk_symbols),'unstripped_to_stripped_dynamic_symbols_equal':source_symbols==stripped_symbols,
   'scope':'Stored APK runtime vs one exact historical transform of cached NDK bytes; no future packaging selection, mapped-page identity, Service/ABI/hardware execution qualification.'}
(OUT/'comparison.json').write_text(json.dumps(r,indent=2)+'\n')
