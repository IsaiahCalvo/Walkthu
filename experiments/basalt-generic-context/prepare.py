"""MIT. Source-only generic wrapper derivation; never builds or runs an estimator."""
import argparse
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
PORT = Path('/tmp/walkthu-basalt-solver-health-external/continuity-prepared-final-v1')
HOST = Path('/tmp/walkthu-basalt-frontend-pipeline-external/lifecycle-build-c81d530c-8814-41d6-a4a9-15f65312b179/host-binary.js')
HOST_SHA = '6f1266508f57aac423653d6fb480d481918604ef2893d383202064d8b9d5354a'
PINS = {
    'reactor.cpp': '4de3bb35710c65af284728b9f25164a5a008cefb48a99fef3c3f3fccff2a84e7',
    'residual_integration.h': 'c99e77dbdd9d3c58a5d98c01723c66ef615d65ef72e3f1119f726fc71fb3cefc',
    'sqrt_keypoint_vio.cpp': '529a37e56f3228fbe724a5a7332c13be0bc6f575b9936ab2616e1d62bd995917',
    'continuity_collector.h': 'ffb3925d3b876a5b52bb3e2d97500d53efd4c9cf362b9e9fc67cbe99a2712f30',
}


def derive(reactor, residual):
    changes = []
    def replace(name, text, old, new):
        if text.count(old) != 1:
            raise ValueError('exact-unique-anchor:' + name)
        changes.append((name, old, new))
        return text.replace(old, new)
    r = reactor
    r = replace('header', r, '#include "continuity_collector.h"', '#include "continuity_collector.h"\n#include "generic_context.h"')
    r = replace('session-context', r, '  Json scope;', '  Json scope;\n  Json genericContext;')
    r = replace('one-engine-instance', r, '    require(!current && usedWorlds.size() < 64 && nextHandle <= 2147483647, "fresh-session-cap");',
                '    require(!current && usedWorlds.empty() && nextHandle == 1, "generic-requires-fresh-module-instance");')
    r = replace('pre-model-load', r, '    #ifdef WALKTHU_NATIVE_HARNESS', '    session->genericContext = walkthu_generic::load(parse, session->scope);\n    #ifdef WALKTHU_NATIVE_HARNESS')
    old = '''      Json{{"calibration_sha256",WALKTHU_GEOMETRIC_CALIBRATION_SHA256},
           {"config_sha256",WALKTHU_GEOMETRIC_CONFIG_SHA256},
           {"image_processing_identity",WALKTHU_GEOMETRIC_IMAGE_PROCESSING_IDENTITY}});'''
    r = replace('registration-model', r, old, '      walkthu_generic::model(current->genericContext));')
    r = replace('creation-echo', r,
                '    return reply("created", 0, Json{{"handle", current->handle}, {"continuity_registration",continuity_registration}});',
                '    return reply("created", 0, Json{{"handle", current->handle}, {"continuity_registration",continuity_registration}, {"generic_context",current->genericContext}});')
    r = replace('residual-context', r,
                '      current->scope.at("frame_epoch").get<std::string>(), current->handle);',
                '''      walkthu_geometric::Context{current->genericContext.at("calibration_sha256").get<std::string>(),
        current->genericContext.at("config_sha256").get<std::string>(),
        current->scope.at("frame_epoch").get<std::string>()+":"+std::to_string(current->handle),
        current->genericContext.at("image_processing_identity").get<std::string>()});
  value["generic_context"] = current->genericContext;''')
    h = residual
    start = h.index('// A fresh artifact build may supply')
    end = h.index('namespace walkthu_geometric {')
    h = replace('remove-fixed-model-macros', h, h[start:end], '// Generic context v1: no fixed public-data model macros.\n')
    h = replace('explicit-context-argument', h,
                '                               const std::string& frame_epoch,uint32_t handle) noexcept {',
                '                               const Context& context) noexcept {')
    h = replace('remove-fixed-context', h, '''    Context context{WALKTHU_GEOMETRIC_CALIBRATION_SHA256,WALKTHU_GEOMETRIC_CONFIG_SHA256,
      frame_epoch+":"+std::to_string(handle),WALKTHU_GEOMETRIC_IMAGE_PROCESSING_IDENTITY};
''', '    // Model identity is supplied by the already-owned engine context.\n')
    # Reversing every exact edit restores both entire inputs, including all
    # numerical calls, source callbacks, equality hooks and collector behavior.
    originals = {'reactor': r, 'residual': h}
    for name, old, new in reversed(changes):
        target = 'residual' if name in {'remove-fixed-model-macros','explicit-context-argument','remove-fixed-context'} else 'reactor'
        if originals[target].count(new) != 1:
            raise ValueError('nonunique-reversal:' + name)
        originals[target] = originals[target].replace(new, old, 1)
    # Also reconstruct forward using only the recorded changes, no rewriting.
    forward = {'reactor': reactor, 'residual': residual}
    for name, old, new in changes:
        target = 'residual' if name in {'remove-fixed-model-macros','explicit-context-argument','remove-fixed-context'} else 'reactor'
        if forward[target].count(old) != 1:
            raise ValueError('nonunique-forward:' + name)
        forward[target] = forward[target].replace(old, new, 1)
    if forward != {'reactor': r, 'residual': h} or originals != {'reactor':reactor,'residual':residual}:
        raise ValueError('whole-source-transform-proof')
    return r, h, changes


def derive_host(original):
    host = original
    host_changes = [
        ('  var ALLOWED = ["calibration.json", "config.json"];',
         '  var ALLOWED = ["calibration.json", "config.json", "generic-context.json"];'),
        ('Object.keys(files).length !== 2 || ALLOWED.some',
         'Object.keys(files).length !== 3 || ALLOWED.some'),
        ('      checkedSize(bytes.byteLength);\n      total += bytes.byteLength;',
         '      checkedSize(bytes.byteLength);\n      if (name === "generic-context.json") checkedSize(bytes.byteLength, 8192);\n      total += bytes.byteLength;'),
    ]
    for old, new in host_changes:
        if host.count(old) != 1:
            raise ValueError('exact-host-anchor')
        host = host.replace(old,new)
    stripped_host = host
    for old, new in reversed(host_changes):
        if stripped_host.count(new) != 1:
            raise ValueError('host-strip-anchor')
        stripped_host = stripped_host.replace(new,old)
    if stripped_host != original:
        raise ValueError('whole-host-strip-proof')
    return host, host_changes


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    source = {}
    for name, digest in PINS.items():
        data = (PORT / name).read_bytes()
        if hashlib.sha256(data).hexdigest() != digest:
            raise ValueError('input-source-drift:' + name)
        source[name] = data.decode()
    reactor, residual, changes = derive(source['reactor.cpp'], source['residual_integration.h'])
    host_raw = HOST.read_bytes()
    if hashlib.sha256(host_raw).hexdigest() != HOST_SHA:
        raise ValueError('pinned-host-drift')
    host, host_changes = derive_host(host_raw.decode())
    args.output.mkdir(parents=True, exist_ok=False)
    for name, text in [('reactor.cpp', reactor), ('residual_integration.h', residual)]:
        (args.output / name).write_text(text)
    (args.output / 'generic_context.h').write_bytes((HERE / 'generic_context.h').read_bytes())
    (args.output / 'host-binary.js').write_text(host)
    # Do not duplicate large source/dependency trees: artifact builder must admit
    # the exact pinned existing estimator/bridge inputs independently later.
    proof = {
        'schema': 'basalt-generic-context-source-derivation-v1',
        'status': 'source-prepared-not-compiled', 'ready': False,
        'original_inputs': PINS, 'estimator_source_modified': False,
        'collector_or_snapshot_modified': False, 'numerical_equations_modified': False,
        'wrapper_exact_after_reversing_declared_replacements': True,
        'residual_exact_after_reversing_declared_replacements': True,
        'replacements': [{'name':name,'old':old,'new':new} for name,old,new in changes],
        'host_original_sha256':HOST_SHA, 'host_exact_after_reversing_three_file_admission_changes':True,
        'host_changes':[{'old':old,'new':new} for old,new in host_changes],
        'prepared': {p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in args.output.iterdir()},
        'trust_boundary': 'owned-worker-hashes-files-before-immutable-WASI-instantiation; C++-does-not-hash-files',
    }
    (args.output / 'source-proof.json').write_text(json.dumps(proof, indent=2) + '\n')


if __name__ == '__main__':
    main()
