"""MIT. Only AFTER both prediction seals, read analytic authored pose (no fitted alignment)."""
import argparse,json
from pathlib import Path
from common import inputs,pinned,write
from geometry import metrics

def method(out,name,sha):
    seal=json.loads((out/(name+'-seal.json')).read_bytes());v=json.loads(pinned({**seal,'path':str(out/(name+'-results.json'))}))
    if v['input_sha256']!=sha or v['truthFileOpened']is not False or len(v['cases'])!=11:raise ValueError('both11-method-seals-before-analytic')
    return v

def main():
    q=argparse.ArgumentParser();q.add_argument('output',type=Path);a=q.parse_args();data,seal=inputs(a.output)
    left=method(a.output,'portable',seal['inputs']['sha256']);right=method(a.output,'opencv',seal['inputs']['sha256'])
    if left['algorithm']!=seal['portableAlgorithmExpected']:raise ValueError('actual-fixed-map-PnP-algorithm-identity')
    truth=json.loads(pinned({**seal['authoredTruth'],'path':str(a.output/'authored-truth.json')}))
    if truth['convention']!='X_current=R*X_anchor+t'or len(truth['cases'])!=11:raise ValueError('same-source-convention')
    rows=[];positive=negative=missing_reference=clean=exceptions=0
    for source,l,r,target in zip(data['cases'],left['cases'],right['cases'],truth['cases']):
        if len({source['id'],l['id'],r['id'],target['id']})!=1:raise ValueError('full-ordered-same-cohort')
        result=l['result'];accepted=result['accepted'];exception=l.get('actualException',False)
        if type(accepted)is not bool:raise ValueError('actual-portable-verdict')
        exceptions+=bool(exception);positive+=target['requiredPortable']is True and not accepted
        negative+=target['requiredPortable']is False and (accepted or exception)
        missing_reference+=target['requiredPortable']is True and r['status']!='finite-reference-pose-returned-not-VO-qualified'
        ids=[p['id']for p in source['pairs']];available=set(ids)
        for values in(result.get('inlierIds',[]),r['inlierIds']):
            if len(values)!=len(set(values))or any(i not in available for i in values):raise ValueError('exact-inlier-identity-denominator')
        analytic=target['pose']if target['analytic']else None
        row={'id':source['id'],'inputPairs':len(ids),'analyticPoseAvailable':analytic is not None,
            'portable':{'accepted':accepted,'reason':result['reason'],'actualException':exception,'inliers':len(result.get('inlierIds',[])),'inlierDenominator':len(ids),'actualChecks':result['checks']},
            'OpenCV':{'status':r['status'],'RANSACInliers':len(r['inlierIds']),'inlierDenominator':len(ids),'refineInputCount':r.get('refinementInputCount'),
                'refineConverged':r['referenceConvergenceCertificate'],'genericStatus':r['genericStatus'],'multipleReportedPoseAmbiguity':r['multiplePoseAmbiguity'],
                'globalUniquenessQualified':False,'alternatives':[]}}
        if accepted:row['portable']['diagnostics']=metrics(result['currentFromAnchor'],source['pairs'],source['model']['K'],analytic)
        if r['status']=='finite-reference-pose-returned-not-VO-qualified':row['OpenCV']['diagnostics']=metrics(r['refinedPose'],source['pairs'],source['model']['K'],analytic)
        for alt in r['genericAlternatives']:row['OpenCV']['alternatives'].append({'index':alt['index'],'diagnostics':metrics(alt,source['pairs'],source['model']['K'],analytic)})
        if source['id']=='current-step2-clean':
            for name in('portable','OpenCV'):
                d=row[name].get('diagnostics',{});ok=d.get('maxRotationElementError',float('inf'))<.003 and d.get('maxTranslationElementErrorUnitBaselineGauge',float('inf'))<.01
                row[name]['originalCleanAnalyticBoundsPass']=ok;clean+=not ok
        rows.append(row)
    status='completed-diagnostics'if not any((positive,negative,missing_reference,clean,exceptions))else'completed-with-required-case-failure'
    report={'schema':'walkthu-sixpoint-DLT-SE3-vs-OpenCV-EPNP-LM-authored-reference/v1','status':status,'comparison_plan_sha256':seal['comparisonPlanSha256'],'portable_algorithm':left['algorithm'],
        'cases':rows,'case_count':11,'input_pair_count':660,'required_positive_regressions':positive,'required_abstention_violations':negative,
        'required_reference_positive_unavailable':missing_reference,'required_clean_analytic_regressions':clean,'unexpected_portable_exceptions':exceptions,
        'predictions_sealed_before_analytic_truth':True,'no_scale_rotation_fit_or_retune':True,'metricOrPhysicalQualified':False,'steadyTrackingQualified':False,
        'limits':['authored fixed3Dmap, not live acquired bootstrap-map authority','OpenCV RANSAC+LM and SQPNP are distinct from sixpointDLT+SE3','SQPNP full-cohort alternatives do not prove global pose uniqueness','OpenCV LM returns no independent convergence certificate','corrupted-map/behind-camera test fixtures have no unrelated view(step2) analytic truth','gauge translation error is not metres','single-case processing does not establish chronological tracker ownership or steady performance']}
    write(a.output/'comparison.json',report);print(json.dumps({'status':status,'cases':11,'pairs':660,'requiredPositiveFailures':positive,'requiredAbstentionFailures':negative,'missingReferencePositives':missing_reference,'cleanAnalyticRegressions':clean,'unexpectedPortableExceptions':exceptions}))
    return 0 if status=='completed-diagnostics' else 1
if __name__=='__main__':raise SystemExit(main())
