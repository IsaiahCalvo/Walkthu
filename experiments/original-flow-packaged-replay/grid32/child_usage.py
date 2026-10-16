"""MIT. Linux direct-child wait4 usage, not aggregate memory or reservation evidence."""
import math,os,signal,sys,time

def observe(process):
 if sys.platform!='linux':raise ValueError('Linux-wait4-unit-contract-required')
 cached=getattr(process,'_walkthu_wait4_usage',None)
 if cached is not None:return cached
 pid,status,usage=os.wait4(process.pid,os.WNOHANG)
 if not pid:return None
 if pid!=process.pid:raise ValueError('unexpected-wait4-owned-child')
 process.returncode=os.waitstatus_to_exitcode(status)
 result={'status':'observed','exitCode':process.returncode,'ru_maxrss':int(usage.ru_maxrss),'ru_maxrss_units':'Linux KiB','ru_utime_seconds':usage.ru_utime,'ru_stime_seconds':usage.ru_stime,'ru_minflt':usage.ru_minflt,'ru_majflt':usage.ru_majflt,'scope':'kernel direct-child wait4 rusage as reported; not simultaneous process-tree sum/cgroup/virtual-address peak'}
 if result['ru_maxrss']<0 or any(not math.isfinite(result[k])or result[k]<0 for k in ['ru_utime_seconds','ru_stime_seconds']):raise ValueError('invalid-wait4-rusage')
 process._walkthu_wait4_usage=result
 return result

def wait_until(process,deadline):
 if not math.isfinite(deadline):raise ValueError('known-command-deadline')
 while True:
  value=observe(process)
  # Retain usage even if a delayed observer missed the declared wall deadline.
  if time.monotonic()>=deadline:raise TimeoutError('owned-child-command-deadline')
  if value is not None:return value
  time.sleep(min(.02,max(0,deadline-time.monotonic())))

def finish_for_usage(process):
 if process is None:return{'status':'not-spawned'}
 cached=getattr(process,'_walkthu_wait4_usage',None)
 if cached is not None:return cached
 def kill(sig):
  try:os.killpg(process.pid,sig)
  except ProcessLookupError:pass
 for sig,seconds in [(signal.SIGTERM,.25),(signal.SIGKILL,2)]:
  kill(sig)
  try:return wait_until(process,time.monotonic()+seconds)
  except TimeoutError:pass
  except ChildProcessError:return{'status':'unknown-already-reaped','scope':'no invented RSS value'}
 return{'status':'unknown-not-yet-reaped','scope':'terminal generic cleanup still required; no invented RSS value'}
