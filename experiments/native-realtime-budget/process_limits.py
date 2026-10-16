# SPDX-License-Identifier: MIT
import resource
FILE_CAP_BYTES=16*1024**2

def apply_child_limits(file_cap_bytes):
    if file_cap_bytes != FILE_CAP_BYTES:
        raise ValueError('explicit-declared16MiB-file-cap-required')
    resource.setrlimit(resource.RLIMIT_CORE,(0,0))
    resource.setrlimit(resource.RLIMIT_FSIZE,(file_cap_bytes,file_cap_bytes))
