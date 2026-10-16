"""MIT. Freeze bounded current-native generic controls/smoke; no WASM execution."""
from pathlib import Path
import argparse,hashlib,json
HERE=Path(__file__).resolve().parent
ROOT=Path('/workspace/scratch/indoor-runtime')
BASE=Path('/tmp/walkthu-basalt-generic-native-worker-external')
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def pin(p):
 p=Path(p).resolve()
 if not p.is_file():raise ValueError('input-file-required')
 return {'path':str(p),'bytes':p.stat().st_size,'sha256':sha(p)}
def main():
 c=argparse.ArgumentParser();c.add_argument('--output',type=Path,required=True);a=c.parse_args()
 if not a.output.is_absolute()or a.output.parent!=BASE or a.output.exists():raise ValueError('fresh-external-plan')
 paths=set(p for p in HERE.iterdir()if p.is_file())
 for folder in ['native-worker-vio','original-flow-native-runtime']:
  paths.update(p for p in(HERE.parent/folder).glob('*.mjs')if p.is_file())
 paths.add(HERE.parent/'basalt-generic-context/loader.mjs')
 for relative in ['go-webview-vio-bridge/bridge.cjs','go-vio-runtime/contract.cjs','public-worker-vio/retirement.mjs']:paths.add(HERE.parent/relative)
 for p in [ROOT/'experiments/basalt-frontend-pipeline/rolling/provider.ts',ROOT/'experiments/go-webview-vio-bridge/bridge.cjs',ROOT/'experiments/go-vio-runtime/contract.cjs',ROOT/'experiments/public-worker-vio/retirement.mjs',ROOT/'experiments/basalt-frontend-pipeline/wasi/host.js',ROOT/'experiments/basalt-frontend-pipeline/wasi/client.mjs',ROOT/'experiments/native-worker-vio/developer-profile.ts',ROOT/'experiments/native-worker-vio/camera-prior-adapter.ts',ROOT/'apps/mobile/src/features/capture/original-flow-native-fixtures.ts']:
  paths.add(p)
 paths.update(p for p in(ROOT/'packages/shared/src/indoor').glob('*.ts')if p.is_file())
 processing=json.loads((HERE/'processing-source.json').read_text())
 for item in processing['sources']:
  path=HERE/item['path'].split('/')[-1]if item['path'].startswith('experiments/basalt-generic-native-worker/')else ROOT/item['path'];paths.add(path)
  if sha(path)!=item['sha256']:raise ValueError('processing-source-before-run')
 paths.update([Path('/tmp/walkthu-basalt-generic-context-external/build-9f2bdb4e-cb39-4f60-92e0-2cf570ac6851/generic/reactor.wasm'),Path('/tmp/walkthu-basalt-generic-context-external/source-9a714e43-0617-41c9-a930-55b4ba4bed14/host-binary.js'),Path('/tmp/walkthu-basalt-frontend-pipeline-external/wasi-frontend-link-9c8d5796-89fc-477a-ad3f-5867df381317/frontend.wasm'),Path('/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_config.json')])
 for name in ['lib/main.js','package.json']:paths.add(ROOT/'node_modules/esbuild'/name)
 paths.add(ROOT/'node_modules/@esbuild/linux-x64/bin/esbuild')
 helper=Path('/workspace/scratch/indoor-basalt-original-native-profile/experiments/basalt-solver-health')
 paths.update([helper/'run_trace.py',helper/'continuity/resource_watch.py'])
 node=pin('/opt/codex/runtimes/codex-primary-runtime/dependencies/node/bin/node');python=pin('/workspace/scratch/rgbd-odometry-venv/bin/python');paths.update([Path(node['path']),Path(python['path'])])
 aliases={str(p):str(p.resolve())for p in paths};inputs={str(p.resolve()):pin(p)for p in paths}
 plan={'schema':'generic-native-current-profile-check-plan-v1','status':'source-frozen-runtime-not-started','whole_s':180,'execution_s':160,'node_heap_mib':512,'source_controls_s':25,'node_controls_s':80,'actual_smoke_s':60,'inputs':[inputs[k]for k in sorted(inputs)],'aliases':aliases,'node':node,'python':python,'source_root':str(HERE),'helpers_root':str(helper),'functional_source_base':'b9458d79','source_delta':'owned-full-native-restart-UTF8-hash-and-cancellation-binding','existing_apps_or_assets_changed':False,'processing_source_sha256':sha(HERE/'processing-source.json'),'module_sha256':'321a2dda7d3accfa06e06e4c02e5b400b9edf57ef6d264cb9db70f2ba5e54516','host_sha256':'dc47a7674c5568e907a3eac73933000a588c2afdf8c52434e7a1b1f80e3102b8','expected_smoke_resolutions':[[160,120],[240,240]],'expected_authored_smoke_frames':4,'expected_acquired_samples':0,'GT_read':False,'public_images_read':False,'resource':{'conservative_limit_bytes':15*1024**3,'disk_reserve_bytes':512*1024**2,'sample_s':.5,'output_cap_bytes':16*1024**2,'sampled_not_quota':True}}
 a.output.write_text(json.dumps(plan,indent=2)+'\n');print(json.dumps({'sha256':sha(a.output),'inputs':len(inputs),'module_execution':False}))
if __name__=='__main__':main()
