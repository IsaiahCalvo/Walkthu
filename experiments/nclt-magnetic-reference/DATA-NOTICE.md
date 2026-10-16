# NCLT data and derived-output notice

Contains information from the [University of Michigan North Campus Long-Term
(NCLT) Dataset](https://robots.engin.umich.edu/nclt/), which is made available
under the [Open Database License (ODbL) 1.0](https://opendatacommons.org/licenses/odbl/1-0/index.html).
Individual contents are licensed under the [Database Contents License (DbCL)
1.0](https://opendatacommons.org/licenses/dbcl/1-0/index.html).

Credit: Nicholas Carlevaris-Bianco, Arash K. Ushani and Ryan M. Eustice,
*University of Michigan North Campus Long-Term Vision and Lidar Dataset*,
International Journal of Robotics Research, 2016,
DOI [10.1177/0278364915614638](https://doi.org/10.1177/0278364915614638).

This notice accompanies all NCLT-derived aggregate result/audit JSON, timing
statistics and the NCLT research report in this change. It preserves the author
source/license attribution required by ODbL section4.3. The dataset and any
Derivative Database made in this experiment remain under ODbL1.0; the MIT
license for our original software does not relicense source or derived data.

## Complete machine-readable alteration methods (ODbL4.6(b))

Instead of redistributing any raw or derived coordinate/signal database, this
repository freely provides the complete alteration methods:

- `acquire.py`: fixed session URLs, exact byte limits, source identity hashes in
  `acquisition.json`, bounded extraction of the single magnetic CSV.
- `engine.py`: Gauss-to-uT conversion, exact original clock parsing,
  unknown-source metadata, all window/index/enrollment/DTW-pruning operations.
- `../magnetic-speed-reversal/candidate.py` and `../magnetic-revisit/detector.py`:
  existing frozen DTW utility and configuration, with exact hashes in results.
- `scoring.py`: graph-node exact joins, nearest-past reference policies,
  conditional proxy thresholds and aggregate support calculations.
- `run_evaluation.py`: complete generation-before-reference pipeline, split,
  modes, all aggregate results; `protocol.md` fixes the parameters.
- `audit_join_timing.py`: all separate post-generation timestamp diagnostics.

No additional measurements, private corrections, hidden map/model artifacts or
coordinate labels were added. Public input URLs plus their observed checksums,
the source/configuration hashes and these original method files define every
transformation used for the published outputs. The methods are available free
of charge in machine-readable source form alongside the outputs. Any derived
database use or redistribution remains subject to ODbL/DbCL; retaining these
notices does not claim that the dataset has become MIT licensed.

Only aggregate Produced Works are checked into Git. Raw and intermediate sensor,
position, covariance and matched-pair coordinate rows stay in local scratch;
there is no customer data or external upload. No source CSV subset, native
sensor fingerprint map, coordinate trace or reconstruction database is offered
as a new MIT-licensed artifact.
