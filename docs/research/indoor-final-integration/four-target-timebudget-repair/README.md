# Local deadlines for fixture-heavy tests

The complete web run reported four explicit framework timeouts. A bounded serial
diagnostic retained the original deadlines and selected exactly those four tests:
three passed, while the composite prerequisite case still timed out at 15 seconds.
That case creates four independent, fully migrated PGlite databases in one body.

The change touches only three local test deadlines and explanatory comments:

| Case | Local deadline |
| --- | --- |
| Annotation invalid-batch parameterized cases | 20 seconds, matching the original rejection group's setup budget |
| Composite missing-prerequisite case | 30 seconds for four cold database fixtures |
| Floor-rail pagination case | 10 seconds for synchronous jsdom accessible-name queries |

The PDF case keeps its existing 20-second deadline. Fixture data, SQL, assertions,
application code and global Vitest settings remain unchanged. The mechanical
reverse proof restores each entire original test file byte-for-byte by removing
only the added comments and timeout arguments.

One post-repair run selected the exact same four full names with one worker and
direct argument passing. Its regex contains one backslash before the literal
parenthesis (codepoints 92, 40). There were **4 passes, 0 failures and 83 skipped
tests out of 87**. Skipped tests are not counted as passes.

| Target | Original serial result | Post-repair result |
| --- | --- | --- |
| Annotation deleted-target case 2 | Pass, 4.803 seconds | Pass, 3.938 seconds |
| Composite prerequisites | Timeout, 15.494 seconds | Pass, 20.529 seconds |
| PDF attestation rollback | Pass, 3.151 seconds | Pass, 4.994 seconds |
| Floor-rail bounded pagination | Pass, 4.301 seconds | Pass, 2.824 seconds |

These are individual observed durations, not a speed comparison. The post-repair
test command exited 0 in 42.527 seconds; scoped ESLint for the three changed files
exited 0 in 6.252 seconds. The combined supervised attempt used 49.101 seconds of
its declared 120-second budget. Both commands retained real exits, no supervisor
timeouts, zero live owned descendants and zero active process-group members.
All 34 source/config/SQL identities were unchanged during execution, accounting
for the three predeclared test-file deltas.

Evidence includes the original serial failure, actual structured Vitest reports,
command logs, durable supervision ledgers, exact supervisor source and the reverse
proof. The original 37.325-second serial attempt is preserved unchanged. The
complete application gate remains a separate required check after integration;
this result covers only the four selected targets and scoped lint.
