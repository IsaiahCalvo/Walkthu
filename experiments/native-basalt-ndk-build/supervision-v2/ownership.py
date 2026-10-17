"""MIT. Observe descendants across process groups; keep PID/start identities."""
from pathlib import Path
import os

def parse_stat(pid,body):
    fields=body.rsplit(') ',1)[1].split()
    return {'pid':int(pid),'ppid':int(fields[1]),'pgid':int(fields[2]),
            'state':fields[0],'start_ticks':int(fields[19])}

def table_from_proc():
    table={}
    for path in Path('/proc').iterdir():
        if not path.name.isdecimal():continue
        try:row=parse_stat(path.name,(path/'stat').read_text())
        except (OSError,ValueError,IndexError):continue
        table[row['pid']]=row
    return table

class OwnershipLedger:
    def __init__(self,root_pid,root_start_ticks,capacity=4096):
        self.root=(root_pid,root_start_ticks)
        self.capacity=capacity
        self.observed=set()
        self.failed=False

    def update(self,table):
        if self.failed:raise RuntimeError('ownership-ledger-already-failed')
        root=table.get(self.root[0])
        if root is None or root['start_ticks']!=self.root[1]:
            self.failed=True;raise RuntimeError('ownership-root-identity-unavailable')
        # Remember live identities even after adoption or a parent/PG change.
        owned={pid for pid,start in self.observed
               if pid in table and table[pid]['start_ticks']==start}
        owned.add(self.root[0])
        while True:
            found={pid for pid,row in table.items()if row['ppid']in owned}
            if found<=owned:break
            owned.update(found)
        current=[table[pid]for pid in sorted(owned)if pid!=self.root[0]]
        next_ids=self.observed|{(row['pid'],row['start_ticks'])for row in current}
        if len(next_ids)>self.capacity:
            self.failed=True;raise RuntimeError('ownership-ledger-capacity')
        self.observed=next_ids
        return current

class ProcOwnership:
    def __init__(self):
        pid=os.getpid();root=parse_stat(pid,Path('/proc/self/stat').read_text())
        self.ledger=OwnershipLedger(pid,root['start_ticks'])

    def snapshot(self):
        return self.ledger.update(table_from_proc())
