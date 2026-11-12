import assert from "node:assert/strict";
import test from "node:test";
import {
  countCopyRows,
  drillConfig,
  restorableRoles,
  withoutEmptyCopies,
} from "./backup-drill.mjs";

test("counts rows per table in a COPY data dump", () => {
  const sql = [
    'COPY "public"."walkthroughs" ("id") FROM stdin;',
    "a",
    "b",
    "\\.",
    "COPY auth.users (id) FROM stdin;",
    "\\.",
  ].join("\n");
  assert.deepEqual([...countCopyRows(sql)], [
    ["public.walkthroughs", 2],
    ["auth.users", 0],
  ]);
});

test("drops Supabase-only parameter grants and empty COPY blocks", () => {
  assert.equal(restorableRoles("CREATE ROLE x;\nGRANT SET ON PARAMETER foo TO y;"), "CREATE ROLE x;");
  assert.equal(
    withoutEmptyCopies("COPY storage.buckets_vectors (id) FROM stdin;\n\\.\nselect 1;"),
    "select 1;",
  );
});

test("the drill stack gets its own project id and ports, no seed", () => {
  const out = drillConfig(
    ['project_id = "Walkthrough"', "[db]", "port = 54322", "shadow_port = 54320", "[db.seed]", "enabled = true", "[studio]", "enabled = true"].join("\n"),
  );
  assert.match(out, /project_id = "walkthru-backup-drill"/);
  assert.match(out, /^port = 54522$/m);
  assert.match(out, /^shadow_port = 54520$/m);
  assert.doesNotMatch(out, /enabled = true/);
});
