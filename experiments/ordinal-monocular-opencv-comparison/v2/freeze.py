"""MIT. Source/receipt-metadata freeze only; imports no numerical package or data body."""
import ast,hashlib,json
from pathlib import Path
H=Path(__file__).resolve().parent
TRACK=Path('/workspace/scratch/indoor-native-gnu-raw-adapter')

def pin(path):
    path=Path(path);body=path.read_bytes()
    return {'path':str(path.resolve()),'bytes':len(body),'sha256':hashlib.sha256(body).hexdigest()}
def main():
    old=H.parent;original=TRACK/'experiments/ordinal-monocular-vo';new=TRACK/'experiments/ordinal-monocular-vo-v2'
    before=(original/'initializer.mjs').read_text();after=(new/'initializer.mjs').read_text()
    reversed_body=after.replace("'../ordinal-monocular-vo/contract.mjs'","'./contract.mjs'").replace('ordinal-monocular-eight-point-policy/v2-thin-svd','ordinal-monocular-eight-point-policy/v1').replace('walkthu-ordinal-monocular-bootstrap/v2','walkthu-ordinal-monocular-bootstrap/v1')
    if reversed_body!=before:raise ValueError('independent-initializer-reversal')
    before=(original/'initializer.test.mjs').read_text();after=(new/'initializer.test.mjs').read_text()
    if after.replace("'../ordinal-monocular-vo/fixtures.mjs'","'./fixtures.mjs'").replace("'../ordinal-monocular-vo/contract.mjs'","'./contract.mjs'")!=before:raise ValueError('independent-original-test-action-reversal')
    review={'schema':'walkthu-independent-thinU-source-review/v1','status':'no-concrete-source-blocker-found','new_source_commit':'ca89b452','source_scope_only':True,
      'old37_result':'FAILED33of37-preserved','actual42_proof':'7bacb9d6','independent_sameA_proof':['fc95266b','ed147aa6'],
      'initializer_exact_reversal_verified':True,'original_test_actions_exact_reversal_verified':True,'identity_reversal_only':['contract import','policy protocol','bootstrap protocol'],
      'arithmetic_threshold_unchanged':1e-4,'thinU':'columns0..min(rows,cols)-1 with correct active rowstride','allV_columns_validated':True,'full_rows_by_cols_reconstruction_validated':True,
      'square_callers_keep_full_U':True,'wide_8x9_U8_V9_right_nullspace_preserved':True,'unused_tall_complement_explicitly_unqualified':True,
      'limits':['source/callsite review plus actual SAMEA38x9; not full-scene or physical proof','source review executes no solver or controls','comparison still requires actual14 controls and separately leased10-case scene run'],
      'pins':[pin(original/'linalg.mjs'),pin(new/'linalg.mjs'),pin(original/'initializer.mjs'),pin(new/'initializer.mjs'),pin(original/'initializer.test.mjs'),pin(new/'initializer.test.mjs'),pin(new/'linalg.test.mjs')]}
    (H/'thinU-source-review.json').write_text(json.dumps(review,indent=2)+'\n')
    plan=json.loads((old/'plan.json').read_bytes())
    plan.update(schema='walkthu-ordinal-thin8point-opencv5point-scene-comparison-plan/v2',status='SOURCE-REBOUND-ACTUAL42-AND-SAMEA-COMPARISON-UNRUN',algorithmCommit='ca89b452',solverRoot=str(new),
      expectedPortablePolicy='ordinal-monocular-eight-point-policy/v2-thin-svd',bootstrapPrerequisiteStatus='ACTUAL42-PASS-plus-independent-SAMEA; scene comparisonUNRUN',
      requiredActualBootstrapControls=42,requiredOriginalControlsPlanSHA256='4483fa638c4a426955048502ad4feaafaa6e934eadb366d755bc24902d8b1d90',
      prerequisiteManifest=pin(H/'prerequisites.json'),historicalBlockedPlan=pin(old/'plan.json'))
    plan['ordinalSources'] += [pin(p)for p in sorted(new.iterdir())if p.is_file()]
    plan['sources']=[pin(p)for p in sorted(H.iterdir())if p.is_file()and p.name not in('plan.json','source-publication.json')]
    plan['ownershipObserverPlan']=pin(TRACK/'experiments/ordinal-monocular-vo-v2-checks/plan.json')
    plan['prerequisiteAdmissionSchema']='walkthu-scene-v2-source-bound-prerequisites/v1'
    plan['trustedAdmissionBoundary']='actual agent tool captures and exact source/proof files independently reviewed and leased by ROOT'
    plan['metadataControls'].update(count=14,executed=False,CPU=2,owner='controls_owner.py',ownMiB=128,wholeS=35,childS=30,watchS=.5,tmpFloorMiB=512,workspaceFloorMiB=128,initialWorkspaceMiB=132,outputCapMiB=4)
    plan['comparisonOutputContract']={'workerSchema':'walkthu-ordinal-comparison-worker/v1','actualCompletionRequired':True,'comparisonSchema':'walkthu-ordinal-eight-point-vs-opencv-five-point-authored-comparison/v1','status':'completed-diagnostics',
      'cases':10,'pairs':600,'requiredPositiveRegressions':0,'requiredAbstentionViolations':0,'requiredReferencePositiveUnavailable':0,'requiredCleanAnalyticRegressions':0,'matchingSourcePlanAndV2Policy':True,'actualOuterToolAndOwnedReceiptRequired':True}
    (H/'plan.json').write_text(json.dumps(plan,indent=2)+'\n')
    asts=[]
    for path in sorted(H.glob('*.py')):ast.parse(path.read_text(),filename=str(path));asts.append(path.name)
    publication={'schema':'walkthu-ordinal-v2-scene-source-rebind-publication/v1','status':'SOURCE-ONLY-SCENES-AND14CONTROLS-UNRUN',
      'plan':pin(H/'plan.json'),'prerequisites':plan['prerequisiteManifest'],'sources':plan['sources'],'PythonAST':asts,
      'actual_numeric_scene_execution':False,'original_c388_comparison_bytes_held':True,'old_blocked_plan':plan['historicalBlockedPlan'],
      'new42_control_actual_receipt_separate_from_comparison':True,'metadata_files_only_read':True,'binary_or_matrix_or_pixel_bodies_read':False}
    (H/'source-publication.json').write_text(json.dumps(publication,indent=2)+'\n')
    print(json.dumps({'planSHA':publication['plan']['sha256'],'prerequisiteSHA':plan['prerequisiteManifest']['sha256'],'controls':14,'cases':10,'pairs':600,'AST':asts,'initializerAndTestReversal':True}))
if __name__=='__main__':main()
