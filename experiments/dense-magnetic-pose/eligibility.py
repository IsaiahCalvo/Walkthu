"""Separate data rights, acquisition access and strict/conditional source facts."""
from dataclasses import dataclass


@dataclass(frozen=True)
class SourceFacts:
    explicit_dataset_grant: bool = False
    dataset_license: str = 'unknown'
    contradictory_terms: bool = False
    anonymous_small_artifact: bool = False
    magnetic_ut_contract: bool = False
    independent_optical_metric_position: bool = False
    provided_grid_contract: bool = False
    native_clock: bool = False
    calibrated_magnetic_source: bool = False


def assess(facts):
    rights=(facts.explicit_dataset_grant and facts.dataset_license in ('CC-BY-4.0','CC0-1.0','ODbL-1.0+DbCL-1.0')
            and not facts.contradictory_terms)
    acquire=rights and facts.anonymous_small_artifact
    strict=acquire and facts.magnetic_ut_contract and facts.independent_optical_metric_position and facts.native_clock and facts.calibrated_magnetic_source
    grid=(acquire and facts.magnetic_ut_contract and facts.independent_optical_metric_position and facts.provided_grid_contract)
    reasons=[]
    if not rights:reasons.append('explicit_nonconflicting_commercial_data_grant_missing')
    if not facts.anonymous_small_artifact:reasons.append('anonymous_bounded_artifact_not_established')
    if not facts.native_clock:reasons.append('native_acquisition_clock_unknown')
    if not facts.calibrated_magnetic_source:reasons.append('calibration_unknown')
    if not facts.independent_optical_metric_position:reasons.append('independent_dense_metric_reference_unestablished')
    return {'data_rights_commercial_compatible':rights,'may_acquire':acquire,'strict_qualified':strict,'conditional_provided_grid_audit':grid,
            'qualified_relocation':False,'strict_failure_or_unknown_reasons':reasons}
