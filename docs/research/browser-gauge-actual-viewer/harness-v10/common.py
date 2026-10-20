"""Small metadata and immutable-source helpers; never runs application modules."""
import hashlib,json,os,stat,importlib.util
from pathlib import Path
M=1024**2
_LAYOUT_SPEC=importlib.util.spec_from_file_location("h10_owned_layout",Path(__file__).with_name("layout-guard.py"));_LAYOUT=importlib.util.module_from_spec(_LAYOUT_SPEC);_LAYOUT_SPEC.loader.exec_module(_LAYOUT)

def verify_layout(plan,require_empty=False):return _LAYOUT.verify_layout(plan["next_layout"],require_empty)
def next_output_size(plan):return _LAYOUT.output_bytes(plan["next_layout"],live_cache=True)

def child_environment(plan,tmp,cache):
    # Omit personal HOME and every undeclared service credential. Paths needed
    # for generated browser/Node state are task-specific external output paths.
    allowed={'HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY','http_proxy','https_proxy','all_proxy','no_proxy','SSL_CERT_FILE','SSL_CERT_DIR','NODE_EXTRA_CA_CERTS','REQUESTS_CA_BUNDLE','CURL_CA_BUNDLE'}
    if not set(plan['inherited_public_network_variables']).issubset(allowed):raise ValueError('undeclared public network environment key')
    network={k:os.environ[k]for k in plan['inherited_public_network_variables']if k in os.environ}
    return {**network,'PATH':str(Path(plan['node']['path']).parent)+':/usr/bin:/bin','LANG':'C.UTF-8',
        'TMPDIR':str(tmp),'TMP':str(tmp),'TEMP':str(tmp),'XDG_CACHE_HOME':str(cache),
        'NODE_COMPILE_CACHE':str(Path(cache)/'node'),'NEXT_TELEMETRY_DISABLED':'1','CI':'1',
        'NEXT_PUBLIC_SUPABASE_URL':'http://127.0.0.1:54321','NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY':'sb_publishable_local_ui_fixture',
        'NODE_OPTIONS':'--max-old-space-size=1536','NODE_ENV':'development'}

def pin(path):
    p=Path(path);h=hashlib.sha256();n=0
    with p.open('rb') as f:
        for b in iter(lambda:f.read(M),b''):h.update(b);n+=len(b)
    return {'path':str(p.absolute()),'realpath':str(p.resolve()),'bytes':n,'sha256':h.hexdigest()}

def verify(item):
    if pin(item['path'])!=item:raise ValueError('pinned file drift: '+item['path'])

def load_plan(path,sha):
    p=Path(path);b=p.read_bytes()
    if len(b)>4*M or hashlib.sha256(b).hexdigest()!=sha:raise ValueError('bounded plan SHA')
    v=json.loads(b)
    if v['schema']!='walkthu-browser-gauge-real-worker-execution/v1':raise ValueError('plan schema')
    for field in ['canonical_config','next_layout','dependency_identity_manifest','harness_root','source_root']:assert field in v,'H10 explicit serial-root guard missing'
    return v

def verify_sources(plan):
    for item in plan['source_pins']+plan['tool_pins']:verify(item)
    verify_dependencies(plan)
    identities=plan['dependency_identity_manifest'];verify(identities)
    for row in json.loads(Path(identities['path']).read_bytes()):
        p=Path(row['path']);assert p.is_relative_to(Path(plan['source_root']))and not p.is_symlink()
        actual=p.stat()
        if any(getattr(actual,k)!=value for k,value in row['stat'].items()):raise ValueError('fresh final dependency identity drift')
    verify(plan['generated_route']);verify(plan['authored_host'])
    if Path(plan['generated_route']['path']).read_bytes()!=Path(plan['authored_host']['path']).read_bytes():raise ValueError('generated route must equal authored host bytes')
    root=Path(plan['source_root'])
    config=plan['canonical_config'];verify(config)
    if Path(config['path'])!=root/'apps/web/next.config.ts':raise ValueError('canonical config path')
    verify_layout(plan)
    for directory in (root,root/'apps/web'):
        if any(directory.glob('.env*')):raise ValueError('customer environment file present')
    if (root/'apps/web/next-env.d.ts').is_symlink():raise ValueError('generated next-env alias forbidden')
    if root.resolve()==Path(plan['protected_main']).resolve():raise ValueError('main checkout forbidden')

def write_json(path,value):
    p=Path(path)
    with p.open('x') as f:json.dump(value,f,sort_keys=True,indent=2);f.write('\n');f.flush();os.fsync(f.fileno())

def output_size(root,*,browser_ephemera=False):
    total=0
    if not root.exists():return 0
    if root.is_symlink():raise ValueError('output root symlink')
    for base,dirs,files in os.walk(root,followlinks=False):
        for name in dirs+files:
            p=Path(base)/name
            try:s=p.lstat()
            except FileNotFoundError:
                parts=p.relative_to(root).parts
                # Only Chromium-owned temp entries can disappear between our
                # directory snapshot and stat. Source/dependency/Next/missing
                # ordinary output remains a refusal; no other I/O error is hid.
                if browser_ephemera and len(parts)>=2 and parts[0]=='tmp' and parts[1].startswith('.org.chromium.Chromium.'):continue
                raise
            if stat.S_ISLNK(s.st_mode):
                if browser_ephemera and 'tmp' in p.relative_to(root).parts and p.name in ('SingletonLock','SingletonCookie','SingletonSocket'):
                    total+=s.st_size;continue  # Chromium's opaque locks are never followed.
                raise ValueError('unexpected generated-output symlink')
            if stat.S_ISREG(s.st_mode):total+=s.st_size
            elif stat.S_ISSOCK(s.st_mode) and browser_ephemera and 'tmp' in p.relative_to(root).parts:continue
            elif not stat.S_ISDIR(s.st_mode):raise ValueError('output special file')
    return total


def verify_dependencies(plan):
    item=plan['dependency_manifest'];verify(item)
    root=Path(plan['source_root']);manifest=json.loads(Path(item['path']).read_bytes())
    for entry in manifest['files']:
        p=Path(entry['target'])
        if not p.is_relative_to(root) or p.is_symlink():raise ValueError('owned dependency file path')
        st=p.stat()
        if any(getattr(st,k)!=v for k,v in entry['stat'].items()):raise ValueError('owned dependency identity drift')
        actual=pin(p)
        if actual['bytes']!=entry['bytes'] or actual['sha256']!=entry['sha256']:raise ValueError('owned dependency body drift')
    for name,target in manifest['aliases'].items():
        p=Path(name)
        if not p.is_relative_to(root) or str(p.resolve(strict=True))!=target:raise ValueError('owned workspace alias drift')
    verify(plan['dependency_links'])
    for link in json.loads(Path(plan['dependency_links']['path']).read_bytes()):
        p=Path(link['path'])
        if not p.is_relative_to(root) or not p.is_symlink() or os.readlink(p)!=link['raw'] or str(p.resolve(strict=True))!=link['target']:raise ValueError('owned dependency symlink drift')
