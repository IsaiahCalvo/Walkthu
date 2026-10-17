# SPDX-License-Identifier: MIT
# Filesystem pools only. No numerical/input/timing/ownership policy changes.
import os
from pathlib import Path

RESERVE=512*1024**2
OUTPUT_CAP=64*1024**2
TEMP_CAP=128*1024**2

def sample_tmp_pool(receipt,statvfs=None):
    fs=(statvfs or os.statvfs)('/tmp');free=fs.f_bavail*fs.f_frsize
    assert isinstance(free,int)and free>=0,'tmp-invalid-observation'
    receipt['minimum_tmp_free_bytes']=min(free,receipt.get('minimum_tmp_free_bytes',free))
    assert free>=RESERVE,'tmp512-reserve'
    return free

def sample_owned_files(receipt,out,temp,output_cap,temp_cap):
    out=Path(out);temp=Path(temp)
    assert temp.parent==out and temp.name=='owned-temp' and not temp.is_symlink(),'exact-owned-temp-required'
    assert output_cap==OUTPUT_CAP and temp_cap==TEMP_CAP,'declared-output-temp-caps'
    artifact_bytes=0;temp_bytes=0
    for file in out.rglob('*'):
        try:
            if not file.is_file():continue
            size=file.stat().st_size
        except FileNotFoundError:
            # Chromium can remove its own ephemeral files during this read-only
            # sample. The independent free-space floor still observes the pool;
            # other I/O/permission failures remain fatal. This is not a quota.
            receipt['files_disappeared_during_sample']=receipt.get('files_disappeared_during_sample',0)+1
            continue
        if temp in file.parents:temp_bytes+=size
        else:artifact_bytes+=size
    receipt['peak_artifact_bytes']=max(artifact_bytes,receipt.get('peak_artifact_bytes',0))
    receipt['peak_owned_temp_bytes']=max(temp_bytes,receipt.get('peak_owned_temp_bytes',0))
    receipt['peak_total_owned_file_bytes']=max(artifact_bytes+temp_bytes,receipt.get('peak_total_owned_file_bytes',0))
    assert artifact_bytes<=output_cap,'output-cap'
    assert temp_bytes<=temp_cap,'owned-temp-cap'
    return {'artifact_bytes':artifact_bytes,'owned_temp_bytes':temp_bytes}

def require_workspace_forecast(free,output_cap,temp_cap):
    assert output_cap==OUTPUT_CAP and temp_cap==TEMP_CAP,'declared-output-temp-caps'
    assert free>=RESERVE+output_cap+temp_cap,'workspace-reserve-plus-output-temp-forecast'
