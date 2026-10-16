"""Source-only configuration derivation and immutable variant receipt."""
import hashlib,json,math
from pathlib import Path

HERE=Path(__file__).resolve().parent
SOURCE_CONFIG=Path('/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_config.json')
KEY='config.optical_flow_detection_grid_size'
BINARY=Path('/workspace/scratch/basalt-public-replay-external/build/basalt_public')


def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def variant(config):
    result=json.loads(json.dumps(config))
    if result['value0'][KEY]!=40:raise ValueError('Original grid changed')
    result['value0'][KEY]=round(40*math.sqrt((160/512)*(120/512)))
    if result['value0'][KEY]!=11:raise ValueError('Unexpected derived grid')
    return result


def main():
    original=json.loads(SOURCE_CONFIG.read_text())
    config=variant(original)
    output=HERE/'grid11-config.json'
    output.write_text(json.dumps(config,indent=2)+'\n')
    if sha(BINARY)!='725d8f173399d252c192d0a8f11b8e02bc2f56823331dab15ea02d8c24a78255':raise ValueError('Binary changed')
    frozen=json.loads((HERE.parent/'basalt-public-replay/runtime-freeze.json').read_text())
    if any(sha(p)!=h for p,h in frozen['files_sha256'].items()):raise ValueError('Original runtime changed')
    included=[p for p in HERE.iterdir()if p.is_file()and p.name not in {'freeze.json'}]
    result={'variant':'source-area-preserving-scalar-grid11-config-only','original_public_commit':'e595fbfe7b99dd5b90fbd207a92684a156088135',
        'config_changes':{KEY:{'from':40,'to':11}},'source_config_sha256':sha(SOURCE_CONFIG),
        'original_public_runtime_freeze_sha256':sha(HERE.parent/'basalt-public-replay/runtime-freeze.json'),
        'original_runtime_files_sha256':frozen['files_sha256'],
        'files_sha256':{str(p):sha(p)for p in sorted(included)},
        'imported_files_sha256':{str(p):sha(p)for p in [HERE.parent/'basalt-public-replay/replay.py',HERE.parent/'basalt-public-replay/evaluate.py',HERE.parent/'basalt-public-replay/analyze_support.py',HERE.parent/'basalt-runtime/authored/evaluate.py']},
        'candidate_budget_s':120,'source_sensor_rows_read_by_prepare':False,
        'source_grid_cell_count':(512//40)*(512//40),'original_lowres_cell_count':(160//40)*(120//40),
        'variant_lowres_cell_count':(160//11)*(120//11),'lowres_transform':[160,120,512,512]}
    (HERE/'freeze.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps({'freeze_sha256':sha(HERE/'freeze.json'),'config_sha256':sha(output),'original_inputs_verified':len(frozen['files_sha256'])}))

if __name__=='__main__':main()
