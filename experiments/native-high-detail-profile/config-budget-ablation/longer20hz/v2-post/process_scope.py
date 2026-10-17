"""MIT. Research-local ownership metadata; never assume a children-file census works."""
from pathlib import Path
import os, signal

class OwnershipUnknown(RuntimeError):pass

def record(proc,pid):
 text=(proc/str(pid)/'stat').read_text();fields=text.rsplit(')',1)[1].split()
 if len(fields)<22:raise OwnershipUnknown('incomplete-process-stat')
 return {'pid':pid,'ppid':int(fields[1]),'start':int(fields[19]),'rssPages':int(fields[21])}

def census(root,known,proc=Path('/proc'),page_size=None):
 """Full PPID census is independent of optional per-task children support.

 PID/start identities observed in a prior owned closure are retained, allowing
 an adopted descendant to stay owned. PID reuse never inherits ownership.
 Vanished processes are normal census races; other unreadable metadata fails.
 This sampled RSS sum is not an allocation quota or historical peak.
 """
 proc=Path(proc);page_size=page_size or os.sysconf('SC_PAGE_SIZE');rows={};vanished=0
 try:entries=list(proc.iterdir())
 except OSError as e:raise OwnershipUnknown('proc-directory-unreadable')from e
 for entry in entries:
  if not entry.name.isdecimal():continue
  pid=int(entry.name)
  try:rows[pid]=record(proc,pid)
  except (FileNotFoundError,ProcessLookupError):vanished+=1
  except (OSError,ValueError,IndexError,OwnershipUnknown)as e:raise OwnershipUnknown('proc-stat-incomplete')from e
 rootrow=rows.get(root)
 if not rootrow or root in known and known[root]!=rootrow['start']:raise OwnershipUnknown('root-identity-missing-or-reused')
 owned={root}|{pid for pid,start in known.items()if pid in rows and rows[pid]['start']==start}
 while True:
  following=owned|{pid for pid,row in rows.items()if row['ppid']in owned}
  if following==owned:break
  owned=following
 for pid in owned:known[pid]=rows[pid]['start']
 if any(rows[pid]['rssPages']<0 for pid in owned):raise OwnershipUnknown('negative-rss-pages')
 # This interface is diagnostic ONLY. The independent PPID scan always runs.
 interface='available-not-used-for-census'
 try:(proc/str(root)/'task'/str(root)/'children').read_text()
 except (FileNotFoundError,ProcessLookupError):interface='unsupported-or-vanished-not-used-for-census'
 except OSError:interface='unreadable-not-used-for-census'
 return {'bytes':sum(rows[pid]['rssPages']*page_size for pid in owned),'ownedProcessCount':len(owned),'scannedProcessCount':len(rows),'vanishedDuringScan':vanished,'method':'independent-full-proc-stat-PPID-closure-and-retained-start-identities','childrenInterface':interface,'sampleNotQuotaOrHistoricalPeak':True}

def groups(launched,killpg=os.killpg):
 proofs=[]
 for pg in launched:
  try:killpg(pg,0);absent=False;error=None
  except ProcessLookupError:absent=True;error=None
  except OSError as e:absent=None;error=type(e).__name__
  proofs.append({'pg':pg,'absent':absent,'error':error})
 return {'launchedCount':len(launched),'proofs':proofs,'allGroupsAbsent':all(x['absent']is True for x in proofs)if proofs else None,'noGroupsLaunched':not launched}

def groups_safe(proof):
 return proof['noGroupsLaunched']or proof['allGroupsAbsent']is True
