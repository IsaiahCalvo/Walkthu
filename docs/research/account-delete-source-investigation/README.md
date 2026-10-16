# Account deletion regression: source-only classification

The failed rollback/re-forward case is not explained by an indoor SQL change:
its body and the entire Supabase tree are byte/object-identical between
`ab34dcd1` and the full-v10 source `a621ccaf`. The baseline is explicitly the
parent of the first shared indoor-engine commit 166a708f, rather than a claim
about every older phone experiment. All 10 loaded migration/contract SQL inputs,
the embedded baseline/seed and relevant helper bodies remain unchanged.

The test file itself was changed during indoor verification:

- `fda8e251` prepares a fresh PGlite and awaits `waitReady` in a 30s `beforeEach`,
  then passes it to `createDatabase`; cleanup tracks and closes it.
- `8107db7d` removes the file's 15s override and places database suites in a
  separate project with 30s test/hook budgets. Migration/security assertions stay
  inside each test. These fixture/budget changes cannot be described as untouched.

Current installed metadata reports PGlite 0.3.14 and Vitest runner 4.1.10. The
PGlite lock entry, including version/integrity, matches the baseline. No PGlite
or WASM module was loaded/executed by this review.

The source of installed `@vitest/runner/dist/chunk-artifact.js` starts the case
clock at 2920 before `beforeEach` at 2947, executes the callback, runs `afterEach` at 2973,
and assigns duration at 3051 after cleanup. Therefore the reported 91563ms is an
aggregate. It cannot identify startup, SQL, assertions, close, timeout or a
particular error without the final trace. The live full-v10 summary reports one
failure among 24 cases/file 284329ms; that failure remains retained and unclassified.

Concrete fixture cost facts, without runtime cost attribution:

- The unconditional `beforeEach` creates PGlite even for the first two pure
  SQL-text assertion cases. With 24 hooks and two extra fallback databases in the
  three-database case, normal completion constructs 26 instances versus 24 in the
  baseline. The tracked `Promise.all(splice(...).map(close))` cleanup shows no
  untracked-instance leak in source. This is not evidence that those extra
  instances caused the failing final case.
- The final case consumes one prepared database but still runs baseline SQL,
  seed and scaffold guards in its body, followed by migration/orchestration,
  replacement triggers, restore, preparation/deletion and policy assertions.
  Expanding those helper calls yields 15 sequential database exec/query calls.
  `waitReady` outside the assertion deadline does not move this SQL work out.

The actionable next classification input is the final stack identifying a
setup/body/teardown timeout or assertion. Only if later evidence warrants fixture
cost work should the two text-only cases be separated from database startup,
while retaining fresh database isolation and every SQL/security assertion.
No production SQL/RLS/security change or global timeout increase is justified
by these source facts.

`audit.json` records 22 static source assertions, exact Git/SHA256 identities and
the runner source identity. `fixture-only-history.patch` preserves the complete
test diff from the baseline. No database, WASM, app test or compiler was run;
no product/test fixture/timeout was changed in this source-only lane.
