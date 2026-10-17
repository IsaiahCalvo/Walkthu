"""MIT. Freeze exact postguest evidence refs; no reference/GT or estimator input."""
import argparse,hashlib,json,sys,uuid
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from level1 import read,need
from prepare import pin
HERE=Path(__file__).resolve().parent
REFS={'guest_plan','apk','guest_api','guest_receipt','guest_outer','guest_tool','build_plan','build_receipt','inspection','smoke_case','instrumentation','private_journal','logcat'}


def main():
    q=argparse.ArgumentParser(description=__doc__)
    for n in ('binding','binding-sha256','output'):q.add_argument('--'+n,required=True)
    a=q.parse_args();b={**pin(a.binding),'sha256':a.binding_sha256};binding=read(b)
    need(set(binding)==REFS|{'schema'}and binding['schema']=='walkthu-V2-Service-publication-evidence/v1','exact-external-root-evidence-no-extra-data')
    # This step hashes only the supplied exact known evidence. The actual publisher
    # rechecks whole/tool/source/cleanup and independently parses the private journal.
    for name in REFS:
        wanted=binding[name];need(pin(wanted['path'])==wanted,'actual-sealed-publication-evidence')
    sources=[HERE/n for n in ('publish.py','journal_audit.py','service_parser.py','collector.py')]+[HERE.parent/n for n in ('level1.py','prepare.py')]
    p={'schema':'walkthu-V2-Service-publication-plan/v1',**{k:binding[k]for k in REFS},
        'source_pins':{str(x):pin(x)for x in sources},
        'output':'/workspace/scratch/native-basalt-v2-service-smoke-external/proof-'+uuid.uuid4().hex}
    with Path(a.output).open('x')as f:f.write(json.dumps(p,indent=2)+'\n')
    print(json.dumps({'status':'frozen-postguest-plan-not-proof','plan':pin(a.output),'publisher_whole_s':60,'publisher_checked_s':55}))


if __name__=='__main__':main()
