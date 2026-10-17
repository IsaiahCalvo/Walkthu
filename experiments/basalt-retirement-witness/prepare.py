"""MIT. Generate an additive research source; never compile or load data."""
import argparse
import difflib
import hashlib
import json
from pathlib import Path

HERE = Path(__file__).resolve().parent
SOURCE = Path('/tmp/walkthu-basalt-solver-health-external/continuity-prepared-final-v1/sqrt_keypoint_vio.cpp')
SOURCE_SHA = '529a37e56f3228fbe724a5a7332c13be0bc6f575b9936ab2616e1d62bd995917'
BEGIN = '\n// BEGIN WALKTHU RETIREMENT WITNESS V1\n'
END = '// END WALKTHU RETIREMENT WITNESS V1\n'


def transform(original):
    text = original
    additions = []
    def insert(anchor, code, *, before=False):
        nonlocal text
        if text.count(anchor) != 1:
            raise ValueError('unique-original-anchor: ' + anchor)
        block = BEGIN + code + '\n' + END
        text = text.replace(anchor, block + anchor if before else anchor + block)
        additions.append(block)
    def emit(phase, fields=(), *, iteration='-1', subsolve='-1', reason=False):
        values = 'walkthu_retirement::Values{}'
        for kind, name, expression in fields:
            enum = 'N' if kind == 'n' else 'I'
            cast = 'double' if kind == 'n' else 'int64_t'
            values += '\n            .' + kind + '(walkthu_retirement::' + enum + '::' + name + ', ' + cast + '(' + expression + '))'
        if reason:
            values += '\n            .text(message.data(), message.size())'
        return ('  walkthu_retirement::emit(this, incremental->continuity_generation, last_state_t_ns,\n'
                '      walkthu_retirement::Phase::' + phase + ', ' + iteration + ', ' + subsolve + ',\n      ' + values + ');')
    damping = [('n','Lambda','lambda'),('n','Vee','lambda_vee')]
    counts = [('i','StateCount','frame_states.size()'),('i','PoseCount','frame_poses.size()'),
              ('i','LandmarkCount','lmdb.numLandmarks()'),('i','ObservationCount','lmdb.numObservations()')]
    insert('#include "snapshot.h"', '#include "witness_abi.h"')
    insert('    lambda = Scalar(config.vio_lm_lambda_initial);', emit('ResetBefore', damping), before=True)
    insert('    lambda = Scalar(config.vio_lm_lambda_initial);', emit('SolverBegin', damping + [
        ('i','MaximumIndex','config.vio_max_iterations'),('n','InitialLambda','config.vio_lm_lambda_initial'),
        ('n','MinLambda','min_lambda'),('n','MaxLambda','max_lambda')]))
    insert('        stats.add("linearizeProblem", t.reset()).format("ms");', emit('Linearization',[
        ('n','BaseCost','error_total'),('i','LinearizationValid','numerically_valid')],iteration='it'))
    insert('            Eigen::LDLT<Eigen::Ref<MatX>> ldlt(H_copy);', emit('Factorization',damping+[
        ('i','Rows','H_copy.rows()'),('i','Columns','H_copy.cols()'),('i','RightHandSideSize','b.size()'),
        ('i','DecompositionInfo','ldlt.info()')],iteration='it',subsolve='iter'))
    insert('            inc = ldlt.solve(b);',emit('Solve',[
        ('i','SolveInfo','ldlt.info()'),('i','IncrementSize','inc.size()'),
        ('i','IncrementFinite','inc.array().isFinite().all()')],iteration='it',subsolve='iter'))
    insert('        double iteration_time = timer_iteration.elapsed();',emit('TrialEvaluated',damping+[
        ('n','BaseCost','error_total'),('n','TrialVisionImuCost','after_update_vision_and_inertial_error'),
        ('n','TrialPriorCost','after_update_marg_prior_error'),('n','TrialTotalCost','after_error_total'),
        ('n','ActualDecrease','f_diff'),('n','PredictedDecrease','l_diff'),
        ('n','RelativeDecrease','relative_decrease'),('n','StepInfinityNorm','step_norminf'),
        ('i','StepValid','step_is_valid'),('i','StepSuccessful','step_is_successful')],iteration='it'),before=True)
    insert('          lambda_vee = initial_vee;',emit('AcceptedUpdated',damping,iteration='it'))
    insert('          it++;\n          it_rejected++;',emit('RestoreReturned',damping+[
        ('i','RestoreSnapshotComplete','walkthu_trial_snapshot.complete && walkthu_restored_snapshot.complete'),
        ('i','RestoreSnapshotEqual','walkthu_trial_snapshot.equals(walkthu_restored_snapshot)')],iteration='it'),before=True)
    insert('    if (walkthu_basalt_support_optimizer_finish_v1)',emit('OptimizerFinish',damping+[
        ('i','Iterations','it'),('i','Rejected','it_rejected'),('i','Converged','converged'),
        ('i','Terminated','terminated')],reason=True),before=True)
    insert('  optimize();',emit('FrameBegin'),before=True)
    insert('  optimize();',emit('PreMarginalize',counts))
    insert('  marginalize(num_points_connected, lost_landmaks);',emit('PostMarginalize',counts))
    restored = text
    for block in additions:
        if restored.count(block) != 1:
            raise ValueError('unique-addition')
        restored = restored.replace(block, '')
    if restored != original:
        raise ValueError('whole-original-not-restored')
    return text, additions


def derive(source=SOURCE):
    data = source.read_bytes()
    if hashlib.sha256(data).hexdigest() != SOURCE_SHA:
        raise ValueError('exact-pinned-estimator-source')
    original = data.decode()
    changed, additions = transform(original)
    return original, changed, {
        'protocol':'walkthu-retirement-source-derivation/v1',
        'source':str(source),'source_sha256':SOURCE_SHA,
        'prepared_sha256':hashlib.sha256(changed.encode()).hexdigest(),
        'additive_blocks':len(additions),'whole_original_exact_after_removing_additions':True,
        'arithmetic_or_branch_replacements':0,
        'new_object_required':True,'compiled':False,'kernel_executed':False,
        'retained_objective_reevaluation':'unavailable-not-implemented-no-new-cost-evaluation',
        'new_gradient_rank_conditioning_computation':False,
    }


def main():
    p = argparse.ArgumentParser();p.add_argument('--output',type=Path,required=True)
    args=p.parse_args();original,changed,proof=derive()
    args.output.mkdir(parents=True,exist_ok=False)
    (args.output/'sqrt_keypoint_vio.cpp').write_text(changed)
    (args.output/'retirement.patch').write_text(''.join(difflib.unified_diff(
        original.splitlines(True),changed.splitlines(True),fromfile='pinned529a/sqrt_keypoint_vio.cpp',tofile='retirement-witness/sqrt_keypoint_vio.cpp',n=0)))
    for name in ['witness_abi.h','collector.h','bridge.h','bridge.cpp','serialize.h','journal.h']:
        (args.output/name).write_bytes((HERE/name).read_bytes())
    (args.output/'source-derivation.json').write_text(json.dumps(proof,indent=2)+'\n')


if __name__=='__main__':main()
