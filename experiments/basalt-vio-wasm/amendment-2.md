# Frozen mechanical compatibility amendment 2

Attempt2 reuses verified main/landmark objects and successfully compiles the
amended absolute-QR unit. It then fails on the same Clang diagnostic in absolute
Schur code: two `.template block(` and one `.template segment(`. Source inspection
finds the identical three invalid non-template disambiguators in relative Schur
code too. Remove only those six keywords in verified external copies. No
operands, dimensions, equations, iteration domains, configuration, inputs or
parity limits change. The prior four removals remain separate in history.

Retain original failures/logs and unchanged objects0/1/2. Current cache identity
already scopes headers/common/tool/dependencies plus each separate source; these
six syntax removals cannot invalidate unchanged source units. Preserve the same
original900s deadline including amendment work, no reset or parallel build.
Before retry, freeze this note and the updated complete source patch hash.
