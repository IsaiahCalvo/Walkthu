import assert from "node:assert/strict";
import test from "node:test";
import {
  objectSizesSql,
  problemsFrom,
  QUOTAS,
  quotaProblemsFrom,
  quotaUsageFrom,
  THRESHOLDS,
} from "./backend-alerts.mjs";

test("quiet hour: no problems", () => {
  assert.deepEqual(problemsFrom({ failedSignIns: 3, serverErrors: 1, crashGroups: [] }), []);
});

test("password guessing and server errors are raised at their thresholds", () => {
  const problems = problemsFrom({
    failedSignIns: THRESHOLDS.failedSignInsPerHour,
    serverErrors: THRESHOLDS.serverErrorsPerHour,
  });
  assert.equal(problems.length, 2);
  assert.match(problems[0], /failed sign-ins/);
  assert.match(problems[1], /server errors/);
});

test("a new crash at 10/hour alerts; a known one only at 100/hour", () => {
  const problems = problemsFrom({
    failedSignIns: 0,
    serverErrors: 0,
    crashGroups: [
      { kind: "error", message: "new one", times: 10, seen_before: false, platforms: "web-phone" },
      { kind: "error", message: "old one", times: 50, seen_before: true },
      { kind: "react", message: "old\nspike|`x`", times: 150, seen_before: true },
    ],
  });
  assert.equal(problems.length, 2);
  assert.match(problems[0], /^- New crash: 10 times.*new one/);
  assert.match(problems[1], /^- Crash spike: 150 times/);
  assert.doesNotMatch(problems[1], /[\n|`]/);
});

test("quotas alert at 80% of the Free plan", () => {
  const usage = quotaUsageFrom({
    database: { database_bytes: QUOTAS.databaseBytes.limit * 0.85, storage_bytes: 10, monthly_active_users: 5 },
    storageReads: [
      { obj: "walkthrough-assets/a.pdf", full_reads: 2, range_bytes: 0 },
      { obj: "walkthrough-assets/b.m4a", full_reads: 0, range_bytes: 100 },
    ],
    sizes: [{ obj: "walkthrough-assets/a.pdf", size: 50 }],
  });
  assert.equal(usage.egressBytesPerMonth, (2 * 50 + 100) * 30);
  const problems = quotaProblemsFrom(usage);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /^- Database size: 425 MB of 500 MB \(85%\)/);
});

test("object size lookups quote names safely", () => {
  const sql = objectSizesSql(["walkthrough-assets/o'brien/x.pdf"]);
  assert.match(sql, /\('walkthrough-assets', 'o''brien\/x\.pdf'\)/);
});
