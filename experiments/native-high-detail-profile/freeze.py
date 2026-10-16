"""MIT. Small source/cache metadata binding, never compiles/executes SDK or modules."""
from pathlib import Path
import ast,hashlib,json
H=Path(__file__).resolve().parent;R=H.parents[1]
def pin(p):
 p=Path(p);return {'path':str(p),'realpath':str(p.resolve()),'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
def main():
 old=json.loads((R/'experiments/original-flow-packaged-replay/grid32/plan.json').read_text());candidate=json.loads((H/'candidate-plan.json').read_text())
 cpp=candidate['compileCommands'][1]['argv'];link=candidate['compileCommands'][2]['argv'];common=cpp[:cpp.index('-MD')];preflight=common+['-M','-MF','@OUTPUT@/frontend-preflight.d',str(H/'frontend.cpp')]
 owned=[pin(p)for p in sorted(H.iterdir())if p.is_file()and p.name not in ['build-plan.json','source-freeze.json']]
 copied={**old,'schema':'walkthu-high-detail-wrapper-build-plan/v1','executionTree':str(R),'status':'source-frozen-build-UNRUN','sourcePins':old['sourcePins']+owned+[pin(R/'experiments/original-flow-packaged-replay/grid32/child_usage.py')],'commands':[old['commands'][0],{'name':'preprocess-high-detail-actual-headers','argv':preflight,'capSeconds':45},{'name':'new-high-detail-wrapper','argv':cpp,'capSeconds':360},{'name':'link-original-scalar-fast-grid-config','argv':link,'capSeconds':60},old['commands'][3]],'reuseOriginalFrontendObject':False,'newWrapperRecompileRequired':True,'compileWholeSeconds':600,'sharedCommandAllowanceSeconds':570,'engineeringCompilerAndHelperPhysicalBytes':1610612736,'otherNodeEngineeringForecastBytes':1342177280,'rootMetadataForecastBytes':134217728,'overlayReserveBytes':134217728,'futurePublicSelection':{'nominal':201,'prefix':101,'empty':1,'frozen':2},'frontendGrid':40,'maximumResolution':[480,480],'maximumPixels':230400,'capacityProtocol':'walkthu-basalt-wasi-high-detail-frontend-v1','oldFd775AndGrid32DefaultsUnchanged':True,'newActualShimPins':old['newActualShimPins'],'compileActualDependencyPreflightRequired':True,'compilePreflightDoesNotAdmitUnknownNonSDKHashAlias':True,'sourceEquationChanges':False,'GTRead':False,'buildOrAssetsExecuted':False}
 # Each actual path and realpath is retained, not inferred from equal bytes in another namespace.
 actual=json.loads(Path(old['actualPreprocessorClosure']['path']).read_text())
 copied['headerAuthority']={'source':old['actualPreprocessorClosure'],'paths':len(actual['dependencies']),'realpaths':len({p['realpath']for p in actual['dependencies']}),'newHeaderMustBeExplicitlyPinnedBeforeCompile':True}
 for p in H.glob('*.py'):ast.parse(p.read_text())
 (H/'build-plan.json').write_text(json.dumps(copied,indent=2)+'\n');(H/'source-freeze.json').write_text(json.dumps({'protocol':'walkthu-high-detail-source-freeze/v1','sources':owned,'buildPlan':pin(H/'build-plan.json'),'runtimeUnbuiltArtifactSha256':None,'sourceOnlyNoCompiledClosureClaim':True},indent=2)+'\n');print('buildPlan',pin(H/'build-plan.json')['sha256'],'sourceFreeze',pin(H/'source-freeze.json')['sha256'])
if __name__=='__main__':main()
