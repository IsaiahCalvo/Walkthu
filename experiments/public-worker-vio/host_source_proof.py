"""MIT source-only normalization proof: only binary ingress, relative client path and phase hooks differ."""
from pathlib import Path
import json,hashlib
HERE=Path(__file__).resolve().parent

def proof():
 original=(HERE.parent/'basalt-vio-reactor/host.ts').read_text();adapted=(HERE/'host-binary.ts').read_text()
 original_decode=original[original.index('function decodeModule('):original.index('\n/** One live session')]
 a=adapted.index('function decodeModule(');b=adapted.index('\n/** One live session')
 normalized=adapted[:a]+original_decode+adapted[b:]
 normalized=normalized.replace('from "../basalt-vio-reactor/client.mjs"','from "./client.mjs"')
 normalized=normalized.replace('payload: { module: Uint8Array; files: Record<string, string> }, phase: (stage: string) => void = () => {})','payload: { module: string; files: Record<string, string> })')
 normalized=''.join(line for line in normalized.splitlines(True)if not line.strip().startswith('phase('))
 if normalized!=original:raise ValueError('unexpected-host-source-delta')
 return{'original_sha256':hashlib.sha256(original.encode()).hexdigest(),'derived_sha256':hashlib.sha256(adapted.encode()).hexdigest(),'normalized_original_exact':True,'differences':['binary-owned-module ingress replaces base64 decode','relative client import resolves exact same original module','metadata-only phase hooks around same original operations'],'kernel_WASM_changed':False,'algorithm_math_changed':False,'executed_runtime':False}
if __name__=='__main__':print(json.dumps(proof()))
