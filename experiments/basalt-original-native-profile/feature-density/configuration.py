"""Original MIT. One pinned runtime resource parameter; no estimator/gate rewrite."""
import argparse
import hashlib
import json
from pathlib import Path
import re

ORIGINAL_SHA256 = '3b4d22e20da0f19ada6af656ca29a931f010bd7eb2daf36fbe4b4e9a6b8c2b3d'
KEY = 'config.vio_max_iterations'


def sha(data):
    return hashlib.sha256(data).hexdigest()


def sixteen_attempt_variant(data):
    if type(data) is not bytes or len(data) > 16384 or sha(data) != ORIGINAL_SHA256:
        raise ValueError('exact-original-config-required')
    original = json.loads(data)
    if type(original['value0'][KEY]) is not int or original['value0'][KEY] != 7:
        raise ValueError('inclusive-original-index-seven-required')
    variant, changed = re.subn(rb'("config\.vio_max_iterations"\s*:\s*)7(?=\s*[,}])', lambda match: match[1]+b'15', data)
    if changed != 1:
        raise ValueError('one-config-slot-required')
    expected = json.loads(data)
    expected['value0'][KEY] = 15
    if json.loads(variant) != expected:
        raise ValueError('non-budget-configuration-change')
    return variant


def twenty_grid_variant(data):
    if type(data)is not bytes or sha(data)!='ede9b2987b8962877a7b3447964b23fe00a353d6eec61e9f47869a36c5794de9':raise ValueError('exact-grid40-config15-required')
    original=json.loads(data);key='config.optical_flow_detection_grid_size'
    if type(original['value0'][key])is not int or original['value0'][key]!=40 or original['value0']['config.vio_max_iterations']!=15:raise ValueError('original-grid-and-solver-budget')
    variant,count=re.subn(rb'("config\.optical_flow_detection_grid_size"\s*:\s*)40(?=\s*[,}])',lambda m:m[1]+b'20',data)
    expected=json.loads(data);expected['value0'][key]=20
    if count!=1 or json.loads(variant)!=expected:raise ValueError('one-grid-slot-only')
    return variant


def prepare(original_path, output):
    source = Path(original_path)
    if source.is_symlink() or not source.is_file():
        raise ValueError('regular-original-config-required')
    data = source.read_bytes()
    variant = sixteen_attempt_variant(data)
    target = Path(output)
    target.mkdir(parents=True, exist_ok=False)
    (target/'original-8-attempts.json').write_bytes(data)
    (target/'variant-16-attempts.json').write_bytes(variant)
    grid20=twenty_grid_variant(variant)
    (target/'variant-grid20.json').write_bytes(grid20)
    evidence = {'grid40_sha256':sha(variant),'grid20_sha256':sha(grid20),'grid_change':'only optical_flow_detection_grid_size40to20 after exactVio7to15 baseline', 'status': 'prepared-runtime-input-only-no-estimator-execution', 'source_sha256': sha(data),
                'variant_sha256': sha(variant), 'modified_field': KEY, 'original_value': 7, 'variant_value': 15,
                'original_maximum_attempts': 8, 'variant_maximum_attempts': 16,
                'inclusive_loop': 'it starts0; outer and inner it<=config.vio_max_iterations; accepted/rejected incrementit',
                'all_other_config_bytes_unchanged': variant.replace(b'"config.vio_max_iterations": 15', b'"config.vio_max_iterations": 7') == data,
                'convergence_criteria_changed': False, 'provider_gates_changed': False,
                'module_sha256': '922423750adee6b97331ce0b2d20914435a33ccd12cd0d63d0a36c34b001755f',
                'physical_accuracy': None, 'live_qualification': False}
    if not evidence['all_other_config_bytes_unchanged']:
        raise ValueError('byte-diff-guard')
    (target/'preparation.json').write_text(json.dumps(evidence, indent=2)+'\n')
    return evidence


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--original', default='/workspace/scratch/basalt-runtime-external/source/data/tumvi_512_config.json')
    parser.add_argument('--output', required=True)
    args = parser.parse_args()
    print(json.dumps(prepare(args.original, args.output)))
