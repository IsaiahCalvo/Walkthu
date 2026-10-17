"""Research-only temporal support guard. No magnetic score or reference input."""
from dataclasses import dataclass

CONTRACT = 'walkthu-original-temporal-overlap-clique-v1'
STATUSES = frozenset(('candidate', 'no_match', 'ambiguous', 'low_information', 'invalid'))
MAX_INDEX = 1024  # Unchanged original Index deque capacity, not a fitted policy.
CAUSAL_SEPARATION_US = 30_000_000  # Unchanged original eligibility rule.


@dataclass(frozen=True)
class Window:
    id: str
    start_us: int
    end_us: int
    scope: str


def checked(window):
    if (type(window) is not Window or type(window.id) is not str or not 1 <= len(window.id) <= 128 or
            type(window.scope) is not str or not 1 <= len(window.scope) <= 256 or
            type(window.start_us) is not int or type(window.end_us) is not int or
            not 0 <= window.start_us < window.end_us <= 9223372036854775807):
        raise ValueError('invalid exact window metadata')
    return window


def from_mapping(value):
    if type(value) is not dict or set(value) != {'id', 'start_us', 'end_us', 'scope'}:
        raise ValueError('window metadata only; reference/feature fields forbidden')
    return checked(Window(**value))


def result(status, confidence, reason, members=None, missing=None):
    return {'contract': CONTRACT, 'original_status': status, 'confidence': confidence, 'reason': reason,
            'research_candidate_retained': confidence == 'retained', 'member_count': members,
            'pair_count': None if members is None else members*(members-1)//2, 'missing_original_overlap_pairs': missing,
            'original_classifier_rewritten': False, 'reference_labels_used': False,
            'physical_revisit_qualified': False, 'automatic_fix_authorized': False}


def qualify(original_status, selected_id, groups, current, training, cutoff_us, *, accounting_complete=False):
    """Require a complete clique under the ORIGINAL closed-interval relation.

    An accepted temporal chain alone is insufficient. This is a declared software
    ambiguity assumption, not a spatial classifier, positive revisit, or fix API.
    Independently sealed support/accounting is the caller's required provenance;
    this pure function checks the complete supplied relation and scope again.
    """
    if type(original_status) is not str or original_status not in STATUSES:
        return result('unknown', 'unknown', 'unknown-original-status')
    if original_status != 'candidate':
        return result(original_status, 'original-abstention', 'original-abstention-preserved')
    if accounting_complete is not True:
        return result(original_status, 'unknown', 'incomplete-original-support-accounting')
    try:
        checked(current)
        if (type(cutoff_us) is not int or not 0 <= cutoff_us < current.start_us or
                type(training) is not tuple or not 1 <= len(training) <= MAX_INDEX or
                type(groups) is not tuple or len(groups) != 1 or
                type(groups[0]) is not tuple or not 1 <= len(groups[0]) <= len(training)):
            raise ValueError('incomplete/future/original-group context')
        by_id = {}
        last_start = last_end = -1
        for index, old in enumerate(training):
            checked(old)
            if (old.id in by_id or old.id == current.id or old.scope != current.scope or old.end_us > cutoff_us or
                    old.start_us <= last_start or old.end_us <= last_end):
                raise ValueError('mixed/duplicate/future/unordered training scope')
            by_id[old.id] = (index, old)
            last_start, last_end = old.start_us, old.end_us
        ids = groups[0]
        if (any(type(key) is not str or key not in by_id for key in ids) or len(set(ids)) != len(ids) or
                type(selected_id) is not str or selected_id not in ids):
            raise ValueError('missing/duplicate/wrong winner identity')
        positions = [by_id[key][0] for key in ids]
        members = [by_id[key][1] for key in ids]
        if any(b <= a for a, b in zip(positions, positions[1:])):
            raise ValueError('group differs from original source order')
        if any(old.end_us > current.start_us-CAUSAL_SEPARATION_US for old in members):
            raise ValueError('uncausal original alternative')
        # Exactly the old adjacent grouping relation, with equality joining.
        if any(b.start_us > a.end_us for a, b in zip(members, members[1:])):
            raise ValueError('original single-component accounting inconsistent')
        missing = sum(b.start_us > a.end_us for i, a in enumerate(members) for b in members[i+1:])
        clique = max(w.start_us for w in members) <= min(w.end_us for w in members)
        if clique != (missing == 0):
            raise ValueError('interval-clique accounting inconsistent')
        if not clique:
            return result(original_status, 'withdrawn', 'non-clique-temporal-support', len(members), missing)
        return result(original_status, 'retained', 'complete-original-overlap-clique', len(members), 0)
    except (TypeError, ValueError, AttributeError):
        return result(original_status, 'unknown', 'invalid-original-support-context')
