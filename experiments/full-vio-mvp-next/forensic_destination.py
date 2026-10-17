"""MIT. NEW tmp forensic destination, full-copy admission and both filesystem floors."""
import pathlib,re
MIB=1024**2
FULL_TMP_FORECAST=660180992+256*MIB+64*MIB+512*MIB

def new_tmp_destination(value):
    p=pathlib.Path(value)
    if not p.is_absolute()or p.parent!=pathlib.Path('/tmp')or not re.fullmatch(r'walkthu-full-vio-guest-forensics-[0-9a-f]{32}',p.name):
        raise ValueError('fixed-NEW-tmp-forensic-prefix')
    if p.resolve()!=p or p.exists()or p.is_symlink():
        raise ValueError('fresh-canonical-forensic-destination')
    return p

def require_full_forecast(tmp_free_bytes,workspace_free_bytes):
    if type(tmp_free_bytes)is not int or type(workspace_free_bytes)is not int or tmp_free_bytes<FULL_TMP_FORECAST or workspace_free_bytes<128*MIB:
        raise ValueError('full-tmp-copy-growth-logs512floor-and-workspace128floor-required')
    return {'tmp_required_bytes':FULL_TMP_FORECAST,'workspace_floor_bytes':128*MIB,'full_copy_preserved':True}
