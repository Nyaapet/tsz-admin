import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { verifyConsumerContract } from "@nyaapet/tsz-frontend-core/contracts/consumer-contract.mjs";
import { assertExpectedNodeVersion } from "../scripts/check-node-runtime.mjs";

// import.meta.main is part of the pinned runtime. Older runtimes must fail,
// rather than treating an unsupported entrypoint flag as a successful no-op.
assertExpectedNodeVersion(process.version);

export const API_REPOSITORY = "Nyaapet/tsz-rust";
export const MAX_SPEC_BYTES = 30 * 1024 * 1024;

export function validateApiSha(sha) {
  assert.ok(
    typeof sha === "string" && /^[0-9a-f]{40}$/.test(sha),
    "API target must be a full lowercase commit SHA"
  );
  return sha;
}

export function deployedApiSha() {
  const remote = spawnSync(
    "ssh",
    [
      "-o",
      "BatchMode=yes",
      "tshb-test",
      "exec 8</opt/tsz-cross-deploy.lock && flock -s -n 8 && test ! -e /opt/tsz-rust/deploy.lock && /usr/bin/node --input-type=module -"
    ],
    {
      encoding: "utf8",
      timeout: 15000,
      input: readFileSync(new URL("./active-api.mjs", import.meta.url), "utf8")
    }
  );
  assert.equal(
    remote.status,
    0,
    "cannot verify the deployed API or API deployment is active"
  );
  const manifest = JSON.parse(remote.stdout);
  assert.equal(manifest.component, "api");
  assert.ok(
    [API_REPOSITORY, "LonelyFellas/tsz-rust"].includes(
      manifest.source.repository
    )
  );
  assert.equal(manifest.source.remote_ref, "refs/heads/main");
  return validateApiSha(manifest.source.git_sha);
}

export function deployedApiSpec(sha) {
  validateApiSha(sha);
  const response = spawnSync(
    "gh",
    [
      "api",
      "-H",
      "Accept: application/vnd.github.raw+json",
      `repos/${API_REPOSITORY}/contents/docs/openapi.json?ref=${sha}`
    ],
    { encoding: "utf8", maxBuffer: MAX_SPEC_BYTES, timeout: 60000 }
  );
  assert.equal(response.status, 0, "cannot retrieve the deployed API contract");
  return response.stdout;
}

// The candidate lock supplies the Admin verifier and its snapshot together.
export async function verifyApiContract({ sha, spec }) {
  validateApiSha(sha);
  assert.ok(
    typeof spec === "string" && Buffer.byteLength(spec) <= MAX_SPEC_BYTES,
    "API contract exceeds the maximum size"
  );
  const expected = JSON.parse(
    await readFile(
      new URL(
        import.meta
          .resolve("@nyaapet/tsz-frontend-core/contracts/admin.contract.json")
      ),
      "utf8"
    )
  );
  verifyConsumerContract(JSON.parse(spec), expected, "admin");
  return {
    api_sha: sha,
    spec_sha256: createHash("sha256").update(spec).digest("hex"),
    consumer: "admin",
    checked_files: ["admin.contract.json"]
  };
}
