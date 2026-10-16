"""MIT. Selected shared-cgroup metadata; no process identities or isolated attribution."""
from pathlib import Path
PROJECTED_RUNTIME_BYTES=2304*1024**2 # WASM2x512 +Chrome2x256 +Node256 +other512 MiB.
ANON_LIMIT=15*1024**3
def snapshot(root=Path('/sys/fs/cgroup')):
 result={}
 for name in ['memory.max','memory.current','memory.events','memory.stat','cpu.max']:
  p=root/name
  if not p.is_file():raise ValueError('cgroup-resource-metadata-unavailable')
  text=p.read_text().strip()
  result[name]={k:int(v)for k,v in (line.split()for line in text.splitlines())}if name in ['memory.events','memory.stat']else text
 return result
def accounted(value):
 fields=value['memory.stat']
 if any(type(fields.get(k))is not int or fields[k]<0 for k in ['anon','shmem','kernel']):raise ValueError('known-anon-shmem-kernel-required')
 return sum(fields[k]for k in ['anon','shmem','kernel'])
def admit(value):
 maximum=value['memory.max'];current=value['memory.current']
 if not maximum.isdecimal()or not current.isdecimal()or int(maximum)<16*1024**3:raise ValueError('known16GiB-cgroup-required')
 no_new_oom(value,value)
 used=accounted(value)
 if used+PROJECTED_RUNTIME_BYTES>ANON_LIMIT:raise ValueError('conservative-anon-shmem-kernel-admission')
 return {'currentMemoryHeadroomBytes':int(maximum)-int(current),'accountedAnonShmemKernelBytes':used,'projectedRuntimeBytes':PROJECTED_RUNTIME_BYTES,'runtimeAnonLimitBytes':ANON_LIMIT,'chromeJsHeapPerIsolateMiB':256,'chromeIsolates':2,'nodeJsHeapMiB':256,'WasmMemoryCapsMiB':[512,512],'otherProcessAllowanceMiB':512,'scope':'shared cgroup; file cache excluded; kernel fully included; no reservation/OS quota or isolated cause claim'}
def watch_guard(before,current):
 no_new_oom(before,current)
 if accounted(current)>ANON_LIMIT:raise ValueError('shared-anon-shmem-kernel-limit')
 return True
def no_new_oom(before,after):
 for k in ['oom','oom_kill','oom_group_kill']:
  a=before['memory.events'].get(k);b=after['memory.events'].get(k)
  if type(a)is not int or type(b)is not int or a<0 or b<0 or b<a or b!=a:raise ValueError('shared-cgroup-new-or-unknown-OOM')
 return True
