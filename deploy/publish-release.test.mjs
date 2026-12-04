import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  copyFile,
  mkdir,
  mkdtemp,
  readFile,
  readlink,
  rm,
  symlink,
  writeFile
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  acceptManifest,
  createCandidateManifest,
  verifyManifest
} from "./provenance.mjs";
import { buildConfig } from "./release-artifact.mjs";
import { selectComponent } from "./select-component.mjs";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "tsz-admin-transaction."));
  t.after(() => rm(root, { recursive: true, force: true }));
  const opt = join(root, "opt");
  const stage = join(opt, "stage");
  const admin = join(opt, "tsz-releases/admin");
  const previous = join(admin, "releases/previous");
  const web = join(opt, "tsz-releases/web");
  const manifests = join(opt, "tsz-deploy-manifests");
  const tool = join(opt, "tsz-deploy-tools/frontend-provenance.mjs");
  const nginx = join(root, "etc/nginx");
  const bin = join(root, "bin");
  for (const path of [
    previous,
    join(admin, "assets"),
    join(stage, "artifact"),
    web,
    manifests,
    join(opt, "tsz-deploy-tools"),
    nginx,
    bin
  ])
    await mkdir(path, { recursive: true });

  const manifest = join(manifests, "admin.json");
  await symlink(previous, join(admin, "current"));
  await symlink("web-live", join(web, "current"));
  await writeFile(join(manifests, "web.json"), "Web baseline");
  await writeFile(join(admin, "previous"), "older\n");
  await writeFile(tool, "installed verifier");
  await writeFile(
    join(nginx, "tsz-api-upstream.inc"),
    "proxy_pass http://127.0.0.1:8383;\n"
  );
  await writeFile(join(nginx, "tsz-web-upstream.inc"), "Web upstream");
  await writeFile(join(previous, "version.json"), '{"release_id":"before"}');
  await writeFile(
    join(stage, "artifact/version.json"),
    '{"release_id":"after"}'
  );
  await writeFile(join(stage, "release-id"), "after\n");
  const repository = "Nyaapet/tsz-admin";
  for (const [artifactRoot, name, sha] of [
    [previous, "previous.json", "a"],
    [join(stage, "artifact"), "candidate.json", "b"]
  ]) {
    await createCandidateManifest({
      component: "admin",
      repository,
      artifactRoot,
      gitSha: sha.repeat(40),
      gitTree: "c".repeat(40),
      ciRunId: 123,
      ciRunUrl: `https://github.com/${repository}/actions/runs/123`,
      artifactPath: "/opt/tsz-releases/admin/current",
      outputPath: join(stage, name)
    });
  }
  await acceptManifest({
    manifestPath: join(stage, "previous.json"),
    artifactRoot: previous,
    outputPath: manifest
  });
  const baseline = await readFile(manifest, "utf8");
  for (const name of [
    "provenance.mjs",
    "releases.mjs",
    "deploy-metrics.sh",
    "deploy-metrics.mjs"
  ]) {
    await copyFile(new URL(name, import.meta.url), join(stage, name));
  }
  const script = (
    await readFile(new URL("publish-release.sh", import.meta.url), "utf8")
  )
    .replaceAll("/opt/", opt + "/")
    .replaceAll("/etc/nginx", nginx)
    .replaceAll("/usr/bin/node", process.execPath);
  await writeFile(join(stage, "publish-release.sh"), script);
  const stub = (name, body) =>
    writeFile(join(bin, name), "#!/bin/bash\nset -eu\n" + body + "\n", {
      mode: 0o700
    });
  for (const name of ["flock", "sleep"]) await stub(name, "exit 0");
  for (const name of ["nginx", "systemctl"])
    await stub(name, 'touch "$FIXTURE_ROOT/changed-shared-service"; exit 1');
  await stub(
    "curl",
    `
headers=
url=
while (( $# )); do
  case "$1" in
    -D) headers="$2"; shift ;;
    http*) url="$1" ;;
  esac
  shift
done
case "$url" in
  */version.json)
    if [[ "$FAIL_SMOKE" == 1 ]]; then printf '{"release_id":"wrong"}'; else
      cat "$FIXTURE_ROOT/opt/tsz-releases/admin/current/version.json"
    fi ;;
  https://*/api/*|http://127.0.0.1:18382/api/*)
    if [[ -n "$headers" ]]; then printf 'X-TSZ-API-Slot: 8383\\r\\n' > "$headers"; fi
    printf 401 ;;
  http://127.0.0.1:*) printf 404 ;;
  http://*/login) printf '301 https://%s' "\${url#http://}" ;;
  https://*/) ;;
  *) exit 1 ;;
esac`
  );
  return {
    root,
    opt,
    stage,
    admin,
    previous,
    web,
    manifests,
    manifest,
    baseline,
    tool,
    nginx,
    bin
  };
}

for (const failed of [false, true]) {
  test(
    failed
      ? "failed Admin smoke restores the accepted version without touching Web"
      : "a verified Admin release changes only Admin",
    async (t) => {
      const f = await fixture(t);
      const result = spawnSync(
        "bash",
        [join(f.stage, "publish-release.sh"), f.stage, "admin"],
        {
          encoding: "utf8",
          env: {
            ...process.env,
            PATH: f.bin + ":" + process.env.PATH,
            FIXTURE_ROOT: f.root,
            FAIL_SMOKE: failed ? "1" : "0"
          }
        }
      );
      assert.equal(
        result.status,
        failed ? 1 : 0,
        result.stdout + result.stderr
      );
      await assert.rejects(readFile(join(f.opt, "tsz-frontend-transaction")), {
        code: "ENOENT"
      });
      await assert.rejects(readFile(join(f.root, "changed-shared-service")), {
        code: "ENOENT"
      });
      assert.equal(await readlink(join(f.web, "current")), "web-live");
      assert.equal(
        await readFile(join(f.manifests, "web.json"), "utf8"),
        "Web baseline"
      );
      assert.equal(
        await readFile(join(f.nginx, "tsz-web-upstream.inc"), "utf8"),
        "Web upstream"
      );
      const current = await readlink(join(f.admin, "current"));
      const verified = await verifyManifest({
        manifestPath: f.manifest,
        artifactRoot: current
      });
      if (failed) {
        assert.match(result.stderr, /"phase":"smoke","status":"failure"/);
        assert.match(result.stderr, /"phase":"rollback","status":"success"/);
        assert.equal(current, f.previous);
        assert.equal(await readFile(f.manifest, "utf8"), f.baseline);
        assert.equal(await readFile(f.tool, "utf8"), "installed verifier");
        assert.equal(
          await readFile(join(f.admin, "previous"), "utf8"),
          "older\n"
        );
      } else {
        assert.equal(verified.source.git_sha, "b".repeat(40));
        assert.equal(current, join(f.admin, "releases/after"));
        assert.equal(
          await readFile(join(f.admin, "previous"), "utf8"),
          "previous\n"
        );
      }
    }
  );
}

test("changed Admin build settings require publication at the same source SHA", async (t) => {
  const { baseline } = await fixture(t);
  const manifest = JSON.parse(baseline);
  const receipt = {
    schema_version: 1,
    component: "admin",
    identity: {
      repository: manifest.source.repository,
      sha: manifest.source.git_sha,
      tree: manifest.source.git_tree,
      runId: manifest.ci.run_id,
      attempt: 1
    },
    artifact_sha256: manifest.artifact.sha256,
    release_id: "before",
    platform: "linux",
    arch: "x64",
    node: process.versions.node,
    status: "passed",
    checks: { entry: "passed" },
    config: buildConfig("admin", {})
  };
  const result = selectComponent({
    component: "admin",
    candidate: {
      ...receipt,
      config: buildConfig("admin", { DEPLOY_VOICE_EDITOR: "false" })
    },
    state: { schema_version: 1, manifest, receipt }
  });
  assert.equal(result.action, "deploy");
  assert.equal(result.reason, "build-config-changed");
});
