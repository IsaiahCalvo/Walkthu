"""Source-only bounded acquisition; never imports inspected packages or executes sources."""
import hashlib
import json
from pathlib import Path
import sys
import urllib.error
import urllib.request

HERE = Path(__file__).resolve().parent
ROOT = Path('/workspace/scratch/go-webview-vio-bridge-external/sources')
LEDGER = HERE / 'acquisition.json'
MAX_REQUESTS, MAX_TOTAL, MAX_BODY = 12, 2097152, 262144
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None

def main():
    name, url = sys.argv[1:]
    if not name.replace('-', '').replace('.', '').replace('_', '').isalnum():
        raise ValueError('unsafe-name')
    if not (url.startswith('https://raw.githubusercontent.com/expo/expo/') or
            url.startswith('https://api.github.com/repos/expo/expo/contents/') or
            url.startswith('https://developer.apple.com/tutorials/data/documentation/webkit/')):
        raise ValueError('not-primary-allowlist')
    ledger = json.loads(LEDGER.read_text()) if LEDGER.exists() else {'policy': 'protocol.md', 'attempts': []}
    attempts = ledger['attempts']
    used = sum(x['bytes'] for x in attempts)
    if len(attempts) >= MAX_REQUESTS or used >= MAX_TOTAL or any(x.get('accounting_unknown') for x in attempts):
        raise RuntimeError('acquisition-budget-or-accounting')
    ROOT.mkdir(parents=True, exist_ok=True)
    path = ROOT / name
    if path.exists():
        raise FileExistsError(path)
    item = {'name': name, 'url': url, 'status': 'pending', 'bytes': 0, 'path': str(path)}
    attempts.append(item)
    LEDGER.write_text(json.dumps(ledger, indent=2) + '\n')
    cap = min(MAX_BODY, MAX_TOTAL - used)
    body = bytearray()
    try:
        opener = urllib.request.build_opener(NoRedirect())
        try:
            response = opener.open(urllib.request.Request(url, headers={'User-Agent': 'Walkthu-source-audit', 'Accept': 'application/json'}), timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            item['status'] = response.code
            while len(body) < cap:
                block = response.read(min(16384, cap - len(body)))
                if not block:
                    break
                body.extend(block)
            if len(body) == cap:
                item['failure'] = 'response-cap-reached-no-further-transfer'
                # Never read cap+1: actual downloaded bytes remain bounded.
        path.write_bytes(body)
        item.update(bytes=len(body), sha256=hashlib.sha256(body).hexdigest())
    except Exception as error:
        item.update(bytes=len(body), failure=type(error).__name__, accounting_unknown=True)
        path.write_bytes(body)
        raise
    finally:
        LEDGER.write_text(json.dumps(ledger, indent=2) + '\n')
    print(json.dumps(item))
    if item.get('failure') or item['status'] != 200:
        raise SystemExit(1)

if __name__ == '__main__':
    main()
