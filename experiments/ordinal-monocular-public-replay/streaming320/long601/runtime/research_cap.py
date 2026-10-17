"""MIT. Only the separately branded research905 envelope can use exactly64MiB.
This is not an app, phone-inbox, per-row or per-case bound change.
"""
SCHEMA='provided-streaming320-long601-real905-owned-plan/v1'
RECEIPT='provided-streaming320-long601-real905-owned/v1'
TOTAL=64*1024**2
ROW=65536
CASE=40*1024**2
EXPECTED=[('empty',1),('frozen',2),('prefix',301),('nominal',601)]

def bind_research_output_cap(original):
    def research_output_cap(plan):
        if plan.get('schema')!=SCHEMA:
            return original(plan)
        if plan.get('receipt_schema')!=RECEIPT:
            raise ValueError('research-output-receipt-scope')
        value=plan.get('output_cap_bytes')
        if type(value) is not int or value!=TOTAL:
            raise ValueError('research-exact64MiB-required')
        count=plan.get('transactions')
        if type(count) is not int or count!=905:
            raise ValueError('research-exact905-required')
        cases=plan.get('fixed_cases')
        if type(cases) is not list or len(cases)!=4:
            raise ValueError('research-exact-four-cases-required')
        for actual,(name,n) in zip(cases,EXPECTED):
            if type(actual) is not dict or actual.get('name')!=name or type(actual.get('count')) is not int or actual['count']!=n:
                raise ValueError('research-case-count-or-order')
        caps=plan.get('research_journal_caps')
        if type(caps) is not dict or set(caps)!={'row_bytes','case_bytes','total_bytes'}:
            raise ValueError('research-exact-journal-bounds-required')
        for key,expected in [('row_bytes',ROW),('case_bytes',CASE),('total_bytes',TOTAL)]:
            if type(caps[key]) is not int or caps[key]!=expected:
                raise ValueError('research-journal-bound-changed')
        # Python integers do not overflow; all multiplicands are already exact bounded ints.
        if sum(n for _,n in EXPECTED)!=count or max(n for _,n in EXPECTED)*ROW>CASE or count*ROW>TOTAL:
            raise ValueError('research-output-arithmetic-bound')
        return value
    return research_output_cap
