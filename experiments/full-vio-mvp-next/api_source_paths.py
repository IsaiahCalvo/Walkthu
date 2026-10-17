"""MIT. Explicit identical-byte API source path transition; no runtime authority."""
import hashlib,pathlib

def rebind_tested_sources(tested,old_root,current_root,expected_count):
    old_root,current_root=pathlib.Path(old_root),pathlib.Path(current_root)
    if not old_root.is_absolute()or not current_root.is_absolute()or current_root.resolve()!=current_root:
        raise ValueError('fixed-canonical-source-roots-required')
    if type(tested)is not dict or len(tested)!=expected_count or expected_count<1:
        raise ValueError('exact-tested-source-count-required')
    mapped,transitions={},[]
    for old,value in sorted(tested.items()):
        path=pathlib.Path(old)
        if str(path)!=old or '..'in path.parts or not path.is_relative_to(old_root):
            raise ValueError('foreign-or-noncanonical-API-source-path')
        relative=path.relative_to(old_root)
        if not relative.parts or type(value)is not dict or set(value)!={'realpath','bytes','sha256'}or value['realpath']!=old:
            raise ValueError('exact-original-API-source-metadata')
        current=current_root/relative
        if current.resolve(strict=True)!=current or not current.is_file()or not 0<=value['bytes']<=65536:
            raise ValueError('current-source-alias-type-or-bound')
        raw=current.read_bytes();digest=hashlib.sha256(raw).hexdigest()
        if len(raw)!=value['bytes']or digest!=value['sha256']:
            raise ValueError('current-source-must-equal-actual-API-tested-bytes')
        if str(current)in mapped:raise ValueError('source-transition-collision')
        mapped[str(current)]={'realpath':str(current),'bytes':len(raw),'sha256':digest}
        transitions.append({'original_tested_path':old,'current_source_path':str(current),'relative_path':str(relative),
            'bytes':len(raw),'sha256':digest,'same_source_bytes':True})
    return mapped,transitions
