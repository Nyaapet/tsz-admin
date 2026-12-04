import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const name = "@nyaapet/tsz-frontend-core";
const packageFiles = [
  "package.json",
  "apps/admin/package.json",
  "packages/api-client/package.json",
  "packages/shared/package.json",
  "packages/types/package.json",
  "packages/voice-editor/package.json"
].map((path) => new URL(`../${path}`, import.meta.url));

test("all Admin consumers resolve the same versioned frontend package", () => {
  const manifests = packageFiles.map((file) =>
    JSON.parse(readFileSync(file, "utf8"))
  );
  const pin = manifests[0].dependencies[name];
  assert.match(
    pin,
    /^https:\/\/github\.com\/Nyaapet\/tsz\/releases\/download\/frontend-core-v(\d+\.\d+\.\d+)\/nyaapet-tsz-frontend-core-\1\.tgz$/
  );
  for (const manifest of manifests) {
    assert.equal(manifest.dependencies[name], pin, manifest.name);
  }

  const apiEntries = packageFiles.map((file) =>
    createRequire(file).resolve(`${name}/api-client`)
  );
  assert.equal(new Set(apiEntries).size, 1);
});
