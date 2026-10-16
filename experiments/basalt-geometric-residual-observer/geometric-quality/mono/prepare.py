"""MIT. Compose two reviewed reversible reactor-only changes; no estimator edits."""
import hashlib
import importlib.util
import json
from pathlib import Path

HERE=Path(__file__).resolve().parent
OBSERVER=HERE.parents[1]
BASE=Path('/workspace/scratch/basalt-incremental-support-external/port/reactor.cpp')
LIFECYCLE=Path('/workspace/scratch/indoor-go-webview-vio-bridge/experiments/basalt-frontend-pipeline/lifecycle/prepare.py')
PINS={str(BASE):'1930fe7264aa6daf22fcd68ab4330b9bf903a8dfeb6138b7a729487a7c5bc12f',
      str(LIFECYCLE):'99f43ba4c68ac888f02d81f08932aeda869ae242bf0a9d8dfd0b24b75a482af1',
      str(OBSERVER/'prepare.py'):'b651fd9bc59f4e2897d1391232e99d8223a1f23e38ccd9c757d0bf4af6344f77'}

def sha(path):return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def verified_import(path,name):
    path=Path(path)
    raw=path.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=PINS[str(path)]:raise ValueError('source-transform-pin')
    # Execute exactly the verified bytes, not a second mutable-path read.
    import types
    module=types.ModuleType(name);module.__file__=str(path)
    exec(compile(raw,str(path),'exec'),module.__dict__)
    return module

def compose():
    raw=BASE.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=PINS[str(BASE)]:raise ValueError('original-reactor-pin')
    observed=verified_import(OBSERVER/'prepare.py','residual_additions')
    lifecycle=verified_import(LIFECYCLE,'lifecycle_additions')
    original=raw.decode()
    first=observed.apply_additions(lifecycle.reactor(original),observed.reactor_additions())
    second=lifecycle.reactor(observed.apply_additions(original,observed.reactor_additions()))
    if first!=second:raise ValueError('independent-patches-do-not-commute')
    stripped=first
    for before,after in reversed(observed.reactor_additions()):
        if stripped.count(after)!=1:raise ValueError('nonunique-observer-removal')
        stripped=stripped.replace(after,before,1)
    if stripped!=lifecycle.reactor(original):raise ValueError('lifecycle-source-not-reconstructed')
    return first,{'original_reactor_sha256':PINS[str(BASE)],'lifecycle_transform_sha256':PINS[str(LIFECYCLE)],
        'observer_transform_sha256':PINS[str(OBSERVER/'prepare.py')],
        'derived_reactor_sha256':hashlib.sha256(first.encode()).hexdigest(),
        'patches_commute_exactly':True,'lifecycle_source_reconstructs_exactly':True,
        'estimator_numerical_bodies_changed':False,'strict_provider_positive_gates_changed':False,
        'support_lifecycle_contract':'strict-leaf-eligible-sticky-v1'}

def prepare(output):
    output=Path(output)
    if output.exists() or any(p.is_symlink() or (p/'.git').exists() for p in (output,*output.parents)):
        raise ValueError('fresh external port required')
    text,receipt=compose();output.mkdir(parents=True)
    (output/'reactor.cpp').write_text(text)
    (output/'preparation.json').write_text(json.dumps(receipt,indent=2)+'\n')
    return receipt
