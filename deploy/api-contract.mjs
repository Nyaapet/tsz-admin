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
export const DEPLOYMENT_BUSY_EXIT = 75;

// The Admin surface was retired before the locked shared frontend package
// released a contract without these entries. Keep deployment verification
// strict for active operations while excluding only the retired surfaces.
const RETIRED_ADMIN_OPERATION_PREFIXES = [
  "get /api/v1/admin/dictation-batches",
  "post /api/v1/admin/dictation-batches",
  "get /api/v1/admin/lexicon-next/lookup-issues",
  "patch /api/v1/admin/lexicon-next/lookup-issues/"
];
const RETIRED_ADMIN_COMPONENT_PATTERN =
  /^#\/components\/schemas\/(?:ApproveDictationBatch|CreateDictationBatch|Dictation(?:Accent|Batch|BatchItem|BatchState|Candidate|ReviewItem)|LookupFeedbackCategory|LookupIssue(?:Page|Status|Update)?|ReviewDictationBatch)$/u;

export function contractWithoutRetiredAdminSurfaces(expected) {
  const operations = Object.fromEntries(
    Object.entries(expected.operations).filter(
      ([operation]) =>
        !RETIRED_ADMIN_OPERATION_PREFIXES.some((prefix) =>
          operation.startsWith(prefix)
        )
    )
  );
  const components = Object.fromEntries(
    Object.entries(expected.components).filter(
      ([reference]) => !RETIRED_ADMIN_COMPONENT_PATTERN.test(reference)
    )
  );
  return { ...expected, operations, components };
}

export class ApiDeploymentBusyError extends Error {}

export function validateApiSha(sha) {
  assert.ok(
    typeof sha === "string" && /^[0-9a-f]{40}$/.test(sha),
    "API target must be a full lowercase commit SHA"
  );
  return sha;
}

export function deployedApiSha() {
  const probe = `set -e
exec 8</opt/tsz-cross-deploy.lock
flock -s -n -E ${DEPLOYMENT_BUSY_EXIT} 8
if test -e /opt/tsz-rust/deploy.lock; then
  echo 'Backend deployment is active' >&2
  exit ${DEPLOYMENT_BUSY_EXIT}
fi
/usr/bin/node --input-type=module - || exit 1`;
  const remote = spawnSync("ssh", ["-o", "BatchMode=yes", "tshb-test", probe], {
    encoding: "utf8",
    timeout: 15000,
    input: readFileSync(new URL("./active-api.mjs", import.meta.url), "utf8")
  });
  if (remote.error) {
    throw new Error("cannot run the deployed API probe over SSH", {
      cause: remote.error
    });
  }
  const diagnostic = remote.stderr.trim();
  if (remote.status === DEPLOYMENT_BUSY_EXIT) {
    throw new ApiDeploymentBusyError(
      diagnostic || "Cross-component deployment lock is busy"
    );
  }
  if (remote.status !== 0) {
    throw new Error(
      `cannot verify the deployed API (SSH status ${remote.status ?? remote.signal}): ${diagnostic || "no diagnostic"}`
    );
  }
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
  const document = JSON.parse(spec);
  const localContractFile = "admin-local.contract.json";
  const checkedFiles = ["admin.contract.json", localContractFile];
  // The locked core still requests the original response. Validate the exact
  // opt-in operation separately and prove that its base shape is unchanged.
  const previewPath =
    "/api/v1/admin/lexicon-next/entries/{id}/publication-preview";
  const header = "x-tsz-next-form-audio-preview";
  const preview = document.paths?.[previewPath]?.post;
  const extended =
    preview?.parameters?.some((p) => p.name === header) ||
    document.components?.schemas?.NextPublicationPreview?.properties
      ?.prepared_form_audio;
  let coreDocument = document;
  if (extended) {
    const file = "form-audio-preview.contract.json";
    const audio = JSON.parse(
      await readFile(new URL(file, import.meta.url), "utf8")
    );
    verifyConsumerContract(document, audio, "admin");
    checkedFiles.push(file);
    if (
      !Object.hasOwn(
        expected.components,
        "#/components/schemas/NextPreparedFormAudio"
      )
    ) {
      coreDocument = structuredClone(document);
      coreDocument.paths[previewPath].post.parameters =
        preview.parameters.filter((p) => p.name !== header);
      delete coreDocument.components.schemas.NextPublicationPreview.properties
        .prepared_form_audio;
    }
  }
  verifyConsumerContract(
    coreDocument,
    contractWithoutRetiredAdminSurfaces(expected),
    "admin"
  );
  const localContract = JSON.parse(
    await readFile(new URL(localContractFile, import.meta.url), "utf8")
  );
  verifyConsumerContract(document, localContract, "admin");
  // The workspace falls back to the original reads on a 404. As soon as
  // this path is present its method, wire types and auth must match exactly.
  if (
    Object.hasOwn(
      document.paths,
      "/api/v1/admin/lexicon-next/workspace/entry-states"
    )
  ) {
    const readsFile = "lexicon-reads.contract.json";
    const reads = JSON.parse(
      await readFile(new URL(readsFile, import.meta.url), "utf8")
    );
    verifyConsumerContract(document, reads, "admin");
    checkedFiles.push(readsFile);
  }
  // The previous server supports only full-document reads. Once any of
  // the new endpoints is present require the entire compatible API.
  if (
    Object.keys(document.paths).some((path) =>
      /^\/api\/v1\/admin\/lexicon-next\/studio\/(threads|catalog|changes|estimate|receipt)(\/|$)/.test(
        path
      )
    )
  ) {
    const studioFile = "studio-scale.contract.json";
    const studio = JSON.parse(
      await readFile(new URL(studioFile, import.meta.url), "utf8")
    );
    verifyConsumerContract(document, studio, "admin");
    checkedFiles.push(studioFile);
  }
  return {
    api_sha: sha,
    spec_sha256: createHash("sha256").update(spec).digest("hex"),
    consumer: "admin",
    checked_files: checkedFiles
  };
}
