"""GT-free local linear information diagnostics. No benchmark paths or labels."""
import math
import time
import numpy as np

SCHEMA = "walkthu-openvins-innovation-v1"
MAX_ROWS = 128
MAX_COLUMNS = 128
MAX_GATES = 512
MAX_UPDATES = 2048
MAX_CAMERAS = 601
MAX_LINE_BYTES = 512 * 1024
MAX_STREAM_BYTES = 64 * 1024**2
RELATIVE_RANK_TOLERANCE = 1e-10
ABSOLUTE_RANK_TOLERANCE = 1e-12
INTRINSIC_COMPONENTS = ("fx", "fy", "cx", "cy", "d0", "d1", "d2", "d3")
EXTRINSIC_COMPONENTS = ("rx", "ry", "rz", "tx", "ty", "tz")
SCALES = {"intrinsic": (512., 512., 512., 512., 1., 1., 1., 1.),
          "extrinsic": (1., 1., 1., 1., 1., 1.)}


def checked_deadline(deadline):
    if deadline is not None and time.monotonic() > deadline:
        raise ValueError("Diagnostic-only numerical deadline exceeded")


def finite(value):
    return type(value) in (int, float) and math.isfinite(value)


def singular_rank(values):
    threshold = max(ABSOLUTE_RANK_TOLERANCE,
                    RELATIVE_RANK_TOLERANCE * float(values[0]) if len(values) else 0.)
    return int(np.count_nonzero(values > threshold)), threshold


def column_layout(columns, active):
    if (not isinstance(columns, list) or not 0 < len(columns) <= MAX_COLUMNS or
            not isinstance(active, dict) or set(active) != {"intrinsic", "extrinsic"} or
            any(type(value) is not bool for value in active.values())):
        raise ValueError("Bounded variable-order/calibration-active metadata absent")
    calibration, nuisance, labels, scales = [], [], [], []
    present = {"intrinsic": [], "extrinsic": []}
    for index, column in enumerate(columns):
        if not isinstance(column, dict) or set(column) != {"kind", "component", "camera_id"}:
            raise ValueError("Explicit column ownership metadata absent")
        kind = column["kind"]
        if kind == "nuisance":
            if column["component"] != "nuisance" or column["camera_id"] is not None:
                raise ValueError("Nuisance column was assigned calibration semantics")
            nuisance.append(index)
            continue
        components = INTRINSIC_COMPONENTS if kind == "intrinsic" else EXTRINSIC_COMPONENTS if kind == "extrinsic" else ()
        if not active.get(kind) or type(column["camera_id"]) is not int or column["camera_id"] != 0 or column["component"] not in components:
            raise ValueError("Unsupported/inactive calibration column")
        component = column["component"]
        if component in present[kind]:
            raise ValueError("Duplicate calibration component")
        present[kind].append(component)
        calibration.append(index)
        labels.append(kind + ":camera0:" + component)
        scales.append(SCALES[kind][components.index(component)])
    for kind, components in (("intrinsic", INTRINSIC_COMPONENTS), ("extrinsic", EXTRINSIC_COMPONENTS)):
        if active[kind] and present[kind] != list(components):
            raise ValueError("Active calibration block absent, incomplete or reordered")
    return calibration, nuisance, labels, scales


def information_proxy(jacobian, columns, sigma_pix_sq, active, deadline=None):
    """Measurement-only local proxy, conditioned on nuisance state directions.

    Feature coordinates were removed by upstream nullspace projection; accepted
    rows were compressed by upstream orthogonal rotations with isotropic noise.
    Prior/filter covariance, innovations and ground truth do not enter this rank.
    """
    checked_deadline(deadline)
    calibration, nuisance, labels, scales = column_layout(columns, active)
    if not finite(sigma_pix_sq) or sigma_pix_sq <= 0:
        raise ValueError("Original isotropic pixel-noise variance must be positive finite")
    if (not isinstance(jacobian, list) or not 0 < len(jacobian) <= MAX_ROWS or
            any(not isinstance(row, list) or len(row) != len(columns) or
                any(not finite(value) for value in row) for row in jacobian)):
        raise ValueError("Finite bounded compressed Jacobian absent")
    matrix = np.asarray(jacobian, dtype=np.float64)
    whitened = matrix / math.sqrt(sigma_pix_sq)
    if not np.isfinite(whitened).all():
        raise ValueError("Pixel-noise whitening overflows")
    base = {"status": "diagnostic-only", "intrinsics": "active" if active["intrinsic"] else "fixed-prior-unexamined",
            "extrinsics": "active" if active["extrinsic"] else "fixed-prior-unexamined",
            "rows": len(jacobian), "columns": len(columns), "calibration_labels": labels,
            "parameter_unit_scales": scales, "global_observability_certificate": False,
            "seed_selected": None, "metric_provider_qualified": False}
    if not calibration:
        return dict(base, information_status="no-active-calibration-columns", conditional_rank=None,
                    singular_values=None, weak_directions=None)
    checked_deadline(deadline)
    nuisance_matrix = whitened[:, nuisance]
    nuisance_rank = 0
    basis = np.zeros((len(jacobian), 0))
    if nuisance:
        # Unit-normalize each nonzero nuisance column: only its span matters.
        # Scale by max first to avoid overflow when computing column norms.
        maxabs = np.max(np.abs(nuisance_matrix), axis=0)
        normalized = np.zeros_like(nuisance_matrix)
        nonzero = maxabs > 0
        normalized[:, nonzero] = nuisance_matrix[:, nonzero] / maxabs[nonzero]
        norms = np.sqrt(np.sum(normalized * normalized, axis=0))
        normalized[:, nonzero] /= norms[nonzero]
        left, values, _ = np.linalg.svd(normalized, full_matrices=False)
        nuisance_rank, nuisance_threshold = singular_rank(values)
        basis = left[:, :nuisance_rank]
    else:
        nuisance_threshold = ABSOLUTE_RANK_TOLERANCE
    checked_deadline(deadline)
    scaled = whitened[:, calibration] * np.asarray(scales)
    if not np.isfinite(scaled).all():
        raise ValueError("Predeclared calibration-unit scaling overflows")
    conditioned = scaled - basis @ (basis.T @ scaled)
    # Repeat the orthogonal projection to suppress cancellation from a large
    # nuisance span; this never restores a direction discarded by the tolerance.
    conditioned -= basis @ (basis.T @ conditioned)
    if not np.isfinite(conditioned).all():
        raise ValueError("Nuisance projection overflows")
    _, singular, right = np.linalg.svd(conditioned, full_matrices=True)
    # Projection roundoff must be judged against the UNPROJECTED scaled design,
    # otherwise an exactly confounded direction's tiny numerical residue can be
    # called full rank by its own tiny maximum singular value.
    reference_scale = float(np.linalg.norm(scaled, ord="fro"))
    if not math.isfinite(reference_scale):
        raise ValueError("Unprojected information norm overflows")
    threshold = max(ABSOLUTE_RANK_TOLERANCE, RELATIVE_RANK_TOLERANCE * reference_scale)
    rank = int(np.count_nonzero(singular > threshold))
    padded = np.zeros(len(calibration)); padded[:len(singular)] = singular
    if np.any(padded > math.sqrt(np.finfo(np.float64).max)):
        raise ValueError("Information eigenvalue range overflows")
    checked_deadline(deadline)
    return dict(base, information_status="local-linear-accepted-measurements-only",
                nuisance_rank=nuisance_rank, nuisance_rank_tolerance=nuisance_threshold,
                conditional_rank=rank, conditional_rank_tolerance=threshold,
                singular_values=padded.tolist(), weak_directions=right[rank:, :].tolist(),
                information_eigenvalues=(padded * padded).tolist(),
                limits=["Conditional local linearization and selected accepted-feature set only",
                        "No prior covariance, multi-time observability matrix or global identifiability certificate",
                        "Numerical rank depends on the frozen units, noise model and tolerances",
                        "Well-conditioned wrong calibration/geometry can remain inaccurate"])


def gate_summary(gates, counts):
    names = {"input_features", "short_tracks", "triangulation_failures", "gate_evaluations", "accepted", "rejected"}
    if (not isinstance(counts, dict) or set(counts) != names or
            any(type(value) is not int or not 0 <= value <= MAX_GATES for value in counts.values()) or
            not isinstance(gates, list) or len(gates) != counts["gate_evaluations"] or
            counts["accepted"] + counts["rejected"] != counts["gate_evaluations"] or
            counts["input_features"] != counts["short_tracks"] + counts["triangulation_failures"] + counts["gate_evaluations"]):
        raise ValueError("Original feature/drop/gate counters do not conserve")
    valid, invalid, accepted, normalized = 0, 0, 0, []
    for gate in gates:
        if not isinstance(gate, dict) or set(gate) != {"dof", "nis", "threshold", "upstream_rejected", "inputs_finite"}:
            raise ValueError("Original innovation/gate metadata absent")
        dof, nis, threshold = gate["dof"], gate["nis"], gate["threshold"]
        if type(gate["upstream_rejected"]) is not bool or type(gate["inputs_finite"]) is not bool:
            raise ValueError("Gate truth values missing")
        accepted += not gate["upstream_rejected"]
        good = (type(dof) is int and dof > 0 and finite(nis) and nis >= 0 and
                finite(threshold) and threshold >= 0 and gate["inputs_finite"])
        if not good:
            invalid += 1
            continue
        if gate["upstream_rejected"] != (nis > threshold):
            raise ValueError("Observer changed or misreported upstream gate decision")
        valid += 1; normalized.append(nis / dof)
    if accepted != counts["accepted"]:
        raise ValueError("Upstream gate decision counts disagree")
    return {"status": "invalid-innovation-metadata" if invalid else "diagnostic-only",
            "valid_original_innovations": valid, "invalid_original_innovations": invalid,
            "upstream_accepted": counts["accepted"], "upstream_rejected": counts["rejected"],
            "nis_per_dof_mean": sum(value / len(normalized) for value in normalized) if normalized else None,
            "covariance_spd_qualified": False, "true_calibration_qualified": False,
            "limits": ["NIS is copied from upstream before its existing gate; no replacement gate",
                       "Finite/nonnegative NIS does not certify covariance SPD or correct calibration",
                       "Feature/window innovations are correlated and selection-biased; no nominal false-positive rate"]}
