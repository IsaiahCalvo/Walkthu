import { afterEach, describe, expect, it } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILTIN_TRANSCRIPT_CLEANUP_RULES } from "./transcript-cleanup";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const migrationSql = readFileSync(
  join(
    repoRoot,
    "supabase/migrations/20260714134000_kal_37_transcript_cleanup_profiles.sql",
  ),
  "utf8",
);

const ORG = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const OWNER = "11111111-1111-4111-8111-111111111111";
const MEMBER = "22222222-2222-4222-8222-222222222222";
const OUTSIDER = "33333333-3333-4333-8333-333333333333";
const PERSONAL_WALKTHROUGH = "44444444-4444-4444-8444-444444444444";
const ORG_WALKTHROUGH = "55555555-5555-4555-8555-555555555555";
const PERSONAL_RECORDING = "66666666-6666-4666-8666-666666666666";
const ORG_RECORDING = "77777777-7777-4777-8777-777777777777";
const PERSONAL_TRANSCRIPT = "88888888-8888-4888-8888-888888888888";
const SECOND_PERSONAL_TRANSCRIPT = "18181818-1818-4818-8818-181818181818";
const ORG_TRANSCRIPT = "99999999-9999-4999-8999-999999999999";
const RAW_TRANSCRIPT = "abababab-abab-4bab-8bab-abababababab";
const JOB = "cdcdcdcd-cdcd-4dcd-8dcd-cdcdcdcdcdcd";
const ATTEMPT = "dededede-dede-4ede-8ede-dededededede";
const databases: PGlite[] = [];

afterEach(async () => {
  await Promise.all(databases.splice(0).map((database) => database.close()));
});

describe("KAL-37 transcript cleanup persistence", () => {
  it("keeps one SQL built-in manifest in exact parity with the runtime", async () => {
    expect(migrationSql).toContain(
      "create or replace function private.transcript_cleanup_builtin_rules",
    );
    const database = await deployedDatabase();
    await becomeServiceRole(database);
    const sqlBuiltins = await database.query<{
      rule_identifier: string;
      source_text: string;
      source_key: string;
      replacement_text: string;
      replacement_key: string;
    }>(`
      select rule_identifier, source_text, source_key, replacement_text,
        replacement_key
      from private.transcript_cleanup_builtin_rules()
      order by rule_identifier
    `);
    const runtimeBuiltins = BUILTIN_TRANSCRIPT_CLEANUP_RULES.map((rule) => ({
      rule_identifier: rule.id,
      source_text: rule.sourceText,
      source_key: normalizedRuleKey(rule.sourceText),
      replacement_text: rule.replacementText,
      replacement_key: normalizedRuleKey(rule.replacementText),
    })).sort((left, right) =>
      left.rule_identifier.localeCompare(right.rule_identifier),
    );

    expect(sqlBuiltins.rows).toEqual(runtimeBuiltins);
    expect(migrationSql.match(/'builtin:vercada'/g)).toHaveLength(1);
  });

  it("indexes every application foreign key used for tenant and cascade lookups", async () => {
    const database = await deployedDatabase();
    const indexes = await one<{
      organization_index: boolean;
      recording_index: boolean;
    }>(
      database,
      `select
        to_regclass(
          'public.transcript_cleanup_applications_organization_idx'
        ) is not null organization_index,
        to_regclass(
          'public.transcript_cleanup_applications_recording_idx'
        ) is not null recording_index`,
    );
    expect(indexes).toEqual({
      organization_index: true,
      recording_index: true,
    });
  });

  it("enforces actor integrity and removes owner-scoped cleanup data with the user", async () => {
    const database = await deployedDatabase();
    await becomeServiceRole(database);
    await database.exec(
      saveEditSql({
        actorId: OWNER,
        walkthroughId: PERSONAL_WALKTHROUGH,
        transcriptId: PERSONAL_TRANSCRIPT,
        expectedRevision: 1,
        correction: {
          sourceText: "server box",
          replacementText: "Command Connector",
        },
      }),
    );
    const personalRule = await one<{ id: string }>(
      database,
      "select id from public.transcript_cleanup_rules where source_key = 'server box'",
    );
    await database.exec(
      publicationSql({
        rawId: "15151515-1515-4515-8515-151515151515",
        cleanedId: "16161616-1616-4616-8616-161616161616",
        applications: [
          {
            ruleId: personalRule.id,
            ruleSource: "personal",
            sourceText: "server box",
            replacementText: "Command Connector",
            matchedText: "server box",
            startOffset: 0,
            endOffset: 10,
          },
        ],
      }),
    );

    await expect(
      database.exec(`
        insert into public.transcript_cleanup_profiles(
          owner_id, organization_id, scope, name
        ) values (
          '17171717-1717-4717-8717-171717171717', null, 'personal', 'Missing user'
        )
      `),
    ).rejects.toThrow();

    await database.exec(`
      insert into public.transcript_cleanup_profiles(
        owner_id, organization_id, scope, name
      ) values (null, '${ORG}', 'organization', 'Organization corrections');
      insert into public.transcript_cleanup_rules(
        profile_id, created_by, source_text, source_key, replacement_text
      )
      select id, '${OWNER}', 'east data', 'east data', 'Eastern Datacom'
      from public.transcript_cleanup_profiles
      where organization_id = '${ORG}';
    `);

    await database.exec("reset session authorization");
    await database.exec(`delete from auth.users where id = '${OWNER}'`);
    const remaining = await one<{
      personal_profiles: number;
      applications: number;
      organization_profiles: number;
      organization_rules: number;
    }>(
      database,
      `select
        (select count(*)::integer from public.transcript_cleanup_profiles
          where owner_id = '${OWNER}') personal_profiles,
        (select count(*)::integer from public.transcript_cleanup_applications
          where owner_id = '${OWNER}') applications,
        (select count(*)::integer from public.transcript_cleanup_profiles
          where organization_id = '${ORG}') organization_profiles,
        (select count(*)::integer from public.transcript_cleanup_rules rule
          join public.transcript_cleanup_profiles profile
            on profile.id = rule.profile_id
          where profile.organization_id = '${ORG}') organization_rules`,
    );
    expect(remaining).toEqual({
      personal_profiles: 0,
      applications: 0,
      organization_profiles: 1,
      organization_rules: 1,
    });
  });

  it("isolates personal rules while sharing organization rules with active members", async () => {
    const database = await deployedDatabase();
    await becomeServiceRole(database);

    const saved = await one<{ saved_correction_count: number }>(
      database,
      saveEditSql({
        actorId: OWNER,
        walkthroughId: PERSONAL_WALKTHROUGH,
        transcriptId: PERSONAL_TRANSCRIPT,
        expectedRevision: 1,
        correction: {
          sourceText: "server box",
          replacementText: "Command Connector",
        },
      }),
    );
    expect(saved.saved_correction_count).toBe(1);

    await database.exec(`
      insert into public.transcript_cleanup_profiles(
        owner_id, organization_id, scope, name
      ) values
        ('${OUTSIDER}', null, 'personal', 'Outsider corrections'),
        (null, '${ORG}', 'organization', 'Organization corrections');
      insert into public.transcript_cleanup_rules(
        profile_id, created_by, source_text, source_key, replacement_text,
        priority
      )
      select profile.id, '${OWNER}', candidate.source_text,
        candidate.source_key, candidate.replacement_text, 25
      from public.transcript_cleanup_profiles profile
      cross join (values
        ('east data', 'east data', 'Eastern Datacom'),
        ('server box', 'server box', 'Organization Connector')
      ) candidate(source_text, source_key, replacement_text)
      where profile.organization_id = '${ORG}';
      insert into public.transcript_cleanup_rules(
        profile_id, created_by, source_text, source_key, replacement_text,
        priority
      )
      select id, owner_id, 'private term', 'private term', 'Private Product', 10
      from public.transcript_cleanup_profiles
      where owner_id = '${OUTSIDER}' and scope = 'personal';
    `);

    await becomeAuthenticated(database, MEMBER);
    const memberVisible = await database.query<{
      source_key: string;
    }>("select source_key from public.transcript_cleanup_rules order by source_key");
    expect(memberVisible.rows.map((row) => row.source_key)).toEqual([
      "east data",
      "server box",
    ]);

    await becomeAuthenticated(database, OWNER);
    const ownerVisible = await database.query<{ source_key: string }>(
      "select source_key from public.transcript_cleanup_rules order by source_key",
    );
    expect(ownerVisible.rows.map((row) => row.source_key)).toEqual([
      "east data",
      "server box",
      "server box",
    ]);

    await becomeServiceRole(database);
    const effective = await database.query<{
      source_text: string;
      scope: string;
    }>(
      `select source_text, scope
       from public.effective_transcript_cleanup_rules('${OWNER}', '${ORG}')`,
    );
    expect(effective.rows).toEqual([
      { source_text: "server box", scope: "personal" },
      { source_text: "east data", scope: "organization" },
    ]);
    const spoofed = await database.query<{ source_text: string }>(
      `select source_text
       from public.effective_transcript_cleanup_rules('${OUTSIDER}', '${ORG}')`,
    );
    expect(spoofed.rows.map((row) => row.source_text)).toEqual([
      "private term",
    ]);
  });

  it("persists only cleaned transcript corrections and rejects rule chains", async () => {
    const database = await deployedDatabase();
    await becomeServiceRole(database);

    await expect(
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: PERSONAL_WALKTHROUGH,
          transcriptId: RAW_TRANSCRIPT,
          expectedRevision: 1,
          correction: { sourceText: "raw term", replacementText: "Raw Term" },
        }),
      ),
    ).rejects.toThrow("only cleaned transcripts can save cleanup rules");

    await database.exec(
      saveEditSql({
        actorId: OWNER,
        walkthroughId: PERSONAL_WALKTHROUGH,
        transcriptId: PERSONAL_TRANSCRIPT,
        expectedRevision: 1,
        correction: {
          sourceText: "server box",
          replacementText: "Command Connector",
        },
      }),
    );
    await expect(
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: PERSONAL_WALKTHROUGH,
          transcriptId: PERSONAL_TRANSCRIPT,
          expectedRevision: 2,
          correction: {
            sourceText: "Command Connector",
            replacementText: "Gateway",
          },
        }),
      ),
    ).rejects.toThrow("cleanup rule chain is not allowed");

    await expect(
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: PERSONAL_WALKTHROUGH,
          transcriptId: PERSONAL_TRANSCRIPT,
          expectedRevision: 2,
          correction: {
            sourceText: "custom camera",
            replacementText: "vercada",
          },
        }),
      ),
    ).rejects.toThrow("cleanup rule chain is not allowed");

    await database.exec(`
      insert into public.transcript_cleanup_profiles(
        owner_id, organization_id, scope, name
      ) values (null, '${ORG}', 'organization', 'Organization rules');
      insert into public.transcript_cleanup_rules(
        profile_id, created_by, source_text, source_key, replacement_text
      )
      select id, '${OWNER}', source_text, source_key, replacement_text
      from public.transcript_cleanup_profiles profile
      cross join (values
        ('east data', 'east data', 'Eastern Datacom'),
        ('old phrase', 'old phrase', 'future term')
      ) rule(source_text, source_key, replacement_text)
      where profile.organization_id = '${ORG}';
    `);
    await expect(
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: ORG_WALKTHROUGH,
          transcriptId: ORG_TRANSCRIPT,
          expectedRevision: 1,
          correction: {
            sourceText: "custom vendor",
            replacementText: "east data",
          },
        }),
      ),
    ).rejects.toThrow("cleanup rule chain is not allowed");
    await expect(
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: ORG_WALKTHROUGH,
          transcriptId: ORG_TRANSCRIPT,
          expectedRevision: 1,
          correction: {
            sourceText: "future term",
            replacementText: "Gateway",
          },
        }),
      ),
    ).rejects.toThrow("cleanup rule chain is not allowed");

    const revision = await one<{ revision: number }>(
      database,
      `select revision from public.transcripts where id = '${PERSONAL_TRANSCRIPT}'`,
    );
    expect(revision.revision).toBe(2);
  });

  it("enforces the 200-rule effective budget including built-ins transactionally", async () => {
    const database = await deployedDatabase();
    await becomeServiceRole(database);
    await database.exec(`
      insert into public.transcript_cleanup_profiles(
        owner_id, organization_id, scope, name
      ) values ('${OWNER}', null, 'personal', 'Budget profile');
      insert into public.transcript_cleanup_rules(
        profile_id, created_by, source_text, source_key, replacement_text
      )
      select profile.id, '${OWNER}', 'term ' || value, 'term ' || value,
        'Product ' || value
      from public.transcript_cleanup_profiles profile
      cross join generate_series(0, 186) value
      where profile.owner_id = '${OWNER}';
    `);

    await database.exec(
      saveEditSql({
        actorId: OWNER,
        walkthroughId: PERSONAL_WALKTHROUGH,
        transcriptId: PERSONAL_TRANSCRIPT,
        expectedRevision: 1,
        correction: { sourceText: "term 187", replacementText: "Product 187" },
      }),
    );
    const atLimit = await one<{ effective_count: number }>(
      database,
      `select (
        select count(*) from public.effective_transcript_cleanup_rules(
          '${OWNER}', null
        )
      ) + (
        select count(*) from private.transcript_cleanup_builtin_rules()
      ) effective_count`,
    );
    expect(atLimit.effective_count).toBe(200);

    await expect(
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: PERSONAL_WALKTHROUGH,
          transcriptId: PERSONAL_TRANSCRIPT,
          expectedRevision: 2,
          correction: { sourceText: "term 188", replacementText: "Product 188" },
        }),
      ),
    ).rejects.toThrow("effective transcript cleanup rule limit exceeded");
    const preserved = await one<{ revision: number; stored_rules: number }>(
      database,
      `select transcript.revision,
        (select count(*)::integer from public.transcript_cleanup_rules)
          stored_rules
       from public.transcripts transcript
       where transcript.id = '${PERSONAL_TRANSCRIPT}'`,
    );
    expect(preserved).toEqual({ revision: 2, stored_rules: 188 });

    await database.exec(`
      insert into public.transcript_cleanup_rules(
        profile_id, created_by, source_text, source_key, replacement_text
      )
      select id, '${OWNER}', 'term 188', 'term 188', 'Product 188'
      from public.transcript_cleanup_profiles where owner_id = '${OWNER}'
    `);
    await expect(
      database.query(
        `select * from public.effective_transcript_cleanup_rules('${OWNER}', null)`,
      ),
    ).rejects.toThrow("effective transcript cleanup rule limit exceeded");
  });

  it("validates every rule that a save reactivates from a disabled personal profile", async () => {
    const database = await deployedDatabase();
    await becomeServiceRole(database);
    await database.exec(`
      insert into public.transcript_cleanup_profiles(
        owner_id, organization_id, scope, name, enabled
      ) values ('${OWNER}', null, 'personal', 'Disabled profile', false);
      insert into public.transcript_cleanup_rules(
        profile_id, created_by, source_text, source_key, replacement_text
      )
      select id, '${OWNER}', 'alpha unit', 'alpha unit', 'bridge unit'
      from public.transcript_cleanup_profiles where owner_id = '${OWNER}';
    `);
    await expect(
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: PERSONAL_WALKTHROUGH,
          transcriptId: PERSONAL_TRANSCRIPT,
          expectedRevision: 1,
          correction: {
            sourceText: "bridge unit",
            replacementText: "omega unit",
          },
        }),
      ),
    ).rejects.toThrow("cleanup rule chain is not allowed");

    await database.exec(`
      delete from public.transcript_cleanup_rules;
      insert into public.transcript_cleanup_rules(
        profile_id, created_by, source_text, source_key, replacement_text
      )
      select profile.id, '${OWNER}', 'term ' || value, 'term ' || value,
        'Product ' || value
      from public.transcript_cleanup_profiles profile
      cross join generate_series(0, 187) value
      where profile.owner_id = '${OWNER}';
    `);
    await expect(
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: PERSONAL_WALKTHROUGH,
          transcriptId: PERSONAL_TRANSCRIPT,
          expectedRevision: 1,
          correction: { sourceText: "term 188", replacementText: "Product 188" },
        }),
      ),
    ).rejects.toThrow("effective transcript cleanup rule limit exceeded");
    const preserved = await one<{ revision: number; enabled: boolean }>(
      database,
      `select transcript.revision, profile.enabled
       from public.transcripts transcript
       cross join public.transcript_cleanup_profiles profile
       where transcript.id = '${PERSONAL_TRANSCRIPT}'
         and profile.owner_id = '${OWNER}'`,
    );
    expect(preserved).toEqual({ revision: 1, enabled: false });
  });

  it("locks one actor before graph validation and rejects serialized chains", async () => {
    const lockPosition = migrationSql.indexOf("from auth.users actor");
    const graphPosition = migrationSql.indexOf(
      "Reject exact source/target chains",
    );
    expect(lockPosition).toBeGreaterThan(-1);
    expect(graphPosition).toBeGreaterThan(lockPosition);

    const database = await deployedDatabase();
    await becomeServiceRole(database);
    // PGlite exposes one PostgreSQL backend, so the lock-order assertion above
    // is the concurrency contract and this exercises the resulting serialized
    // graph validation. Real PostgreSQL row locks serialize these statements.
    const results = await Promise.allSettled([
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: PERSONAL_WALKTHROUGH,
          transcriptId: PERSONAL_TRANSCRIPT,
          expectedRevision: 1,
          correction: {
            sourceText: "alpha unit",
            replacementText: "bridge unit",
          },
        }),
      ),
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: PERSONAL_WALKTHROUGH,
          transcriptId: SECOND_PERSONAL_TRANSCRIPT,
          expectedRevision: 1,
          correction: {
            sourceText: "bridge unit",
            replacementText: "omega unit",
          },
        }),
      ),
    ]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(rejected).toHaveLength(1);
    expect(String(rejected[0]?.reason)).toContain(
      "cleanup rule chain is not allowed",
    );
    const graph = await database.query<{ source_key: string }>(`
      select source_key from public.transcript_cleanup_rules
      where source_key in ('alpha unit', 'bridge unit')
    `);
    expect(graph.rows).toHaveLength(1);
  });

  it("aligns SQL source and replacement validation for personal and org writes", async () => {
    const database = await deployedDatabase();
    await becomeServiceRole(database);
    const eightTokens = "one two three four five six seven eight";
    const nineTokens = `${eightTokens} nine`;
    const astralSymbol = "😀";

    await database.exec(`
      insert into public.transcript_cleanup_profiles(
        owner_id, organization_id, scope, name
      ) values (null, '${ORG}', 'organization', 'Validation profile');
      insert into public.transcript_cleanup_rules(
        profile_id, created_by, source_text, source_key, replacement_text
      )
      select id, '${OWNER}', '${eightTokens}', '${eightTokens}',
        'alpha beta gamma delta epsilon zeta eta theta'
      from public.transcript_cleanup_profiles where organization_id = '${ORG}';
      insert into public.transcript_cleanup_rules(
        profile_id, created_by, source_text, source_key, replacement_text
      )
      select id, '${OWNER}', 'a${astralSymbol.repeat(99)}',
        'a${astralSymbol.repeat(99)}', 'b${astralSymbol.repeat(199)}'
      from public.transcript_cleanup_profiles where organization_id = '${ORG}';
      insert into public.transcript_cleanup_rules(
        profile_id, created_by, source_text, source_key, replacement_text
      )
      select id, '${OWNER}', '${"x".repeat(100)}', '${"x".repeat(100)}',
        '${"y".repeat(200)}'
      from public.transcript_cleanup_profiles where organization_id = '${ORG}';
    `);

    for (const [sourceText, replacementText] of [
      [nineTokens, "Valid"],
      ["valid replacement", nineTokens],
      ["!!!", "Valid"],
      ["x".repeat(101), "Valid"],
      ["valid length", "y".repeat(201)],
      [`a${astralSymbol.repeat(100)}`, "Valid"],
      ["valid unicode length", `b${astralSymbol.repeat(200)}`],
    ]) {
      const sourceKey = sourceText.trim().replace(/\s+/gu, " ").toLowerCase();
      await expect(
        database.exec(`
          insert into public.transcript_cleanup_rules(
            profile_id, created_by, source_text, source_key, replacement_text
          )
          select id, '${OWNER}', '${sourceText}', '${sourceKey}',
            '${replacementText}'
          from public.transcript_cleanup_profiles
          where organization_id = '${ORG}'
        `),
      ).rejects.toThrow();
    }

    await expect(
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: PERSONAL_WALKTHROUGH,
          transcriptId: PERSONAL_TRANSCRIPT,
          expectedRevision: 1,
          correction: {
            sourceText: "personal source",
            replacementText: nineTokens,
          },
        }),
      ),
    ).rejects.toThrow("transcript cleanup corrections are invalid");
    await expect(
      database.exec(
        saveEditSql({
          actorId: OWNER,
          walkthroughId: PERSONAL_WALKTHROUGH,
          transcriptId: SECOND_PERSONAL_TRANSCRIPT,
          expectedRevision: 1,
          correction: { sourceText: nineTokens, replacementText: "Personal" },
        }),
      ),
    ).rejects.toThrow("transcript cleanup corrections are invalid");
  });

  it("publishes transcript rows and bounded application traces in one RPC", async () => {
    const database = await deployedDatabase();
    await becomeServiceRole(database);
    await database.exec(
      saveEditSql({
        actorId: OWNER,
        walkthroughId: PERSONAL_WALKTHROUGH,
        transcriptId: PERSONAL_TRANSCRIPT,
        expectedRevision: 1,
        correction: {
          sourceText: "server box",
          replacementText: "Command Connector",
        },
      }),
    );
    const personalRule = await one<{ id: string }>(
      database,
      "select id from public.transcript_cleanup_rules where source_key = 'server box'",
    );
    const rawId = "10101010-1010-4010-8010-101010101010";
    const cleanedId = "11111111-aaaa-4111-8111-111111111111";
    const applications = [
      {
        ruleId: personalRule.id,
        ruleSource: "personal",
        sourceText: "server box",
        replacementText: "Command Connector",
        matchedText: "server box",
        startOffset: 8,
        endOffset: 18,
      },
      {
        ruleId: "builtin:vercada",
        ruleSource: "builtin",
        sourceText: "vercada",
        replacementText: "Verkada",
        matchedText: "vercada",
        startOffset: 24,
        endOffset: 31,
      },
    ];

    const published = await one<{ published: boolean }>(
      database,
      publicationSql({ rawId, cleanedId, applications }),
    );
    expect(published.published).toBe(true);
    const trace = await database.query<{
      rule_source: string;
      source_text: string;
      replacement_text: string;
    }>(`
      select rule_source, source_text, replacement_text
      from public.transcript_cleanup_applications
      where transcript_id = '${cleanedId}'
      order by start_offset
    `);
    expect(trace.rows).toEqual([
      {
        rule_source: "personal",
        source_text: "server box",
        replacement_text: "Command Connector",
      },
      {
        rule_source: "builtin",
        source_text: "vercada",
        replacement_text: "Verkada",
      },
    ]);

    await becomeAuthenticated(database, OUTSIDER);
    const outsiderTrace = await database.query<{ id: string }>(
      "select id from public.transcript_cleanup_applications",
    );
    expect(outsiderTrace.rows).toEqual([]);
    await becomeAuthenticated(database, OWNER);
    const ownerTrace = await database.query<{ id: string }>(
      "select id from public.transcript_cleanup_applications",
    );
    expect(ownerTrace.rows).toHaveLength(2);
    await becomeServiceRole(database);

    const rejectedRaw = "12121212-1212-4212-8212-121212121212";
    const rejectedClean = "13131313-1313-4313-8313-131313131313";
    await expect(
      database.exec(
        publicationSql({
          rawId: rejectedRaw,
          cleanedId: rejectedClean,
          applications: [
            {
              ...applications[0],
              ruleId: "14141414-1414-4414-8414-141414141414",
            },
          ],
        }),
      ),
    ).rejects.toThrow("transcript cleanup application is invalid");
    const leaked = await one<{ count: number }>(
      database,
      `select count(*)::integer count from public.transcripts
       where id in ('${rejectedRaw}', '${rejectedClean}')`,
    );
    expect(leaked.count).toBe(0);
  });
});

async function deployedDatabase() {
  const database = new PGlite();
  databases.push(database);
  await database.exec(baselineSql());
  await database.exec(migrationSql);
  await database.exec(seedSql());
  return database;
}

async function becomeAuthenticated(database: PGlite, actorId: string) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.sub', '${actorId}', false);
    select set_config('request.jwt.claim.role', 'authenticated', false);
    set session authorization authenticated;
  `);
}

async function becomeServiceRole(database: PGlite) {
  await database.exec(`
    reset session authorization;
    select set_config('request.jwt.claim.role', 'service_role', false);
    set session authorization service_role;
  `);
}

async function one<T extends Record<string, unknown>>(
  database: PGlite,
  statement: string,
) {
  const result = await database.query<T>(statement);
  expect(result.rows).toHaveLength(1);
  return result.rows[0]!;
}

function saveEditSql(input: {
  actorId: string;
  walkthroughId: string;
  transcriptId: string;
  expectedRevision: number;
  correction: { sourceText: string; replacementText: string };
}) {
  const corrections = JSON.stringify([input.correction]).replaceAll("'", "''");
  const cues = JSON.stringify([
    { cueIndex: 0, startMs: 0, endMs: 1_000, text: "Edited transcript" },
  ]).replaceAll("'", "''");
  return `select * from public.commit_transcript_cue_edit_with_cleanup_rules(
    '${input.actorId}', '${input.walkthroughId}', '${input.transcriptId}',
    ${input.expectedRevision},
    '${input.actorId}/walkthroughs/${input.walkthroughId}/transcripts/r${input.expectedRevision + 1}.txt',
    '${cues}'::jsonb, '${corrections}'::jsonb
  )`;
}

function publicationSql(input: {
  rawId: string;
  cleanedId: string;
  applications: Array<Record<string, unknown>>;
}) {
  const applications = JSON.stringify(input.applications).replaceAll("'", "''");
  return `select public.publish_transcription_job_outputs_with_cleanup(
    '${JOB}', '${ATTEMPT}', '${OWNER}', '${PERSONAL_WALKTHROUGH}',
    '${PERSONAL_RECORDING}', '${input.rawId}', '${input.cleanedId}',
    'raw/${input.rawId}.txt', 'cleaned/${input.cleanedId}.txt',
    'offline', 'whisper-local', 'offline', '[]'::jsonb,
    '${applications}'::jsonb
  ) published`;
}

function normalizedRuleKey(value: string) {
  return value.trim().replace(/\s+/gu, " ").toLocaleLowerCase("en-US");
}

function seedSql() {
  return `
    insert into auth.users(id) values
      ('${OWNER}'), ('${MEMBER}'), ('${OUTSIDER}');
    insert into public.organizations(id) values ('${ORG}');
    insert into public.organization_members(
      organization_id, user_id, role, status
    ) values
      ('${ORG}', '${OWNER}', 'owner', 'active'),
      ('${ORG}', '${MEMBER}', 'member', 'active');
    insert into public.walkthroughs(id, owner_id, organization_id) values
      ('${PERSONAL_WALKTHROUGH}', '${OWNER}', null),
      ('${ORG_WALKTHROUGH}', '${OWNER}', '${ORG}');
    insert into public.audio_recordings(id, walkthrough_id) values
      ('${PERSONAL_RECORDING}', '${PERSONAL_WALKTHROUGH}'),
      ('${ORG_RECORDING}', '${ORG_WALKTHROUGH}');
    insert into public.ai_jobs(id) values ('${JOB}');
    insert into public.transcripts(
      id, owner_id, organization_id, walkthrough_id, recording_id, kind,
      storage_path, revision, is_current
    ) values
      ('${PERSONAL_TRANSCRIPT}', '${OWNER}', null, '${PERSONAL_WALKTHROUGH}',
       '${PERSONAL_RECORDING}', 'cleaned', 'cleaned/personal.txt', 1, true),
      ('${SECOND_PERSONAL_TRANSCRIPT}', '${OWNER}', null,
       '${PERSONAL_WALKTHROUGH}', '${PERSONAL_RECORDING}', 'cleaned',
       'cleaned/personal-second.txt', 1, true),
      ('${ORG_TRANSCRIPT}', '${OWNER}', '${ORG}', '${ORG_WALKTHROUGH}',
       '${ORG_RECORDING}', 'cleaned', 'cleaned/org.txt', 1, true),
      ('${RAW_TRANSCRIPT}', '${OWNER}', null, '${PERSONAL_WALKTHROUGH}',
       '${PERSONAL_RECORDING}', 'raw', 'raw/personal.txt', 1, true);
  `;
}

function baselineSql() {
  return `
    create role anon nologin;
    create role authenticated nologin;
    create role service_role nologin bypassrls;
    create schema auth;
    create schema private;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    create function private.is_trusted_audio_server_request()
    returns boolean language sql stable as $$
      select current_user = 'service_role'
        or current_setting('request.jwt.claim.role', true) = 'service_role'
    $$;
    create table public.organizations(id uuid primary key);
    create table public.organization_members(
      organization_id uuid not null references public.organizations(id),
      user_id uuid not null,
      role text not null,
      status text not null,
      primary key(organization_id, user_id)
    );
    create function private.is_org_member(p_organization_id uuid)
    returns boolean language sql security definer stable
    set search_path = pg_catalog, public as $$
      select exists (
        select 1 from public.organization_members m
        where m.organization_id = p_organization_id
          and m.user_id = (select auth.uid()) and m.status = 'active'
      )
    $$;
    create table public.walkthroughs(
      id uuid primary key,
      owner_id uuid not null,
      organization_id uuid references public.organizations(id),
      deleted_at timestamptz
    );
    create function private.lock_actor_walkthrough_write_access(
      p_actor_id uuid, p_walkthrough_id uuid
    ) returns uuid language plpgsql security definer
    set search_path = pg_catalog, public as $$
    declare v_walkthrough public.walkthroughs%rowtype;
    begin
      select * into v_walkthrough from public.walkthroughs
      where id = p_walkthrough_id and deleted_at is null for share;
      if not found or (
        v_walkthrough.organization_id is null
        and v_walkthrough.owner_id <> p_actor_id
      ) or (
        v_walkthrough.organization_id is not null and not exists (
          select 1 from public.organization_members m
          where m.organization_id = v_walkthrough.organization_id
            and m.user_id = p_actor_id and m.status = 'active'
        )
      ) then raise exception 'walkthrough write authorization failed'; end if;
      return v_walkthrough.organization_id;
    end $$;
    create table public.audio_recordings(
      id uuid primary key,
      walkthrough_id uuid not null references public.walkthroughs(id)
    );
    create table public.ai_jobs(id uuid primary key);
    create table public.transcripts(
      id uuid primary key,
      owner_id uuid not null,
      organization_id uuid references public.organizations(id),
      walkthrough_id uuid not null references public.walkthroughs(id),
      recording_id uuid references public.audio_recordings(id),
      kind text not null,
      storage_path text not null,
      revision integer not null default 1,
      is_current boolean not null default true,
      deleted_at timestamptz,
      stale_at timestamptz,
      superseded_at timestamptz,
      updated_at timestamptz not null default now()
    );
    create table public.transcript_cues(
      transcript_id uuid not null references public.transcripts(id),
      cue_index integer not null,
      start_ms integer not null,
      end_ms integer not null,
      text text not null,
      primary key(transcript_id, cue_index)
    );
    create function public.commit_transcript_cue_edit(
      p_actor_id uuid, p_walkthrough_id uuid, p_transcript_id uuid,
      p_expected_revision integer, p_storage_path text, p_cues jsonb
    ) returns table(revision integer, updated_at timestamptz, storage_path text)
    language plpgsql security definer set search_path = pg_catalog, public as $$
    begin
      perform private.lock_actor_walkthrough_write_access(
        p_actor_id, p_walkthrough_id
      );
      return query update public.transcripts t
        set revision = p_expected_revision + 1,
            storage_path = p_storage_path, updated_at = now()
        where t.id = p_transcript_id
          and t.walkthrough_id = p_walkthrough_id
          and t.revision = p_expected_revision
        returning t.revision, t.updated_at, t.storage_path;
      if not found then raise exception 'transcript revision conflict'; end if;
    end $$;
    create function public.publish_transcription_job_outputs(
      p_job_id uuid, p_attempt_id uuid, p_actor_id uuid,
      p_walkthrough_id uuid, p_recording_id uuid, p_raw_transcript_id uuid,
      p_cleaned_transcript_id uuid, p_raw_storage_path text,
      p_cleaned_storage_path text, p_provider text, p_model text,
      p_provider_profile text, p_cues jsonb
    ) returns boolean language plpgsql security definer
    set search_path = pg_catalog, public as $$
    begin
      perform private.lock_actor_walkthrough_write_access(
        p_actor_id, p_walkthrough_id
      );
      insert into public.transcripts(
        id, owner_id, organization_id, walkthrough_id, recording_id, kind,
        storage_path
      ) values
        (p_raw_transcript_id, p_actor_id, null, p_walkthrough_id,
         p_recording_id, 'raw', p_raw_storage_path),
        (p_cleaned_transcript_id, p_actor_id, null, p_walkthrough_id,
         p_recording_id, 'cleaned', p_cleaned_storage_path);
      return true;
    end $$;
    grant usage on schema public, private, auth to authenticated, service_role;
    grant execute on function auth.uid() to authenticated, service_role;
    grant execute on function private.is_org_member(uuid) to authenticated;
    grant execute on function private.is_trusted_audio_server_request()
      to service_role;
    grant execute on function private.lock_actor_walkthrough_write_access(uuid, uuid)
      to service_role;
    grant execute on function public.commit_transcript_cue_edit(
      uuid, uuid, uuid, integer, text, jsonb
    ) to service_role;
    grant execute on function public.publish_transcription_job_outputs(
      uuid, uuid, uuid, uuid, uuid, uuid, uuid, text, text, text, text, text,
      jsonb
    ) to service_role;
    grant select, delete on auth.users to service_role;
    grant select, insert, update, delete on all tables in schema public
      to service_role;
  `;
}
