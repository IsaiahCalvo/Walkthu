"""MIT. Explicit root resource policy; measured bytes are never modified/spoofed."""
STRICT_BYTES=15*1024**3
SHARED_FLOOR_BYTES=1024**3
ROOT_CONCURRENT_GROWTH_BYTES=0

def require_margin(measured_bytes,additional_bytes=0):
    if any(type(x)is not int or x<0 for x in(measured_bytes,additional_bytes)):
        raise ValueError('unknown-resource-measurement-or-forecast')
    projected=measured_bytes+additional_bytes+ROOT_CONCURRENT_GROWTH_BYTES+SHARED_FLOOR_BYTES
    if projected>=STRICT_BYTES:raise RuntimeError('root-shared1GiB-floor-inside-strict15GiB')
    return {'measured_bytes':measured_bytes,'additional_bytes':additional_bytes,'root_concurrent_growth_bytes':ROOT_CONCURRENT_GROWTH_BYTES,'unallocated_shared_floor_bytes':SHARED_FLOOR_BYTES,'projected_including_floor_bytes':projected,'strict_stop_bytes':STRICT_BYTES,'physical_reservation':False}

def require_plan_policy(plan):
    p=plan.get('resource_forecast',{})
    if p.get('root_unallocated_shared_floor_bytes')!=SHARED_FLOOR_BYTES or p.get('root_concurrent_growth_bytes')!=ROOT_CONCURRENT_GROWTH_BYTES:
        raise ValueError('exact-root-resource-policy-fields-required')
