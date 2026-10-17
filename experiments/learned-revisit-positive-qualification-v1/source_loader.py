"""MIT. Import exact existing source bodies; never opens sensor/reference files."""
import hashlib
from pathlib import Path
import sys
import types

LABEL_SHA = 'cbff5580e6257ab4256bbf426702cfbb75d816c38539050dde42dde650a991ad'
GUARD_SHA = 'a5f37f4bcbbfe5accadbc5720d4c6678dad289cd8aca30a68f147803a106a82b'


def load_source(path, digest, name):
    path = Path(path)
    if path.is_symlink() or not path.is_file() or path.stat().st_size > 64*1024:
        raise ValueError('small-exact-existing-source')
    body = path.read_bytes()
    if hashlib.sha256(body).hexdigest() != digest:
        raise ValueError('existing-source-definition-changed')
    module = types.ModuleType(name); module.__file__ = str(path)
    sys.modules[name] = module
    try:
        exec(compile(body, str(path), 'exec'), module.__dict__)
    except BaseException:
        sys.modules.pop(name, None)
        raise
    return module
