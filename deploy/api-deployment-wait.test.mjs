import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import test from "node:test";

const root = new URL("..", import.meta.url);

function checkApiWithSsh(t, scenario) {
  const bin = mkdtempSync(join(tmpdir(), "admin-api-probe-"));
  t.after(() => rmSync(bin, { recursive: true, force: true }));
  writeFileSync(join(bin, "cross.lock"), "");
  if (scenario === "backend") writeFileSync(join(bin, "backend.lock"), "");
  writeFileSync(
    join(bin, "ssh"),
    `#!/usr/bin/env node
const { spawnSync } = require("node:child_process");
const { join } = require("node:path");
if (process.env.PROBE_SCENARIO === "denied") {
  console.error("Permission denied (publickey).");
  process.exit(255);
}
const command = process.argv.at(-1)
  .replace("/opt/tsz-cross-deploy.lock", JSON.stringify(join(__dirname, "cross.lock")))
  .replace("/opt/tsz-rust/deploy.lock", JSON.stringify(join(__dirname, "backend.lock")))
  .replace("/usr/bin/node --input-type=module -", "active-api-fixture");
const result = spawnSync("sh", ["-c", command], { stdio: "inherit" });
process.exit(result.status ?? 1);
`,
    { mode: 0o755 }
  );
  writeFileSync(
    join(bin, "flock"),
    `#!/bin/sh
if [ "$PROBE_SCENARIO" = cross ]; then
  while [ "$#" -gt 0 ]; do
    if [ "$1" = -E ]; then exit "$2"; fi
    shift
  done
  exit 1
fi
`,
    { mode: 0o755 }
  );
  writeFileSync(
    join(bin, "active-api-fixture"),
    '#!/bin/sh\necho "Active API service has no MainPID" >&2\nexit 75\n',
    { mode: 0o755 }
  );
  return spawnSync(process.execPath, ["deploy/check-api-contract.mjs"], {
    cwd: root,
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      PROBE_SCENARIO: scenario
    }
  });
}

test("the live contract CLI reports contention for both deployment locks", (t) => {
  const cross = checkApiWithSsh(t, "cross");
  assert.equal(cross.status, 75, cross.stderr);
  assert.match(cross.stderr, /Cross-component deployment lock is busy/);
  assert.equal(cross.stdout, "");

  const backend = checkApiWithSsh(t, "backend");
  assert.equal(backend.status, 75, backend.stderr);
  assert.match(backend.stderr, /Backend deployment is active/);
  assert.equal(backend.stdout, "");
});

test("the live contract CLI preserves fatal SSH and verifier diagnostics", (t) => {
  const denied = checkApiWithSsh(t, "denied");
  assert.equal(denied.status, 1, denied.stderr);
  assert.match(denied.stderr, /Permission denied \(publickey\)/);
  assert.equal(denied.stdout, "");

  const invalid = checkApiWithSsh(t, "invalid-api");
  assert.equal(invalid.status, 1, invalid.stderr);
  assert.match(invalid.stderr, /Active API service has no MainPID/);
  assert.equal(invalid.stdout, "");
});

function waitForProbe(sequence, seconds = 10) {
  return spawnSync(
    "bash",
    [
      "-c",
      `set -euo pipefail
source deploy/deploy-transport.sh
SECONDS=0
deadline="$1"
shift
sleep() { SECONDS=$((SECONDS + $1)); }
statuses=("$@")
attempt=0
probe() {
  echo probe >&2
  local status="\${statuses[attempt]}"
  attempt=$((attempt + 1))
  if [[ "$status" = 0 ]]; then printf '%s\\n' verified; fi
  return "$status"
}
deploy_wait_for_unlock "$deadline" api-contract probe`,
      "deployment-wait-test",
      String(seconds),
      ...sequence.map(String)
    ],
    { cwd: root, encoding: "utf8" }
  );
}

test("waits through deployment contention and preserves the verified output", () => {
  const result = waitForProbe([75, 0]);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "verified\n");
  assert.equal(result.stderr.match(/^probe$/gm)?.length, 2);
  assert.match(result.stderr, /api-contract.*waiting/i);
});

test("the shared deadline bounds waiting and no attempt begins after expiry", () => {
  const result = waitForProbe([75], 3);
  assert.equal(result.status, 75, result.stderr);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr.match(/^probe$/gm)?.length, 1);
  assert.match(result.stderr, /api-contract.*timed out/i);
});

test("a non-contention failure stops without retrying", () => {
  const result = waitForProbe([42, 0]);
  assert.equal(result.status, 42, result.stderr);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "probe\n");
});

const apiBefore = "a".repeat(40);
const apiAfter = "b".repeat(40);

function verifyAfterBackendSwitch(
  t,
  { pinnedApi = "", incompatible = "" } = {}
) {
  const dir = mkdtempSync(join(tmpdir(), "admin-component-probe-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  mkdirSync(join(dir, "bundle"));
  writeFileSync(
    join(dir, "bundle", "release.json"),
    JSON.stringify({
      component: "admin",
      identity: { sha: "c".repeat(40), tree: "d".repeat(40) }
    })
  );
  writeFileSync(join(dir, "api-sha"), apiBefore);
  writeFileSync(join(dir, "probes"), "");
  writeFileSync(
    join(dir, "ssh"),
    `#!/usr/bin/env node
const { appendFileSync, readFileSync, writeFileSync } = require("node:fs");
const { join } = require("node:path");
const { spawnSync } = require("node:child_process");
const script = readFileSync(0, "utf8");
const expected = script.match(/^const apiSha="([a-f0-9]{40})";$/m)?.[1];
if (!expected) {
  console.error("State probe must receive a fresh script on every attempt");
  process.exit(1);
}
const calls = join(__dirname, "probes");
const attempt = readFileSync(calls, "utf8").split("\\n").length;
appendFileSync(calls, expected + "\\n");
if (attempt === 1) {
  writeFileSync(join(__dirname, "api-sha"), ${JSON.stringify(apiAfter)});
  process.exit(75);
}
const active = readFileSync(join(__dirname, "api-sha"), "utf8");
const withFixtures = script.replace(/data:text\\/javascript;base64,[a-zA-Z0-9+/=]+/g, (url) => {
  const source = Buffer.from(url.split(",")[1], "base64").toString();
  const fixture = source.includes("export function readActiveApi")
    ? "export const readActiveApi = () => ({source:{git_sha:" + JSON.stringify(active) + "}});"
    : 'export const readAcceptedRelease = () => ({schema_version:1,manifest:null,receipt:null}); export const probeAcceptedRelease = () => {};';
  return "data:text/javascript;base64," + Buffer.from(fixture).toString("base64");
});
const result = spawnSync(process.execPath, ["--input-type=module", "-"], {
  input: withFixtures, stdio: ["pipe", "inherit", "inherit"]
});
process.exit(result.status ?? 1);
`,
    { mode: 0o755 }
  );
  const result = spawnSync(
    "bash",
    [
      "-c",
      `set -euo pipefail
source deploy/deploy-transport.sh
source deploy/deploy-ci-artifact.sh
DEPLOY_BUILD_ROOT="$PWD"
DEPLOY_SELECT_COMPONENTS=1
DEPLOY_SSH_OPTIONS=(-o BatchMode=yes)
deploy_phase() { :; }
deploy_phase_end() { :; }
deploy_candidate_checkpoint() { :; }
recheck_deploy_source() { :; }
sleep() { :; }
node() {
  if [[ "$1" = deploy/check-api-contract.mjs ]]; then
    local sha
    sha="$(cat "$PROBE_DIR/api-sha")"
    if [[ "$sha" = "$INCOMPATIBLE_API" ]]; then
      echo 'Admin API contract mismatch' >&2
      return 1
    fi
    printf 'verified API %s\\n' "$sha" >&2
    printf '%s\\n' "$sha"
  else
    command node "$@"
  fi
}
verify_and_select_deploy_component admin "$PROBE_DIR"
printf 'selected %s with %s\\n' "$DEPLOY_COMPONENT_ACTION" "$DEPLOY_EXPECTED_API_SHA"`,
      "component-state-wait-test"
    ],
    {
      cwd: root,
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${dir}${delimiter}${process.env.PATH}`,
        PROBE_DIR: dir,
        GITHUB_STEP_SUMMARY: "",
        DEPLOY_EXPECTED_API_SHA: pinnedApi,
        INCOMPATIBLE_API: incompatible
      }
    }
  );
  return {
    result,
    probes: readFileSync(join(dir, "probes"), "utf8").trim().split("\n")
  };
}

test("component-state retries reopen stdin and recheck compatibility after a backend switch", (t) => {
  const { result, probes } = verifyAfterBackendSwitch(t);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(probes, [apiBefore, apiBefore, apiAfter]);
  assert.match(result.stderr, new RegExp(`verified API ${apiAfter}`));
  assert.match(result.stdout, new RegExp(`selected deploy with ${apiAfter}`));
});

test("a caller-pinned API SHA refuses a switch before staging", (t) => {
  const { result, probes } = verifyAfterBackendSwitch(t, {
    pinnedApi: apiBefore
  });
  assert.equal(result.status, 76, result.stderr);
  assert.deepEqual(probes, [apiBefore, apiBefore]);
  assert.match(result.stderr, /Active API changed before component selection/);
  assert.doesNotMatch(result.stdout, /selected deploy/);
});

test("an incompatible new API stops the retry before selecting a release", (t) => {
  const { result, probes } = verifyAfterBackendSwitch(t, {
    incompatible: apiAfter
  });
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(probes, [apiBefore, apiBefore]);
  assert.match(result.stderr, /Admin API contract mismatch/);
  assert.doesNotMatch(result.stdout, /selected deploy/);
});
