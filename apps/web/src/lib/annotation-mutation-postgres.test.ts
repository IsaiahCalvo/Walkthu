import {buildTextMarkupStroke} from "@/components/viewer/text-markup/text-markup-model";
import { afterEach, describe, expect, it } from "vitest";
import { normalizeAnnotationMutation, parseAnnotationMutationResult } from "./annotation-mutation";
import { PGlite } from "@electric-sql/pglite";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const baselineSql = readFileSync(
  join(repoRoot, "apps/web/src/test/annotation-mutation-postgres-baseline.sql"),
  "utf8",
);

const OWNER = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const OUTSIDER = "33333333-3333-4333-8333-333333333333";
const ORG = "44444444-4444-4444-8444-444444444444";
const PERSONAL_WALKTHROUGH = "55555555-5555-4555-8555-555555555555";
const ORG_WALKTHROUGH = "66666666-6666-4666-8666-666666666666";
const OTHER_WALKTHROUGH = "77777777-7777-4777-8777-777777777777";
const FIRST = "88888888-8888-4888-8888-888888888888";
const SECOND = "99999999-9999-4999-8999-999999999999";
const ORG_ANNOTATION = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const FOREIGN = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const DELETED = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const THIRD = "26262626-2626-4626-8626-262626262626";
const PENDING_WALKTHROUGH = "17171717-1717-4717-8717-171717171717";
const PENDING_ANNOTATION = "18181818-1818-4818-8818-181818181818";
const FLOOR = "27272727-2727-4727-8727-272727272727";
const CREATED = "28282828-2828-4828-8828-282828282828";
const DELETED_TWO = "31313131-3131-4131-8131-313131313131";
const DELETED_THREE = "32323232-3232-4232-8232-323232323232";
const FLOOR_TWO = "33333334-3333-4333-8333-333333333334";
const CASED_CREATE = "abababab-abab-4bab-8bab-abababababab";
const databases: PGlite[] = [];

const canonicalStroke = {
  points: [
    { xPct: 0.1, yPct: 0.2 },
    { xPct: 0.2, yPct: 0.3 },
  ],
  geometry: {
    type: "centerline",
    segments: [
      [
        { xPct: 0.1, yPct: 0.2 },
        { xPct: 0.2, yPct: 0.3 },
      ],
      [
        { xPct: 0.8, yPct: 0.7 },
        { xPct: 0.9, yPct: 0.8 },
      ],
    ],
  },
  color: "#111111",
  opacity: 1,
  widthPx: 2,
};
const outlineOuter = [
  { xPct: 0.1, yPct: 0.1 },
  { xPct: 0.9, yPct: 0.1 },
  { xPct: 0.9, yPct: 0.9 },
  { xPct: 0.1, yPct: 0.9 },
];
const outlineStroke = {
  points: outlineOuter,
  geometry: {
    type: "outline",
    polygons: [
      [
        outlineOuter,
        [
          { xPct: 0.4, yPct: 0.4 },
          { xPct: 0.6, yPct: 0.4 },
          { xPct: 0.5, yPct: 0.6 },
        ],
      ],
    ],
  },
  color: "#1234",
  opacity: 0.75,
  widthPx: 3,
};

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe("KAL-351 annotation mutation migration", () => {
  it("exists as one additive transaction with minimum RPC grants", () => {
    const migrationName = migrationFileName();
    expect(migrationName).toBeDefined();
    if (!migrationName) return;

    const path = join(repoRoot, "supabase/migrations", migrationName);
    expect(existsSync(path)).toBe(true);
    const sql = readFileSync(path, "utf8");
    const executable = sql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("--"));
    expect(executable[0]?.toLowerCase()).toBe("begin;");
    expect(executable.at(-1)?.toLowerCase()).toBe("commit;");
    expect(sql).toMatch(/security definer/i);
    expect(sql).toMatch(/set search_path\s*=\s*''/i);
    expect(sql).toMatch(
      /revoke all on function public\.mutate_saved_annotations/i,
    );
    expect(sql).toMatch(
      /grant execute on function public\.mutate_saved_annotations[^;]+to authenticated/i,
    );
    expect(sql).not.toMatch(
      /grant execute on function public\.mutate_saved_annotations[^;]+to (?:anon|service_role)/i,
    );
    const receiptDefinition = sql.slice(
      sql.indexOf("create table private.annotation_mutation_receipts"),
      sql.indexOf("create index annotation_mutation_receipts_created_at_idx"),
    );
    expect(receiptDefinition).toContain("payload_hash bytea");
    expect(receiptDefinition).not.toMatch(/\bpayload\s+jsonb/i);
    expect(receiptDefinition).not.toMatch(/\bstroke\b/i);
    expect(sql).toMatch(
      /alter table private\.annotation_mutation_receipts enable row level security/i,
    );
    expect(sql).not.toMatch(/alter column version type bigint/i);
  });

  it("keeps the public RPC invoker-only and the privileged body private", async () => {
    const migrationName = kal358MigrationFileName();
    expect(migrationName).toBeDefined();
    if (!migrationName) return;

    const sql = readFileSync(
      join(repoRoot, "supabase/migrations", migrationName),
      "utf8",
    );
    const executable = sql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("--"));
    expect(executable[0]?.toLowerCase()).toBe("begin;");
    expect(executable.at(-1)?.toLowerCase()).toBe("commit;");
    expect(sql).toContain("set local lock_timeout = '5s'");
    expect(sql).toContain("set local statement_timeout = '2min'");
    expect(sql).toMatch(
      /alter function public\.mutate_saved_annotations\(uuid, uuid, jsonb\)\s+set schema private/i,
    );
    expect(sql).toMatch(/rename to mutate_saved_annotations_internal/i);
    expect(sql).toMatch(
      /create function public\.mutate_saved_annotations[\s\S]+security invoker/i,
    );
    expect(sql).toMatch(
      /grant execute on function\s+private\.mutate_saved_annotations_internal\(uuid, uuid, jsonb\)\s+to authenticated/i,
    );
    expect(sql).not.toMatch(
      /grant execute on function\s+(?:public\.)?mutate_saved_annotations(?:_internal)?[^;]+to (?:anon|service_role)/i,
    );
    expect(sql).toContain("notify pgrst, 'reload schema'");

    const config = readFileSync(join(repoRoot, "supabase/config.toml"), "utf8");
    const exposedSchemas = config.match(
      /\[api\][\s\S]*?schemas\s*=\s*\[([^\]]+)\]/,
    )?.[1];
    expect(exposedSchemas).toBeDefined();
    expect(exposedSchemas).not.toMatch(/private/);

    const database = await deployedDatabase();
    const boundary = await database.query<{
      publicSecurityDefiner: boolean;
      internalSecurityDefiner: boolean;
      authenticatedPublic: boolean;
      authenticatedInternal: boolean;
      anonPublic: boolean;
      anonInternal: boolean;
      servicePublic: boolean;
      serviceInternal: boolean;
    }>(`
      select
        public_function.prosecdef "publicSecurityDefiner",
        internal_function.prosecdef "internalSecurityDefiner",
        has_function_privilege(
          'authenticated', public_function.oid, 'execute'
        ) "authenticatedPublic",
        has_function_privilege(
          'authenticated', internal_function.oid, 'execute'
        ) "authenticatedInternal",
        has_function_privilege('anon', public_function.oid, 'execute')
          "anonPublic",
        has_function_privilege('anon', internal_function.oid, 'execute')
          "anonInternal",
        has_function_privilege('service_role', public_function.oid, 'execute')
          "servicePublic",
        has_function_privilege('service_role', internal_function.oid, 'execute')
          "serviceInternal"
      from pg_proc public_function
      join pg_namespace public_schema
        on public_schema.oid = public_function.pronamespace
      cross join pg_proc internal_function
      join pg_namespace internal_schema
        on internal_schema.oid = internal_function.pronamespace
      where public_schema.nspname = 'public'
        and public_function.proname = 'mutate_saved_annotations'
        and public_function.oid =
          'public.mutate_saved_annotations(uuid,uuid,jsonb)'::regprocedure
        and internal_schema.nspname = 'private'
        and internal_function.proname = 'mutate_saved_annotations_internal'
        and internal_function.oid =
          'private.mutate_saved_annotations_internal(uuid,uuid,jsonb)'::regprocedure;
    `);
    expect(boundary.rows).toEqual([
      {
        publicSecurityDefiner: false,
        internalSecurityDefiner: true,
        authenticatedPublic: true,
        authenticatedInternal: true,
        anonPublic: false,
        anonInternal: false,
        servicePublic: false,
        serviceInternal: false,
      },
    ]);
  }, 20_000);

  it("executes and returns authoritative disconnected geometry and revisions", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);
    const mutationId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    const operations = [update(FIRST, 1, canonicalStroke)];

    const first = await mutate(
      database,
      PERSONAL_WALKTHROUGH,
      mutationId,
      operations,
    );
    expect(first).toMatchObject({
      mutationId,
      annotations: [
        {
          id: FIRST,
          revision: 2,
          deletedAt: null,
          stroke: canonicalStroke,
        },
      ],
    });
    const replay = await mutate(
      database,
      PERSONAL_WALKTHROUGH,
      mutationId,
      operations,
    );
    expect(replay).toEqual(first);
    await expect(
      mutate(
        database,
        PERSONAL_WALKTHROUGH,
        "15151515-1515-4515-8515-151515151515",
        [update(FIRST, 2, outlineStroke)],
      ),
    ).resolves.toMatchObject({
      annotations: [{ revision: 3, stroke: outlineStroke }],
    });
    await expect(
      mutate(
        database,
        PERSONAL_WALKTHROUGH,
        "20202020-2020-4020-8020-202020202020",
        [{ type: "delete", annotationId: FIRST, expectedRevision: 3 }],
      ),
    ).resolves.toMatchObject({
      annotations: [
        {
          id: FIRST,
          revision: 4,
          deletedAt: expect.any(String),
        },
      ],
    });
  });

  it("enforces SQL nested and payload budgets at their boundaries", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);

    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(30), [
        update(FIRST, 1, pgCenterlineSegments(64)),
      ]),
    ).resolves.toMatchObject({ annotations: [{ revision: 2 }] });
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(31), [
        update(FIRST, 2, pgCenterlineSegments(65)),
      ]),
    ).rejects.toMatchObject({ code: "22023" });

    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(32), [
        update(FIRST, 2, pgOutlineStroke(Array(32).fill(1))),
      ]),
    ).resolves.toMatchObject({ annotations: [{ revision: 3 }] });
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(33), [
        update(FIRST, 3, pgOutlineStroke(Array(33).fill(1))),
      ]),
    ).rejects.toMatchObject({ code: "22023" });

    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(34), [
        update(FIRST, 3, pgOutlineStroke([32])),
      ]),
    ).resolves.toMatchObject({ annotations: [{ revision: 4 }] });
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(35), [
        update(FIRST, 4, pgOutlineStroke([33])),
      ]),
    ).rejects.toMatchObject({ code: "22023" });

    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(36), [
        update(FIRST, 4, pgOutlineStroke([32, 32, 32, 32])),
      ]),
    ).resolves.toMatchObject({ annotations: [{ revision: 5 }] });
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(37), [
        update(FIRST, 5, pgOutlineStroke([32, 32, 32, 32, 1])),
      ]),
    ).rejects.toMatchObject({ code: "22023" });

    const exactPointLimit = [
      update(FIRST, 5, pgCenterlinePoints(10_000, { xPct: 0, yPct: 0 })),
      update(SECOND, 1, pgCenterlinePoints(10_000, { xPct: 0, yPct: 0 })),
    ];
    expect(encodedBytes(exactPointLimit)).toBeLessThan(524_288);
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(38), exactPointLimit),
    ).resolves.toMatchObject({
      annotations: [{ revision: 6 }, { revision: 2 }],
    });

    const onePointOver = [
      update(FIRST, 6, pgCenterlinePoints(10_000, { xPct: 0, yPct: 0 })),
      update(SECOND, 2, pgCenterlinePoints(10_000, { xPct: 0, yPct: 0 })),
      update(THIRD, 1, pgCenterlinePoints(1, { xPct: 0, yPct: 0 })),
    ];
    expect(encodedBytes(onePointOver)).toBeLessThan(524_288);
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(39), onePointOver),
    ).rejects.toMatchObject({ code: "22023" });

    const oversizedJson = [
      update(
        FIRST,
        6,
        pgCenterlinePoints(10_000, {
          xPct: 0.12345678901234568,
          yPct: 0.8765432109876543,
        }),
      ),
    ];
    expect(encodedBytes(oversizedJson)).toBeGreaterThan(524_288);
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(40), oversizedJson),
    ).rejects.toMatchObject({ code: "22023" });
  }, 60_000);

  it("commits a valid mixed batch atomically and returns input order", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);
    const result = await mutate(
      database,
      PERSONAL_WALKTHROUGH,
      "21212121-2121-4121-8121-212121212121",
      [
        { type: "delete", annotationId: SECOND, expectedRevision: 1 },
        update(FIRST, 1, outlineStroke),
      ],
    );

    expect(result).toMatchObject({
      annotations: [
        { id: SECOND, revision: 2, deletedAt: expect.any(String) },
        { id: FIRST, revision: 2, deletedAt: null, stroke: outlineStroke },
      ],
    });
  });

  it("allows active organization collaborators and denies outsiders", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);
    await expect(
      mutate(
        database,
        ORG_WALKTHROUGH,
        "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
        [update(ORG_ANNOTATION, 1, canonicalStroke)],
      ),
    ).resolves.toMatchObject({ annotations: [{ revision: 2 }] });

    await becomeAuthenticated(database, OUTSIDER);
    await expect(
      mutate(
        database,
        ORG_WALKTHROUGH,
        "ffffffff-ffff-4fff-8fff-ffffffffffff",
        [update(ORG_ANNOTATION, 2, canonicalStroke)],
      ),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("keeps receipts private and RPC execution authenticated-only", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);
    await mutate(
      database,
      PERSONAL_WALKTHROUGH,
      "23232323-2323-4323-8323-232323232323",
      [update(FIRST, 1, canonicalStroke)],
    );
    await expect(
      database.query("select * from private.annotation_mutation_receipts"),
    ).rejects.toMatchObject({ code: "42501" });

    for (const role of ["anon", "service_role"] as const) {
      await becomeRole(database, role, OWNER);
      await expect(
        mutate(
          database,
          PERSONAL_WALKTHROUGH,
          role === "anon"
            ? "24242424-2424-4424-8424-242424242424"
            : "25252525-2525-4525-8525-252525252525",
          [update(FIRST, 2, canonicalStroke)],
        ),
      ).rejects.toMatchObject({ code: "42501" });
      await expect(
        database.query(
          `select private.mutate_saved_annotations_internal(
            $1::uuid, $2::uuid, $3::jsonb
          )`,
          [
            PERSONAL_WALKTHROUGH,
            role === "anon"
              ? "34343434-3434-4434-8434-343434343434"
              : "35353535-3535-4535-8535-353535353535",
            JSON.stringify([update(FIRST, 2, canonicalStroke)]),
          ],
        ),
      ).rejects.toMatchObject({ code: "42501" });
    }
  });

  // The budget includes a fresh embedded PostgreSQL fixture on cloud workers.
  it("rejects every pending scaffold actor before receipt or annotation writes", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, MEMBER);
    const memberMutation = "19191919-1919-4919-8919-191919191919";
    await expect(
      mutate(database, PENDING_WALKTHROUGH, memberMutation, [
        update(PENDING_ANNOTATION, 1, canonicalStroke),
      ]),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      database.exec(`
        update public.annotations set stroke = stroke
        where id = '${PENDING_ANNOTATION}';
      `),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      mutate(database, ORG_WALKTHROUGH, memberMutation, [
        update(ORG_ANNOTATION, 1, canonicalStroke),
      ]),
    ).resolves.toMatchObject({ annotations: [{ revision: 2 }] });

    await becomeAuthenticated(database, OWNER);
    const ownerMutation = "22222222-2222-4222-8222-222222222224";
    await expect(
      mutate(database, PENDING_WALKTHROUGH, ownerMutation, [
        update(PENDING_ANNOTATION, 1, canonicalStroke),
      ]),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      database.exec(`
        update public.annotations set stroke = stroke
        where id = '${PENDING_ANNOTATION}';
      `),
    ).rejects.toMatchObject({ code: "42501" });
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, ownerMutation, [
        update(FIRST, 1, canonicalStroke),
      ]),
    ).resolves.toMatchObject({ annotations: [{ revision: 2 }] });
    await becomeBootstrap(database);
    const pending = await database.query<{ version: number }>(
      `select version from public.annotations where id = '${PENDING_ANNOTATION}'`,
    );
    expect(pending.rows).toEqual([{ version: 1 }]);
    const receipts = await database.query<{
      mutation_id: string;
      walkthrough_id: string;
    }>(`
      select mutation_id, walkthrough_id
      from private.annotation_mutation_receipts
      where mutation_id in ('${memberMutation}', '${ownerMutation}')
      order by mutation_id
    `);
    expect(receipts.rows).toEqual([
      { mutation_id: memberMutation, walkthrough_id: ORG_WALKTHROUGH },
      { mutation_id: ownerMutation, walkthrough_id: PERSONAL_WALKTHROUGH },
    ]);
  }, 30_000);

  // Each rejection case initializes a database; the budget includes cloud fixture setup.
  it("rejects stale, foreign, deleted, missing, duplicate, and malformed batches without partial writes", async () => {
    const cases: Array<{ operations: unknown[]; code: string }> = [
      {
        operations: [
          update(FIRST, 1, canonicalStroke),
          update(SECOND, 9, canonicalStroke),
        ],
        code: "40001",
      },
      { operations: [update(FOREIGN, 1, canonicalStroke)], code: "P0002" },
      { operations: [update(DELETED, 1, canonicalStroke)], code: "P0002" },
      {
        operations: [
          update("12121212-1212-4212-8212-121212121212", 1, canonicalStroke),
        ],
        code: "P0002",
      },
      {
        operations: [
          update(FIRST, 1, canonicalStroke),
          { type: "delete", annotationId: FIRST, expectedRevision: 1 },
        ],
        code: "22023",
      },
      {
        operations: [update(FIRST, 1, { ...canonicalStroke, color: "#12345" })],
        code: "22023",
      },
      {
        operations: [
          update(FIRST, 1, {
            ...outlineStroke,
            points: [
              { xPct: 0.1, yPct: 0.1 },
              { xPct: 0.1, yPct: 0.1 },
              { xPct: 0.2, yPct: 0.2 },
            ],
            geometry: {
              type: "outline",
              polygons: [
                [
                  [
                    { xPct: 0.1, yPct: 0.1 },
                    { xPct: 0.1, yPct: 0.1 },
                    { xPct: 0.2, yPct: 0.2 },
                  ],
                ],
              ],
            },
          }),
        ],
        code: "22023",
      },
      {
        operations: [
          update(FIRST, 1, {
            ...canonicalStroke,
            points: [{ xPct: 0.3, yPct: 0.4 }],
          }),
        ],
        code: "22023",
      },
    ];

    for (const [index, testCase] of cases.entries()) {
      const database = await deployedDatabase();
      await becomeAuthenticated(database, OWNER);
      await expect(
        mutate(
          database,
          PERSONAL_WALKTHROUGH,
          `13131313-1313-4313-8313-${String(index).padStart(12, "0")}`,
          testCase.operations,
        ),
      ).rejects.toMatchObject({ code: testCase.code });
      await expect(
        mutate(
          database,
          PERSONAL_WALKTHROUGH,
          `16161616-1616-4616-8616-${String(index).padStart(12, "0")}`,
          [update(FIRST, 1, canonicalStroke)],
        ),
      ).resolves.toMatchObject({ annotations: [{ revision: 2 }] });
    }
  }, 60_000);

  it("keeps queued same-session replays deterministic and rejects key reuse", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);
    const mutationId = "14141414-1414-4414-8414-141414141414";
    const operations = [update(FIRST, 1, canonicalStroke)];
    // PGlite queues these promises on one session. True two-client concurrency
    // remains a linked-Supabase post-apply verification gate.
    const [left, right] = await Promise.all([
      mutate(database, PERSONAL_WALKTHROUGH, mutationId, operations),
      mutate(database, PERSONAL_WALKTHROUGH, mutationId, operations),
    ]);
    expect(left).toEqual(right);
    expect(left).toMatchObject({ annotations: [{ revision: 2 }] });

    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId, [
        { type: "delete", annotationId: FIRST, expectedRevision: 2 },
      ]),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId, operations),
    ).resolves.toEqual(left);
  });
});

describe("KAL-352 annotation create and restore migration", () => {
  it("is additive, bounded, hardened, and authenticated-only", () => {
    const migrationName = kal352MigrationFileName();
    expect(migrationName).toBeDefined();
    if (!migrationName) return;
    const sql = readFileSync(
      join(repoRoot, "supabase/migrations", migrationName),
      "utf8",
    );
    const executable = sql
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("--"));
    expect(executable[0]?.toLowerCase()).toBe("begin;");
    expect(executable.at(-1)?.toLowerCase()).toBe("commit;");
    expect(sql).toMatch(/security definer/i);
    expect(sql).toMatch(/set search_path\s*=\s*''/i);
    expect(sql).toMatch(/annotation_mutation_receipts_result_metadata_size/i);
    expect(sql).toMatch(/order by floor\.id\s+for share of floor/i);
    expect(sql).toMatch(
      /v_restore_points\s*:=\s*private\.annotation_restorable_stroke_point_count\(v_row\.stroke\);[\s\S]{0,500}v_total_points\s*:=\s*v_total_points\s*\+\s*v_restore_points;[\s\S]{0,200}if v_total_points > 20000/i,
    );
    expect(sql).toMatch(
      /revoke all on function public\.mutate_saved_annotations/i,
    );
    expect(sql).toMatch(
      /grant execute on function public\.mutate_saved_annotations[^;]+to authenticated/i,
    );
    expect(sql).not.toMatch(
      /grant execute on function public\.mutate_saved_annotations[^;]+to (?:anon|service_role)/i,
    );
  });

  it("creates with deterministic identity and replays after response loss", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);
    const id = mutationId(70);
    const operations = [create(CREATED, FLOOR, canonicalStroke)];
    const first = await mutate(database, PERSONAL_WALKTHROUGH, id, operations);
    expect(first).toMatchObject({
      mutationId: id,
      annotations: [
        { id: CREATED, revision: 1, deletedAt: null, stroke: canonicalStroke },
      ],
    });
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, id, operations),
    ).resolves.toEqual(first);
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, id, [
        { ...operations[0], pageIndex: 2 },
      ]),
    ).rejects.toMatchObject({ code: "22023" });
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(71), operations),
    ).rejects.toMatchObject({ code: "22023" });
    await becomeBootstrap(database);
    const rows = await database.query<{
      id: string;
      client_id: string;
      version: number;
    }>(
      `select id, client_id, version from public.annotations where id = '${CREATED}'`,
    );
    expect(rows.rows).toEqual([
      { id: CREATED, client_id: CREATED, version: 1 },
    ]);
  });

  it("restores the exact tombstone payload and replays its durable result", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);
    const id = mutationId(72);
    const operation = {
      type: "restore",
      annotationId: DELETED,
      expectedRevision: 1,
    };
    const first = await mutate(database, PERSONAL_WALKTHROUGH, id, [operation]);
    expect(first).toMatchObject({
      annotations: [
        { id: DELETED, revision: 2, deletedAt: null, stroke: canonicalStroke },
      ],
    });
    await mutate(database, PERSONAL_WALKTHROUGH, mutationId(73), [
      update(DELETED, 2, outlineStroke),
    ]);
    await mutate(database, PERSONAL_WALKTHROUGH, mutationId(74), [
      { type: "delete", annotationId: DELETED, expectedRevision: 3 },
    ]);
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, id, [operation]),
    ).resolves.toEqual(first);
  });

  it("commits create, restore, update, and delete atomically in request order", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);
    const result = await mutate(
      database,
      PERSONAL_WALKTHROUGH,
      mutationId(75),
      [
        create(CREATED, null, {
          ...canonicalStroke,
          shape: { kind: "line" },
          geometry: { type: "centerline", segments: [canonicalStroke.points] },
        }),
        { type: "restore", annotationId: DELETED, expectedRevision: 1 },
        update(FIRST, 1, outlineStroke),
        { type: "delete", annotationId: SECOND, expectedRevision: 1 },
      ],
    );
    expect(result).toMatchObject({
      annotations: [
        { id: CREATED, revision: 1, stroke: { shape: { kind: "line" } } },
        { id: DELETED, revision: 2, stroke: canonicalStroke },
        { id: FIRST, revision: 2, stroke: outlineStroke },
        { id: SECOND, revision: 2, deletedAt: expect.any(String) },
      ],
    });
  });

  // Allow the complete create/restore rejection matrix to finish on slower workers.
  it("rejects invalid create/restore targets, shape markers, duplicates, and pending/outsider writes atomically", async () => {
    const cases: Array<{ operations: unknown[]; code: string }> = [
      { operations: [create(FIRST, null, canonicalStroke)], code: "22023" },
      {
        operations: [
          { type: "restore", annotationId: FIRST, expectedRevision: 1 },
        ],
        code: "P0002",
      },
      {
        operations: [
          { type: "restore", annotationId: DELETED, expectedRevision: 9 },
        ],
        code: "40001",
      },
      {
        operations: [
          { type: "restore", annotationId: FOREIGN, expectedRevision: 1 },
        ],
        code: "P0002",
      },
      {
        operations: [
          {
            type: "restore",
            annotationId: "29292929-2929-4929-8929-292929292929",
            expectedRevision: 1,
          },
        ],
        code: "P0002",
      },
      {
        operations: [
          create(CREATED, null, canonicalStroke),
          { type: "restore", annotationId: CREATED, expectedRevision: 1 },
        ],
        code: "22023",
      },
      {
        operations: [
          create(CREATED, null, {
            ...canonicalStroke,
            shape: { kind: "line" },
          }),
        ],
        code: "22023",
      },
      {
        operations: [
          create(
            CREATED,
            "29292929-2929-4929-8929-292929292929",
            canonicalStroke,
          ),
        ],
        code: "P0002",
      },
    ];
    for (const [index, testCase] of cases.entries()) {
      const database = await deployedDatabase();
      await becomeAuthenticated(database, OWNER);
      await expect(
        mutate(
          database,
          PERSONAL_WALKTHROUGH,
          mutationId(80 + index),
          testCase.operations,
        ),
      ).rejects.toMatchObject({ code: testCase.code });
      await becomeBootstrap(database);
      const unchanged = await database.query<{ count: number }>(
        `select count(*)::integer count from public.annotations where id = '${CREATED}'`,
      );
      expect(unchanged.rows).toEqual([{ count: 0 }]);
    }

    const pending = await deployedDatabase();
    await becomeAuthenticated(pending, OWNER);
    await expect(
      mutate(pending, PENDING_WALKTHROUGH, mutationId(90), [
        create(CREATED, null, canonicalStroke),
      ]),
    ).rejects.toMatchObject({ code: "42501" });
    await becomeAuthenticated(pending, OUTSIDER);
    await expect(
      mutate(pending, PERSONAL_WALKTHROUGH, mutationId(91), [
        create(CREATED, null, canonicalStroke),
      ]),
    ).rejects.toMatchObject({ code: "42501" });
  }, 60_000);

  it("allows an active organization collaborator to create and restore", async () => {
    const database = await deployedDatabase();
    await becomeBootstrap(database);
    await database.exec(
      `insert into public.annotations(id, owner_id, organization_id, walkthrough_id, stroke, deleted_at) values ('${CREATED}', '${OWNER}', '${ORG}', '${ORG_WALKTHROUGH}', '${JSON.stringify(canonicalStroke)}', now())`,
    );
    await becomeAuthenticated(database, MEMBER);
    await expect(
      mutate(database, ORG_WALKTHROUGH, mutationId(92), [
        { type: "restore", annotationId: CREATED, expectedRevision: 1 },
      ]),
    ).resolves.toMatchObject({ annotations: [{ revision: 2 }] });
    const memberCreate = "30303030-3030-4030-8030-303030303030";
    await expect(
      mutate(database, ORG_WALKTHROUGH, mutationId(93), [
        create(memberCreate, null, canonicalStroke),
      ]),
    ).resolves.toMatchObject({
      annotations: [{ id: memberCreate, revision: 1 }],
    });
  });

  it("enforces aggregate restore points at the exact boundary before writes", async () => {
    const database = await deployedDatabase();
    const largeStroke = pgCenterlinePoints(10_000, { xPct: 0, yPct: 0 });
    await becomeBootstrap(database);
    await database.query(
      `update public.annotations set stroke = $1::jsonb where id = $2::uuid`,
      [JSON.stringify(largeStroke), DELETED],
    );
    await database.query(
      `insert into public.annotations(id, owner_id, walkthrough_id, stroke, deleted_at) values ($1::uuid, $2::uuid, $3::uuid, $4::jsonb, now()), ($5::uuid, $2::uuid, $3::uuid, $6::jsonb, now())`,
      [
        DELETED_TWO,
        OWNER,
        PERSONAL_WALKTHROUGH,
        JSON.stringify(largeStroke),
        DELETED_THREE,
        JSON.stringify(pgCenterlinePoints(1, { xPct: 0, yPct: 0 })),
      ],
    );
    await becomeAuthenticated(database, OWNER);
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(94), [
        { type: "restore", annotationId: DELETED, expectedRevision: 1 },
        { type: "restore", annotationId: DELETED_TWO, expectedRevision: 1 },
      ]),
    ).resolves.toMatchObject({
      annotations: [{ revision: 2 }, { revision: 2 }],
    });
    await mutate(database, PERSONAL_WALKTHROUGH, mutationId(95), [
      { type: "delete", annotationId: DELETED, expectedRevision: 2 },
      { type: "delete", annotationId: DELETED_TWO, expectedRevision: 2 },
    ]);
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(96), [
        { type: "restore", annotationId: DELETED, expectedRevision: 3 },
        { type: "restore", annotationId: DELETED_TWO, expectedRevision: 3 },
        { type: "restore", annotationId: DELETED_THREE, expectedRevision: 1 },
      ]),
    ).rejects.toMatchObject({ code: "22023" });
    await becomeBootstrap(database);
    const rows = await database.query<{ id: string; deleted: boolean }>(
      `select id, deleted_at is not null deleted from public.annotations where id in ('${DELETED}', '${DELETED_TWO}', '${DELETED_THREE}') order by id`,
    );
    expect(rows.rows.every((row) => row.deleted)).toBe(true);
  }, 30_000);

  it("rolls back restore when durable receipt metadata exceeds its cap", async () => {
    const database = await deployedDatabase();
    const oversizedStoredStroke = pgCenterlinePoints(10_000, {
      xPct: 0.12345678901234568,
      yPct: 0.8765432109876543,
    });
    expect(encodedBytes(oversizedStoredStroke)).toBeGreaterThan(524_288);
    await becomeBootstrap(database);
    await database.query(
      `update public.annotations set stroke = $1::jsonb where id = $2::uuid`,
      [JSON.stringify(oversizedStoredStroke), DELETED],
    );
    await becomeAuthenticated(database, OWNER);
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(97), [
        { type: "restore", annotationId: DELETED, expectedRevision: 1 },
      ]),
    ).rejects.toMatchObject({ code: "22023" });
    await becomeBootstrap(database);
    const row = await database.query<{ version: number; deleted: boolean }>(
      `select version, deleted_at is not null deleted from public.annotations where id = '${DELETED}'`,
    );
    expect(row.rows).toEqual([{ version: 1, deleted: true }]);
  }, 30_000);

  it("locks all create floors in UUID order independent of operation order", async () => {
    const database = await deployedDatabase();
    await becomeBootstrap(database);
    await database.exec(
      `insert into public.floors(id, owner_id, walkthrough_id, client_id, name) values ('${FLOOR_TWO}', '${OWNER}', '${PERSONAL_WALKTHROUGH}', 'floor-2', 'Floor 2')`,
    );
    await becomeAuthenticated(database, OWNER);
    const left = [
      create("34343434-3434-4434-8434-343434343434", FLOOR, canonicalStroke),
      create(
        "35353535-3535-4535-8535-353535353535",
        FLOOR_TWO,
        canonicalStroke,
      ),
    ];
    const right = [
      create(
        "36363636-3636-4636-8636-363636363636",
        FLOOR_TWO,
        canonicalStroke,
      ),
      create("37373737-3737-4737-8737-373737373737", FLOOR, canonicalStroke),
    ];
    // PGlite queues one-session promises; the migration's catalog/static check
    // above proves the production lock query sorts distinct floor UUIDs.
    await expect(
      Promise.all([
        mutate(database, PERSONAL_WALKTHROUGH, mutationId(98), left),
        mutate(database, PERSONAL_WALKTHROUGH, mutationId(99), right),
      ]),
    ).resolves.toHaveLength(2);
  });

  it("rejects restoring a tombstone anchored to a deleted floor", async () => {
    const database = await deployedDatabase();
    await becomeBootstrap(database);
    await database.exec(
      `update public.annotations set floor_id = '${FLOOR}' where id = '${DELETED}'; update public.floors set deleted_at = now() where id = '${FLOOR}';`,
    );
    await becomeAuthenticated(database, OWNER);
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(100), [
        { type: "restore", annotationId: DELETED, expectedRevision: 1 },
      ]),
    ).rejects.toMatchObject({ code: "P0002" });
  });

  it("canonicalizes uppercase UUID output and rejects case-variant duplicates", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);
    const result = await mutate(
      database,
      PERSONAL_WALKTHROUGH.toUpperCase(),
      mutationId(101).toUpperCase(),
      [create(CASED_CREATE.toUpperCase(), null, canonicalStroke)],
    );
    expect(result).toMatchObject({
      mutationId: mutationId(101),
      annotations: [{ id: CASED_CREATE }],
    });
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(102), [
        create("acacacac-acac-4cac-8cac-acacacacacac", null, canonicalStroke),
        create("ACACACAC-ACAC-4CAC-8CAC-ACACACACACAC", null, canonicalStroke),
      ]),
    ).rejects.toMatchObject({ code: "22023" });
  });

  it("restores and replays a bounded legacy flat stroke without rewriting storage", async () => {
    const database = await deployedDatabase();
    const legacyStroke = {
      points: canonicalStroke.points,
      color: canonicalStroke.color,
      opacity: canonicalStroke.opacity,
      widthPx: canonicalStroke.widthPx,
    };
    await becomeBootstrap(database);
    await database.query(
      `update public.annotations set stroke = $1::jsonb where id = $2::uuid`,
      [JSON.stringify(legacyStroke), DELETED],
    );
    await becomeAuthenticated(database, OWNER);
    const id = mutationId(103);
    const operation = {
      type: "restore",
      annotationId: DELETED,
      expectedRevision: 1,
    };
    const first = await mutate(database, PERSONAL_WALKTHROUGH, id, [operation]);
    expect(first).toMatchObject({ annotations: [{ stroke: legacyStroke }] });
    expect(
      (first.annotations as Array<{ stroke: object }>)[0]?.stroke,
    ).not.toHaveProperty("geometry");
    await mutate(database, PERSONAL_WALKTHROUGH, mutationId(104), [
      update(DELETED, 2, canonicalStroke),
    ]);
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, id, [operation]),
    ).resolves.toEqual(first);
  });

  it("fails closed on a malformed stored legacy tombstone", async () => {
    const database = await deployedDatabase();
    await becomeBootstrap(database);
    await database.query(
      `update public.annotations set stroke = $1::jsonb where id = $2::uuid`,
      [
        JSON.stringify({
          points: [{ xPct: 2, yPct: 0 }],
          color: "#111111",
          opacity: 1,
          widthPx: 2,
        }),
        DELETED,
      ],
    );
    await becomeAuthenticated(database, OWNER);
    await expect(
      mutate(database, PERSONAL_WALKTHROUGH, mutationId(105), [
        { type: "restore", annotationId: DELETED, expectedRevision: 1 },
      ]),
    ).rejects.toMatchObject({ code: "22023" });
  });
});

describe("Survey annotation storage parity", () => {
  it("round-trips formatted callout leaders through create, edit and restore without weakening validation", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);
    const points = [{ xPct: .4, yPct: .4 }, { xPct: .6, yPct: .4 }, { xPct: .6, yPct: .5 }, { xPct: .4, yPct: .5 }, { xPct: .4, yPct: .4 }];
    const leader = [{ xPct: .4, yPct: .45 }, { xPct: .3, yPct: .4 }, { xPct: .2, yPct: .2 }];
    const stroke = { ...canonicalStroke, points, locked: true, order: 4096, geometry: { type: "centerline", segments: [points, leader] }, text: { kind: "callout", value: "Inspect wall", fontSizePx: 14,
      format: { fontFamily: "Courier New", bold: true, italic: true, underline: true, strike: false, textAlign: "center", verticalAlign: "middle", arrowheadStyle: "vShape", fillColor: "transparent", borderWidth: 2 } } };
    const operations = [create(CREATED, FLOOR, stroke)];
    const normalized = normalizeAnnotationMutation({walkthroughId: PERSONAL_WALKTHROUGH, mutationId: mutationId(620), operations});
    expect(normalized.ok).toBe(true);
    if (!normalized.ok) throw new Error(normalized.reason);
    const response = await mutate(database, PERSONAL_WALKTHROUGH, mutationId(620), operations);
    // PostgreSQL's JSONB field ordering must survive the same parser used by the server action.
    expect(parseAnnotationMutationResult(normalized.value, response)).toMatchObject({ok:true, annotations:[{id: CREATED}]});
    const edited = { ...stroke, text: { ...stroke.text, format: { ...stroke.text.format, bold: false } } };
    await mutate(database, PERSONAL_WALKTHROUGH, mutationId(621), [update(CREATED, 1, edited)]);
    for (const [index, invalid] of [
      { ...edited, text: { ...edited.text, format: { bold: "true" } } },
      { ...edited, text: { ...edited.text, format: { fontFamily: "Arial; color: red" } } },
      { ...edited, geometry: { type: "centerline", segments: [points, [...leader, leader[0]]] } },
      { ...edited, geometry: { type: "centerline", segments: [points, [leader[0], leader[1], { xPct: 3, yPct: .2 }]] } },
      { ...edited, text: { ...edited.text, kind: "text" } },
      { ...edited, locked: "true" },
      { ...edited, order: .5 },
      { ...edited, order: 1000000001 },
    ].entries()) await expect(mutate(database, PERSONAL_WALKTHROUGH, mutationId(622 + index), [update(CREATED, 2, invalid)])).rejects.toMatchObject({ code: "22023" });
    await mutate(database, PERSONAL_WALKTHROUGH, mutationId(630), [{ type: "delete", annotationId: CREATED, expectedRevision: 2 }]);
    await mutate(database, PERSONAL_WALKTHROUGH, mutationId(631), [{ type: "restore", annotationId: CREATED, expectedRevision: 3 }]);
    const saved = await database.query<{ stroke: typeof edited }>("select stroke from public.annotations where id=$1", [CREATED]);
    expect(saved.rows[0]?.stroke).toEqual(edited);
  });

  it("creates, edits, deletes and restores text through the authenticated mutation RPC", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);
    const points = [{ xPct: 0.1, yPct: 0.2 }, { xPct: 0.4, yPct: 0.2 }, { xPct: 0.4, yPct: 0.4 }, { xPct: 0.1, yPct: 0.4 }, { xPct: 0.1, yPct: 0.2 }];
    const stroke = { ...canonicalStroke, points, geometry: { type: "centerline", segments: [points] }, text: { kind: "text", value: "Room 201", fontSizePx: 16 } };
    expect(await mutate(database, PERSONAL_WALKTHROUGH, mutationId(601), [create(CREATED, FLOOR, stroke)])).toMatchObject({ annotations: [{ id: CREATED }] });
    const edited = { ...stroke, text: { ...stroke.text, value: "Room 202", fontSizePx: 24 } };
    expect(await mutate(database, PERSONAL_WALKTHROUGH, mutationId(602), [update(CREATED, 1, edited)])).toMatchObject({ annotations: [{ id: CREATED }] });
    expect(await mutate(database, PERSONAL_WALKTHROUGH, mutationId(603), [{ type: "delete", annotationId: CREATED, expectedRevision: 2 }])).toMatchObject({ annotations: [{ id: CREATED }] });
    expect(await mutate(database, PERSONAL_WALKTHROUGH, mutationId(604), [{ type: "restore", annotationId: CREATED, expectedRevision: 3 }])).toMatchObject({ annotations: [{ id: CREATED }] });
    const saved = await database.query<{ stroke: typeof edited }>("select stroke from public.annotations where id = $1", [CREATED]);
    expect(saved.rows[0]?.stroke).toEqual(edited);
  });

  it("accepts styled shapes but rejects malformed text/style payloads without writing", async () => {
    const database = await deployedDatabase();
    await becomeAuthenticated(database, OWNER);
    const points = [{ xPct: 0.1, yPct: 0.2 }, { xPct: 0.4, yPct: 0.4 }];
    const stroke = { ...canonicalStroke, points, geometry: { type: "centerline", segments: [points] }, shape: { kind: "line" }, lineStyle: "dashed" };
    expect(await mutate(database, PERSONAL_WALKTHROUGH, mutationId(610), [create(CREATED, FLOOR, stroke)])).toMatchObject({ annotations: [{ id: CREATED }] });
    for (const [index, invalid] of [{ ...stroke, lineStyle: "invalid" }, { ...stroke, text: { kind: "text", value: "", fontSizePx: 16 } }, { ...stroke, text: { kind: "text", value: "test", fontSizePx: 201 } }].entries()) {
      await expect(mutate(database, PERSONAL_WALKTHROUGH, mutationId(611 + index), [update(CREATED, 1, invalid)])).rejects.toMatchObject({ code: "22023" });
    }
  });
});

function migrationFileName(): string | undefined {
  return readdirSync(join(repoRoot, "supabase/migrations")).find((name) =>
    name.endsWith("_kal_351_annotation_mutation_contract.sql"),
  );
}

function kal352MigrationFileName(): string | undefined {
  return readdirSync(join(repoRoot, "supabase/migrations")).find((name) =>
    name.endsWith("_kal_352_annotation_create_restore_contract.sql"),
  );
}

function kal358MigrationFileName(): string | undefined {
  return readdirSync(join(repoRoot, "supabase/migrations")).find((name) =>
    name.endsWith("_kal_358_rpc_invoker_entrypoint.sql"),
  );
}

async function deployedDatabase(): Promise<PGlite> {
  const database = new PGlite();
  databases.push(database);
  await database.exec(baselineSql);
  await database.exec(`
    insert into public.organizations(id, created_by)
    values ('${ORG}', '${OWNER}');
    insert into public.organization_members(organization_id, user_id, role, status)
    values
      ('${ORG}', '${OWNER}', 'owner', 'active'),
      ('${ORG}', '${MEMBER}', 'member', 'active');
    insert into public.walkthroughs(id, owner_id, organization_id)
    values
      ('${PERSONAL_WALKTHROUGH}', '${OWNER}', null),
      ('${ORG_WALKTHROUGH}', '${OWNER}', '${ORG}'),
      ('${OTHER_WALKTHROUGH}', '${OUTSIDER}', null),
      ('${PENDING_WALKTHROUGH}', '${OWNER}', '${ORG}');
    insert into public.floors(id, owner_id, walkthrough_id, client_id, name)
    values ('${FLOOR}', '${OWNER}', '${PERSONAL_WALKTHROUGH}', 'floor-1', 'Floor 1');
    insert into private.walkthrough_upload_scaffolds(
      walkthrough_id, actor_id, status
    ) values ('${PENDING_WALKTHROUGH}', '${OWNER}', 'pending');
    insert into public.annotations(
      id, owner_id, organization_id, walkthrough_id, stroke, deleted_at
    ) values
      ('${FIRST}', '${OWNER}', null, '${PERSONAL_WALKTHROUGH}', '${JSON.stringify(canonicalStroke)}', null),
      ('${SECOND}', '${OWNER}', null, '${PERSONAL_WALKTHROUGH}', '${JSON.stringify(canonicalStroke)}', null),
      ('${THIRD}', '${OWNER}', null, '${PERSONAL_WALKTHROUGH}', '${JSON.stringify(canonicalStroke)}', null),
      ('${ORG_ANNOTATION}', '${OWNER}', '${ORG}', '${ORG_WALKTHROUGH}', '${JSON.stringify(canonicalStroke)}', null),
      ('${FOREIGN}', '${OUTSIDER}', null, '${OTHER_WALKTHROUGH}', '${JSON.stringify(canonicalStroke)}', null),
      ('${DELETED}', '${OWNER}', null, '${PERSONAL_WALKTHROUGH}', '${JSON.stringify(canonicalStroke)}', now()),
      ('${PENDING_ANNOTATION}', '${OWNER}', '${ORG}', '${PENDING_WALKTHROUGH}', '${JSON.stringify(canonicalStroke)}', null);
  `);
  const migrationName = migrationFileName();
  if (!migrationName) throw new Error("KAL-351 migration missing");
  await database.exec(
    readFileSync(join(repoRoot, "supabase/migrations", migrationName), "utf8"),
  );
  const kal352Migration = kal352MigrationFileName();
  if (!kal352Migration) throw new Error("KAL-352 migration missing");
  await database.exec(
    readFileSync(
      join(repoRoot, "supabase/migrations", kal352Migration),
      "utf8",
    ),
  );
  await installKal358Prerequisites(database);
  const kal358Migration = kal358MigrationFileName();
  if (!kal358Migration) throw new Error("KAL-358 migration missing");
  await database.exec(
    readFileSync(
      join(repoRoot, "supabase/migrations", kal358Migration),
      "utf8",
    ),
  );
  const surveyMigration = readdirSync(join(repoRoot, "supabase/migrations")).find(name => name.endsWith("_survey_annotation_text_and_line_style.sql"));
  if (!surveyMigration) throw new Error("Survey annotation validator migration missing");
  await database.exec(readFileSync(join(repoRoot, "supabase/migrations", surveyMigration), "utf8"));
  const calloutMigration = readdirSync(join(repoRoot, "supabase/migrations")).find(name => name.endsWith("_survey_callout_text_format.sql"));
  if (!calloutMigration) throw new Error("Survey callout/text migration missing");
  await database.exec(readFileSync(join(repoRoot, "supabase/migrations", calloutMigration), "utf8"));
  await database.exec(readFileSync(join(repoRoot, "supabase/migrations/20261024183200_survey_native_text_markup_validation.sql"), "utf8"));
  await database.exec(readFileSync(join(repoRoot, "supabase/migrations/20261024190000_survey_shape_measure_validation.sql"), "utf8"));
  await database.exec(readFileSync(join(repoRoot,"supabase/migrations/20261025170000_selected_native_stack_order.sql"),"utf8"));
  return database;
}

async function installKal358Prerequisites(database: PGlite) {
  await database.exec(`
    create table private.audio_upload_rollout_config (
      singleton boolean primary key,
      enforce_reservations boolean not null,
      contract_enforced_at timestamptz
    );
    insert into private.audio_upload_rollout_config
      (singleton, enforce_reservations, contract_enforced_at)
    values (true, true, now());

    create or replace function private.current_user_can_write_walkthrough(
      p_walkthrough_id uuid
    )
    returns boolean
    language sql
    stable
    set search_path = ''
    as $$ select p_walkthrough_id is not null $$;

    create policy walkthroughs_canonical_insert on public.walkthroughs
      for insert to authenticated
      with check (
        owner_id = (select auth.uid())
        and (
          organization_id is null
          or exists (
            select 1 from public.organization_members member
            where member.organization_id = walkthroughs.organization_id
              and member.user_id = (select auth.uid())
              and member.status = 'active'
          )
        )
      );
    create policy walkthroughs_canonical_update on public.walkthroughs
      for update to authenticated
      using (private.current_user_can_write_walkthrough(id))
      with check (private.current_user_can_write_walkthrough(id));
  `);
}

async function becomeAuthenticated(database: PGlite, actorId: string) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '${actorId}', false);
    set session authorization authenticated;
  `);
}

async function becomeRole(
  database: PGlite,
  role: "anon" | "service_role",
  actorId: string,
) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '${actorId}', false);
    set session authorization ${role};
  `);
}

async function becomeBootstrap(database: PGlite) {
  await database.exec(`
    reset session authorization;
    set session authorization postgres;
  `);
}

function update(
  annotationId: string,
  expectedRevision: number,
  stroke: unknown,
) {
  return { type: "update", annotationId, expectedRevision, stroke };
}

function create(annotationId: string, floorId: string | null, stroke: unknown) {
  return {
    type: "create",
    annotationId,
    floorId,
    pageIndex: 0,
    kind: "pen",
    stroke,
  };
}

function mutationId(index: number) {
  return `${index.toString(16).padStart(8, "0")}-3333-4333-8333-333333333333`;
}

function pgCenterlineSegments(segmentCount: number) {
  const segments = Array.from({ length: segmentCount }, (_, index) => [
    { xPct: index / Math.max(segmentCount, 1), yPct: 0 },
  ]);
  return {
    ...canonicalStroke,
    points: segments[0],
    geometry: { type: "centerline", segments },
  };
}

function pgCenterlinePoints(
  pointCount: number,
  point: { xPct: number; yPct: number },
) {
  const first = [point];
  const remainder = Array.from(
    { length: Math.max(pointCount - 1, 0) },
    () => point,
  );
  return {
    ...canonicalStroke,
    points: first,
    geometry: {
      type: "centerline",
      segments: remainder.length > 0 ? [first, remainder] : [first],
    },
  };
}

function pgOutlineStroke(ringsByPolygon: number[]) {
  const ring = [
    { xPct: 0, yPct: 0 },
    { xPct: 1, yPct: 0 },
    { xPct: 0, yPct: 1 },
  ];
  const polygons = ringsByPolygon.map((ringCount) =>
    Array.from({ length: ringCount }, () => ring),
  );
  return {
    ...canonicalStroke,
    points: ring,
    geometry: { type: "outline", polygons },
  };
}

function encodedBytes(value: unknown) {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

async function mutate(
  database: PGlite,
  walkthroughId: string,
  mutationId: string,
  operations: unknown[],
): Promise<Record<string, unknown>> {
  const result = await database.query<{ result: Record<string, unknown> }>(
    `select public.mutate_saved_annotations($1::uuid, $2::uuid, $3::jsonb) result`,
    [walkthroughId, mutationId, JSON.stringify(operations)],
  );
  return result.rows[0]!.result;
}


describe("native text markup persistence",()=>{
 it("round trips native text markup through authenticated create update delete restore",async()=>{
  const database=await deployedDatabase();await becomeAuthenticated(database,OWNER);
  const quads=[[{xPct:.1,yPct:.2},{xPct:.4,yPct:.2},{xPct:.1,yPct:.3},{xPct:.4,yPct:.3}]] as import("./annotation-text-markup").TextMarkupQuad[];
  const stroke=buildTextMarkupStroke({kind:'highlight',quads,text:'Native selected text',overlapMode:'layered'});
  const result=await mutate(database,PERSONAL_WALKTHROUGH,mutationId(800),[create(CREATED,FLOOR,stroke)]);
  expect(result).toMatchObject({annotations:[{id:CREATED,stroke}]});
  const edited={...stroke,textMarkup:{...stroke.textMarkup!,overlapMode:'uniform' as const}};
  await mutate(database,PERSONAL_WALKTHROUGH,mutationId(801),[update(CREATED,1,edited)]);
  for(const [i,textMarkup]of [
   {...edited.textMarkup,quads:[quads[0].slice(0,3)]},
   {...edited.textMarkup,quads:[[{xPct:-.1,yPct:.2},...quads[0].slice(1)]]},
   {...edited.textMarkup,applied:true},
   {...edited.textMarkup,kind:'link',url:'javascript:alert(1)'},
   {...edited.textMarkup,kind:'link',pageNumber:0},
   {...edited.textMarkup,overlapMode:'bad'},
   {...edited.textMarkup,unexpected:1},
  ].entries())await expect(mutate(database,PERSONAL_WALKTHROUGH,mutationId(810+i),[update(CREATED,2,{...edited,textMarkup})])).rejects.toMatchObject({code:'22023'});
  await mutate(database,PERSONAL_WALKTHROUGH,mutationId(830),[{type:'delete',annotationId:CREATED,expectedRevision:2}]);
  await mutate(database,PERSONAL_WALKTHROUGH,mutationId(831),[{type:'restore',annotationId:CREATED,expectedRevision:3}]);
  const saved=await database.query<{stroke:typeof edited}>("select stroke from public.annotations where id=$1",[CREATED]);expect(saved.rows[0]?.stroke).toEqual(edited);
 });
});

it('persists stable virtual page destinations and rejects malformed identity metadata',async()=>{
 const database=await deployedDatabase();await becomeAuthenticated(database,OWNER);
 const pageTarget={floorId:FLOOR,assetId:FIRST,pageIndex:1000001};
 const stroke=buildTextMarkupStroke({kind:'link',quads:[[{xPct:.1,yPct:.2},{xPct:.4,yPct:.2},{xPct:.1,yPct:.3},{xPct:.4,yPct:.3}]],text:'link',pageTarget});
 expect(await mutate(database,PERSONAL_WALKTHROUGH,mutationId(840),[create(CREATED,FLOOR,stroke)])).toMatchObject({annotations:[{stroke}]});
 for(const [i,bad] of [{...pageTarget,pageIndex:2147483648},{...pageTarget,pageIndex:-1},{...pageTarget,assetId:''},{...pageTarget,extra:1}].entries())await expect(mutate(database,PERSONAL_WALKTHROUGH,mutationId(841+i),[update(CREATED,1,{...stroke,textMarkup:{...stroke.textMarkup,pageTarget:bad}})])).rejects.toMatchObject({code:'22023'});
 await mutate(database,PERSONAL_WALKTHROUGH,mutationId(850),[{type:'delete',annotationId:CREATED,expectedRevision:1}]);
 await mutate(database,PERSONAL_WALKTHROUGH,mutationId(851),[{type:'restore',annotationId:CREATED,expectedRevision:2}]);
 const saved=await database.query<{stroke:typeof stroke}>('select stroke from public.annotations where id=$1',[CREATED]);expect(saved.rows[0]?.stroke).toEqual(stroke);
});

describe('Survey shapes and page measurement scale persistence',()=>{
 it('round trips filled cloud polygons, measured length, empty-page scale and history restore',async()=>{
  const db=await deployedDatabase();await becomeAuthenticated(db,OWNER);
  const points=[{xPct:.1,yPct:.1},{xPct:.8,yPct:.1},{xPct:.8,yPct:.7},{xPct:.1,yPct:.1}];
  const scale={ptPerUnit:18,unit:'ft',label:'1/4" = 1\''};
  const stroke={...canonicalStroke,points,geometry:{type:'centerline',segments:[points]},shape:{kind:'polygon',fillColor:'#ff0000',fillOpacity:.25,cloudIntensity:7},lineStyle:'cloud',opacity:.7,measure:{kind:'area',scale}};
  expect(normalizeAnnotationMutation({walkthroughId:PERSONAL_WALKTHROUGH,mutationId:mutationId(180),operations:[create(CREATED,null,stroke)]}).ok).toBe(true);
  await mutate(db,PERSONAL_WALKTHROUGH,mutationId(180),[create(CREATED,null,stroke)]);
  await mutate(db,PERSONAL_WALKTHROUGH,mutationId(181),[{type:'delete',annotationId:CREATED,expectedRevision:1}]);
  expect(await mutate(db,PERSONAL_WALKTHROUGH,mutationId(182),[{type:'restore',annotationId:CREATED,expectedRevision:2}])).toMatchObject({annotations:[{stroke}]});
  const hidden={...canonicalStroke,points:[{xPct:0,yPct:0},{xPct:0,yPct:0}],geometry:{type:'centerline',segments:[[{xPct:0,yPct:0},{xPct:0,yPct:0}]]},opacity:0,locked:true,pageScale:scale};
  await mutate(db,PERSONAL_WALKTHROUGH,mutationId(183),[update(FIRST,1,hidden)]);
  const line={...canonicalStroke,geometry:{type:'centerline',segments:[canonicalStroke.points]},shape:{kind:'line',arrowheadStyle:'openCircle',startArrowheadStyle:'openCircle'},measure:{kind:'length',scale}};
  await mutate(db,PERSONAL_WALKTHROUGH,mutationId(184),[update(SECOND,1,line)]);
  for(const bad of [{...stroke,shape:{...stroke.shape,cloudIntensity:21}},{...stroke,shape:{...stroke.shape,alien:1}},{...stroke,measure:{kind:'length',scale}},{...hidden,pageScale:{...scale,ptPerUnit:0}},{...hidden,pageScale:{...scale,unit:'wat'}},{...hidden,opacity:1},{...line,shape:{...line.shape,fillOpacity:.5}}]){
   await expect(mutate(db,PERSONAL_WALKTHROUGH,mutationId(185),[update(FIRST,2,bad)])).rejects.toMatchObject({code:'22023'});
  }
 });
});

it('persists cloud text and callout borders and rejects invalid intensity',async()=>{
 const db=await deployedDatabase();await becomeAuthenticated(db,OWNER);
 const points=[{xPct:.4,yPct:.4},{xPct:.6,yPct:.4},{xPct:.6,yPct:.5},{xPct:.4,yPct:.5},{xPct:.4,yPct:.4}];
 for(const [i,kind] of ['text','callout'].entries()){
  const stroke={...canonicalStroke,points,lineStyle:'cloud',geometry:{type:'centerline',segments:kind==='callout'?[points,[{xPct:.4,yPct:.45},{xPct:.3,yPct:.4},{xPct:.2,yPct:.2}]]:[points]},text:{kind,value:'Cloud note',fontSizePx:14,format:{cloudIntensity:9,fillColor:'#abcdef',fillOpacity:.4,borderOpacity:.3,borderWidth:3}}};
  expect(normalizeAnnotationMutation({walkthroughId:PERSONAL_WALKTHROUGH,mutationId:mutationId(190+i),operations:[update(FIRST,1+i,stroke)]}).ok).toBe(true);
  expect(await mutate(db,PERSONAL_WALKTHROUGH,mutationId(190+i),[update(FIRST,1+i,stroke)])).toMatchObject({annotations:[{stroke}]});
  for(const cloudIntensity of [0,21,'2',null])await expect(mutate(db,PERSONAL_WALKTHROUGH,mutationId(195+i),[update(FIRST,2+i,{...stroke,text:{...stroke.text,format:{...stroke.text.format,cloudIntensity}}})])).rejects.toMatchObject({code:'22023'});
 }
});

describe('common native stack persistence',()=>{
 it('accepts bounded fractional order, preserves it for legacy clients, and rejects invalid orders',async()=>{
  const database=await deployedDatabase();await becomeAuthenticated(database,OWNER);
  await mutate(database,PERSONAL_WALKTHROUGH,mutationId(950),[create(CREATED,FLOOR,{...canonicalStroke,stackOrder:-512.5})]);
  await mutate(database,PERSONAL_WALKTHROUGH,mutationId(951),[update(CREATED,1,{...canonicalStroke,color:'#ff0000'})]);
  expect((await database.query(`select stroke->'stackOrder' value from public.annotations where id=$1`,[CREATED])).rows).toEqual([{value:-512.5}]);
  for(const [i,value] of [1000000001,'NaN',null].entries())await expect(mutate(database,PERSONAL_WALKTHROUGH,mutationId(952+i),[update(CREATED,2,{...canonicalStroke,stackOrder:value})])).rejects.toMatchObject({code:'22023'});
 });
});
