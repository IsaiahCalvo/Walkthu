"""Source-plan preparation only. Does not import Node, Next or browser modules."""
import argparse,hashlib,json,os,re,subprocess,uuid
from pathlib import Path
from common import M,pin,write_json
H=Path(__file__).resolve().parent;ROOT=H.parents[3]
MAIN=Path('/workspace/scratch/indoor-runtime')
NODE=Path('/workspace/scratch/walkthu-node22-tools/node-v22.23.3-linux-x64/bin/node')
PYTHON=Path('/opt/codex/runtimes/codex-primary-runtime/dependencies/python/bin/python3.12')
CHROMIUM=Path('/workspace/.cache/ms-playwright/chromium_headless_shell-1217/chrome-headless-shell-linux64/chrome-headless-shell')
OWNER=MAIN/'experiments/learned-revisit-ambiguity-support/execution-watchdog-v4/run_actual.py'

def git(*argv):return subprocess.check_output(['git',*argv],cwd=ROOT,text=True).strip()

def main():
    parser=argparse.ArgumentParser();parser.add_argument('--output-name',default='execution-plan-v8.json');args=parser.parse_args()
    if not re.fullmatch(r'execution-plan(?:-v[1-9][0-9]*)?\.json',args.output_name):raise ValueError('versioned local plan filename only')
    target=H/args.output_name
    if target.exists():raise ValueError('preserve frozen plan; version a subsequent plan explicitly')
    if subprocess.check_output(['git','show','HEAD:apps/web/next.config.ts'],cwd=ROOT)!=(H/'next.config.original.txt').read_bytes():raise ValueError('retained original config must equal exact committed product blob')
    selected=['AGENTS.md','.gitignore','.gitattributes','package.json','package-lock.json','apps/web','packages/shared','experiments/visual-features','experiments/ordinal-monocular-vo/vendor','experiments/native-auxiliary-adapter','apps/mobile/modules/walkthu-native-basalt/witness-v2','apps/mobile/tsconfig.json','apps/mobile/package.json','apps/mobile/modules/walkthu-native-basalt/tsconfig.mount.json','apps/mobile/modules/walkthu-native-basalt/tsconfig.final.json','apps/mobile/modules/walkthu-native-basalt/tsconfig.async.json']
    files=[ROOT/p for p in git('ls-files','--',*selected).splitlines() if (ROOT/p).is_file()]
    files += sorted(p for p in H.iterdir() if p.suffix in ('.py','.cjs'))
    files += [H/'next.config.original.txt',ROOT/'docs/research/browser-gauge-actual-viewer/host.tsx',ROOT/'apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx']
    sources=[pin(p) for p in sorted(set(files))]
    # Reuse previously measured tool digests; actual guarded run rehashes them.
    # No large tool executable body is read by this source-preparation command.
    node={'path':str(NODE),'realpath':str(NODE),'bytes':124827920,'sha256':'fde6a4bf8d0562f7751d1a2d6cb9b417c4cfe107bbcb0aa3e9a24e125e348f48'}
    python={'path':str(PYTHON),'realpath':str(PYTHON),'bytes':30894944,'sha256':'fa67443527ed9647f760d807e2a38f26340757123e643c4639cf273ed15d5ea7'}
    tools=[node,python,pin(OWNER)]
    for base,names in [(ROOT/'node_modules/next',['package.json','dist/bin/next']),
       (Path('/workspace/Survey/node_modules/playwright'),['package.json','index.js']),
       (Path('/workspace/Survey/node_modules/playwright-core'),['package.json','index.js','browsers.json']),
       (ROOT/'node_modules/react',['package.json']), (ROOT/'node_modules/react-dom',['package.json']),
       (ROOT/'node_modules/react-pdf',['package.json']), (ROOT/'node_modules/pdfjs-dist',['package.json'])]:
        for name in names:tools.append(pin(base/name))
    st=CHROMIUM.stat();nonce=str(uuid.uuid4())
    dirty=subprocess.check_output(['git','-c','core.preloadIndex=false','status','--porcelain','--untracked-files=all','--','apps','packages','experiments/visual-features','experiments/native-auxiliary-adapter',str(H.relative_to(ROOT)),':(exclude)'+str(H.relative_to(ROOT))+'/execution-plan*.json'],cwd=ROOT,text=True)
    dirty_lines=sorted(dirty.rstrip().splitlines());allowed_route='?? apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx'
    if any(row not in [allowed_route,' M apps/web/next.config.ts']and not row[3:].startswith(str(H.relative_to(ROOT))+'/')for row in dirty_lines):raise ValueError('only generated route/config and pinned H7 source overlay permitted')
    v={'schema':'walkthu-browser-gauge-real-worker-execution/v1','status':'source-frozen-runtime-unexecuted-held',
       'app_base':git('rev-parse','HEAD'),'source_root':str(ROOT),'protected_main':str(MAIN),
       'app_trees':{p:git('rev-parse','HEAD:'+p) for p in ['apps/web','packages/shared','experiments/visual-features','experiments/ordinal-monocular-vo/vendor','experiments/native-auxiliary-adapter','apps/mobile/modules/walkthu-native-basalt/witness-v2']},
       'external_root':'/dev/shm/walkthu-h9-browser-runtime/attempt-'+nonce,'expected_product_dirty_lines':dirty_lines,
       'source_pins':sources,'tool_pins':tools,'node':node,'python':python,'owner':pin(OWNER),'common':pin(H/'common.py'),
       'entry_sha256':pin(H/'run.py')['sha256'],'publisher_sha256':pin(H/'publish.py')['sha256'],
       'playwright_module':'/workspace/Survey/node_modules/playwright',
       'chromium_metadata':{'path':str(CHROMIUM),'stat':{k:getattr(st,k) for k in ['st_dev','st_ino','st_size','st_mtime_ns']},
           'expected_sha256':None,'actual_byte_sha256':'computed under owner before launch and verified after; metadata pin is not an independently reviewed binary digest'},
       'cpu':3,'cpu_affinity':[2,3,4],'budgets_s':[350,30,30,10],'whole_s':420,'readiness_cap_s':120,'browser_cap_s':210,
       'own_growth_bytes':4*1024**3,'internal_margin_bytes':1024**3,'other_growth_required':True,'joint_memory_ceiling_bytes':15*1024**3,
       'memory_basis':'Strict actual sums anon+shmem+kernel+file_dirty+file_writeback+unevictable; rawmemory.current/stat retained. Admission actual+own4GiB+otherfuture+inside1GiBmargin<15GiB; live actual+otherfuture+inside1GiBmargin<15GiB, owned descendant RSS plus newoutputs capped4GiB separately; sampled process attribution/no OS reservation',
       'next_output_cap_bytes':256*M,'external_output_cap_bytes':128*M,'workspace_admission_free_bytes':800*M,
       'workspace_live_reserve_bytes':128*M,'tmp_free_floor_bytes':512*M,'source_output_filesystem':'separate TMP','protected_main_free_floor_bytes':128*M,'resource_watch_s':.5,
       'expected_cases':2,'generated_route':pin(ROOT/'apps/web/src/app/dev/browser-gauge-actual-viewer/page.tsx'),'authored_host':pin(ROOT/'docs/research/browser-gauge-actual-viewer/host.tsx'),'node_heap_MiB':{'next':1536,'driver':384},'address_space_quota':None,
       'dependency_strategy':'immutable same-byte installed dependency regular-file HARDLINKS from the NEW released browser copy; expected prior ctime/nlink changes recorded; own aliases/cache/output; fresh full body/stat/link pre/post guards; no install/cache purge',
       'dependency_manifest':pin('/dev/shm/walkthu-h9-preparation-20261018-a/dependencies/dependencies.json'),'dependency_links':pin('/dev/shm/walkthu-h9-preparation-20261018-a/dependencies/dependency-links.json'),
       'inherited_public_network_variables':['HTTP_PROXY','HTTPS_PROXY','ALL_PROXY','NO_PROXY','http_proxy','https_proxy','all_proxy','no_proxy','SSL_CERT_FILE','SSL_CERT_DIR','NODE_EXTRA_CA_CERTS','REQUESTS_CA_BUNDLE','CURL_CA_BUNDLE'],
       'server_network_policy':'Owner authorizes actual free official Google font GETs as build dependencies; normal inherited proxy/CA preserved in least-needed child env. JS denial preload removed for actual default Turbopack native fetching. This is not an OS network sandbox and native requests are not exhaustively observed. Browser policy remains exact loopback GET/HEAD only; no customer data/credentials injected.',
       'bundler':'actual default next dev Turbopack; scoped isolated harness config disables only documented dev filesystem cache; original productconfig/default production unqualified by this override; fresh .next/dev',
       'harness_config_override':{'path':str(ROOT/'apps/web/next.config.ts'),'original':pin(H/'next.config.original.txt'),'patched':pin(ROOT/'apps/web/next.config.ts'),'original_git_blob':git('rev-parse','HEAD:apps/web/next.config.ts'),'exact_insertion':'    turbopackFileSystemCacheForDev: false,\n','scope':'only this isolated actual dev-browser qualification, product source and production config untouched'},
       'browser_transport':'Browser skill listed; associated browser js runtime unavailable; authorized cloud Playwright used. No local browser pairing claim.',
       'tool_closure_limit':'Node/Python/owner selected entries and all copied regular dependency bodies/identities plus exact symlink manifest pinned; Playwright transitive bodies and external libc/browser ancillary libraries remain trusted environment, not whole-system attestation',
       'forbidden':['application-source/panel/Worker/kernel edits','mock Worker/numerical/feature/pose injection','main output writes','customer assets or credentials','uploads or browser HTTP mutations','SVG demo substitution','app source/CSS/RAF replacement','native/physical/performance qualification']}
    write_json(target,v)
    print(json.dumps({'plan':str(target),'sha256':pin(target)['sha256'],'source_files':len(sources),'source_bytes':sum(p['bytes'] for p in sources),'tool_bodies_read_in_preparation':'small package/source only; no Node/Python/Chromium binary hash'}))
if __name__=='__main__':main()
