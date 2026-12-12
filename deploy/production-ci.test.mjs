import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const script = fileURLToPath(new URL("./production-ci.sh", import.meta.url));
const sha = "a".repeat(40);
const run = {
  id: 123,
  path: ".github/workflows/ci.yml",
  event: "push",
  head_branch: "main",
  head_sha: sha,
  head_repository: { id: 100 },
  status: "completed",
  conclusion: "success",
  run_attempt: 2,
  run_number: 2741
};

test("production source gate accepts only the exact successful main push CI", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "tsz-production-ci-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(
    join(dir, "gh"),
    '#!/bin/sh\n[ "$*" = "api repos/Nyaapet/fixture/actions/runs/123" ] || exit 3\nprintf "%s\\n" "$FIXTURE_RUN"\n',
    { mode: 0o700 }
  );

  const check = (overrides) =>
    spawnSync("bash", [script, "123"], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dir}:${process.env.PATH}`,
        GITHUB_REPOSITORY: "Nyaapet/fixture",
        GITHUB_REPOSITORY_ID: "100",
        GITHUB_SHA: sha,
        FIXTURE_RUN: JSON.stringify({ ...run, ...overrides })
      }
    });
  const accepted = check({});
  assert.equal(accepted.status, 0, accepted.stderr);
  assert.equal(accepted.stdout.trim(), "2\t2741");

  for (const mismatch of [
    { id: 456 },
    { path: ".github/workflows/production-image.yml" },
    { event: "workflow_dispatch" },
    { head_branch: "candidate" },
    { head_sha: "b".repeat(40) },
    { head_repository: { id: 200 } },
    { status: "in_progress" },
    { conclusion: "failure" },
    { run_attempt: 0 },
    { run_number: "2741" }
  ]) {
    const rejected = check(mismatch);
    assert.notEqual(rejected.status, 0, JSON.stringify(mismatch));
    assert.equal(rejected.stdout, "");
  }
});

test("production image accepts the exact version-tag push CI", () => {
  const env = {
    ...process.env,
    GITHUB_REF: "refs/tags/v1.1.23",
    GITHUB_EVENT_NAME: "push",
    GITHUB_JOB: "production-hotfix-image",
    GITHUB_RUN_ID: "123",
    GITHUB_RUN_ATTEMPT: "2",
    GITHUB_RUN_NUMBER: "2741",
    SOURCE_CI_RUN: "123",
    SOURCE_CI_ATTEMPT: "2",
    SOURCE_CI_NUMBER: "2741"
  };
  const check = (overrides) =>
    spawnSync("bash", [script, "image-context"], {
      encoding: "utf8",
      env: { ...env, ...overrides }
    });

  assert.equal(check({}).status, 0);
  assert.equal(
    check({
      GITHUB_REF: "refs/heads/main",
      GITHUB_EVENT_NAME: "workflow_dispatch",
      GITHUB_JOB: "package",
      SOURCE_CI_RUN: "124"
    }).status,
    0
  );
  for (const overrides of [
    { GITHUB_REF: "refs/tags/v1.1.23-rc.1" },
    { GITHUB_REF: "refs/heads/candidate" },
    { GITHUB_REF: "refs/heads/main" },
    { GITHUB_EVENT_NAME: "workflow_dispatch" },
    { GITHUB_JOB: "quality" },
    { SOURCE_CI_RUN: "124" },
    { SOURCE_CI_ATTEMPT: "1" },
    { SOURCE_CI_NUMBER: "2742" }
  ]) {
    assert.notEqual(check(overrides).status, 0, JSON.stringify(overrides));
  }
});

test("only stable version tags schedule production image packaging", () => {
  const check = (ref) =>
    spawnSync("bash", [script, "version-tag"], {
      encoding: "utf8",
      env: { ...process.env, GITHUB_REF: ref }
    });

  for (const ref of ["refs/tags/v1.1.24", "refs/tags/v2.0.0"]) {
    assert.equal(check(ref).status, 0, ref);
  }
  for (const ref of [
    "refs/tags/v1.1.24-rc.1",
    "refs/tags/v1.01.24",
    "refs/tags/v1.1.24+build",
    "refs/heads/main",
    "refs/heads/v1.1.24"
  ]) {
    assert.notEqual(check(ref).status, 0, ref);
  }
});
