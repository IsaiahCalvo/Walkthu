"""MIT. Read presealed old JS factors, then SAME A, then genuine cached NumPy SVD."""
import argparse,hashlib,json,math,os
from pathlib import Path
import numpy as np

def sha(b):return hashlib.sha256(b).hexdigest()
def write(path,value):
    b=(json.dumps(value,sort_keys=True,allow_nan=False)+'\n').encode()
    with path.open('xb')as f:f.write(b);f.flush();os.fsync(f.fileno())
    return {'bytes':len(b),'sha256':sha(b)}
def pinned(path,pin):
    b=Path(path).read_bytes()
    if len(b)!=pin['bytes']or sha(b)!=pin['sha256']:raise ValueError('exact-sealed-bytes')
    return b

def main():
    q=argparse.ArgumentParser();q.add_argument('plan');q.add_argument('expected');q.add_argument('out',type=Path);a=q.parse_args()
    raw=Path(a.plan).read_bytes()
    if sha(raw)!=a.expected:raise ValueError('plan-drift')
    plan=json.loads(raw)
    if np.__version__!='2.2.6':raise ValueError('cached-NumPy-version')
    # The JS factors must exist, be sealed and bind SAME A before NumPy opens A.
    seal_bytes=(a.out/'js-factor-seal.json').read_bytes();seal=json.loads(seal_bytes)
    js_bytes=pinned(a.out/'js-factors.json',seal);js=json.loads(js_bytes)
    if (js['schema']!='walkthu-original-JSfeat-full-SVD/v1'or js['rows']!=38 or js['cols']!=9 or
        js['matrix_sha256']!=plan['matrix']['sha256']or seal['matrix_sha256']!=plan['matrix']['sha256']or
        js['numpyImported']is not False or js['originalAdapterOrGateModified']is not False or
        js['V_is_columns_not_transpose']is not True or seal['numpyStageStarted']is not False):raise ValueError('preexisting-JS-factor-seal')
    matrix_bytes=pinned(plan['matrix']['path'],plan['matrix']);matrix=json.loads(matrix_bytes)
    if set(matrix)!={'rows','cols','values'}or(matrix['rows'],matrix['cols'])!=(38,9):raise ValueError('exact-A-schema')
    A=np.asarray(matrix['values'],dtype=np.float64).reshape(38,9)
    if not np.isfinite(A).all():raise ValueError('finite-A')
    U,S,Vt=np.linalg.svd(A,full_matrices=True)
    if not all(np.isfinite(v).all()for v in (U,S,Vt)):raise ValueError('finite-NumPy-factors')
    native=write(a.out/'numpy-factors.json',{'schema':'walkthu-NumPy-LAPACK-same-A-SVD/v1','matrix_sha256':sha(matrix_bytes),
        'js_factors_sha256':sha(js_bytes),'numpy_version':np.__version__,'u':U.reshape(-1).tolist(),'s':S.tolist(),'vt':Vt.reshape(-1).tolist()})
    write(a.out/'numpy-factor-seal.json',native)
    ju=np.asarray(js['u']).reshape(38,38);jv=np.asarray(js['v']).reshape(9,9);jsv=np.asarray(js['s']).reshape(9)
    if not all(np.isfinite(v).all()for v in(ju,jv,jsv)):raise ValueError('finite-JS-factors')
    def orth(m):
        residual=np.abs(m.T@m-np.eye(m.shape[1]));idx=np.unravel_index(int(np.argmax(residual)),residual.shape)
        return {'max_abs_residual':float(residual[idx]),'max_pair':list(map(int,idx))}
    def reconstruction(u,s,v):
        e=u[:,:9]@np.diag(s)@v.T-A
        return {'relative_frobenius':float(np.linalg.norm(e)/max(np.linalg.norm(A),1e-12)),'max_abs':float(np.abs(e).max()),'full_matrix_entries':342}
    active=orth(ju[:,:9]);right=orth(jv);full=orth(ju);recon=reconstruction(ju,jsv,jv)
    unused_pairs=[(i,j)for i in range(38)for j in range(38)if i>=9 or j>=9]
    gram=np.abs(ju.T@ju-np.eye(38));worst=max(unused_pairs,key=lambda p:gram[p])
    cosine=float(abs(jv[:,-1]@Vt[-1,:])/(np.linalg.norm(jv[:,-1])*np.linalg.norm(Vt[-1,:])))
    gap=float((S[-2]-S[-1])/max(S[0],1e-24))
    metrics={'schema':'walkthu-same-A-old-JSfeat-NumPy-reference/v1','status':'completed-diagnostic-not-algorithm-pass',
      'matrix_sha256':sha(matrix_bytes),'rows':38,'cols':9,'js_factor_sha256':sha(js_bytes),'numpy_factor_sha256':native['sha256'],
      'JS_activeU_first9':active,'JS_fullV9':right,'JS_fullU38_separate_unused_complement':full,'JS_full38x9_reconstruction':recon,
      'NumPy_activeU_first9':orth(U[:,:9]),'NumPy_fullV9':orth(Vt.T),'NumPy_full38x9_reconstruction':reconstruction(U,S,Vt.T),
      'unused_U_complement_worst_pair':list(worst),'unused_U_complement_max_residual':float(gram[worst]),
      'singular_values_JS':jsv.tolist(),'singular_values_NumPy':S.tolist(),
      'singular_value_max_abs_error':float(np.abs(jsv-S).max()),'singular_value_max_scaled_error':float(np.abs(jsv-S).max()/max(S[0],1e-24)),
      'right_smallest_direction_absolute_cosine':min(1.,max(0.,cosine)),
      'right_smallest_direction_sign_invariant_angle_deg':math.degrees(math.acos(min(1.,max(0.,cosine)))),
      'NumPy_smallest_singular_gap_over_largest':gap,'smallest_direction_unique_at_declared_1e-8_gap':gap>1e-8,
      'original_arithmetic_gate':1e-4,'active_checks_under_original_gate':all(v<=1e-4 for v in(active['max_abs_residual'],right['max_abs_residual'],recon['relative_frobenius'])),
      'old_fullU_gate_failure_not_erased':full['max_abs_residual']>1e-4,'threshold_changed':False,'scale_or_rotation_fit':False,
      'initializer_controls_rerun':False,'physical_or_camera_qualified':False,'runtime_DSO_closure':'selected cached files only; complete transitive closure unknown'}
    if gap<=1e-8:metrics['right_smallest_direction_qualification']='unknown-nonunique-or-small-singular-gap; angle-is-diagnostic-only'
    if (a.out/'js-factors.json').read_bytes()!=js_bytes or(a.out/'js-factor-seal.json').read_bytes()!=seal_bytes or pinned(plan['matrix']['path'],plan['matrix'])!=matrix_bytes:raise ValueError('final-sealed-factor-or-matrix-drift')
    write(a.out/'metrics.json',metrics)
    print(json.dumps({'status':metrics['status'],'active_checks_under_original_gate':metrics['active_checks_under_original_gate'],'matrix_sha256':sha(matrix_bytes)}))
if __name__=='__main__':main()
