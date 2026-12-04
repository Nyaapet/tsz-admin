import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, realpathSync } from "node:fs";

const manifestPath = "/opt/tsz-deploy-manifests/api.json";
const upstreamPath = "/etc/nginx/tsz-api-upstream.inc";
const slots = {
  8383: ["tsz-rust.service", "/opt/tsz-rust/target/release/tsz-rust"],
  18384: ["tsz-rust-slot.service", "/opt/tsz-rust/slots/18384/tsz-rust"]
};

function mainPid(unit) {
  return execFileSync("systemctl", ["show", unit, "-p", "MainPID", "--value"], {
    encoding: "utf8",
    timeout: 3000
  }).trim();
}

export function readActiveApi() {
  const manifestBytes = readFileSync(manifestPath, "utf8");
  const manifest = JSON.parse(manifestBytes);
  assert.equal(manifest.component, "api");
  assert.ok(
    ["Nyaapet/tsz-rust", "LonelyFellas/tsz-rust"].includes(
      manifest.source.repository
    )
  );
  assert.equal(manifest.source.remote_ref, "refs/heads/main");
  assert.match(manifest.source.git_sha, /^[0-9a-f]{40}$/);

  const managed = existsSync(upstreamPath);
  const upstream = managed ? readFileSync(upstreamPath, "utf8") : null;
  const port = managed
    ? /^proxy_pass http:\/\/127\.0\.0\.1:(8383|18384);\n$/.exec(upstream)?.[1]
    : "8383";
  assert.ok(port, "API upstream include is invalid");
  const [unit, artifact] = slots[port];
  assert.equal(manifest.artifact.path, artifact);

  const pid = mainPid(unit);
  assert.match(pid, /^[1-9][0-9]*$/, "Active API service has no MainPID");
  const processBinary = `/proc/${pid}/exe`;
  assert.equal(realpathSync(processBinary), artifact);
  const digest = createHash("sha256")
    .update(readFileSync(processBinary))
    .digest("hex");
  assert.equal(digest, manifest.artifact.sha256);

  const routes = [
    new URL("https://test.tianshengzhi.com/api/v1/auth/me"),
    new URL("https://admin-test.tianshengzhi.com/api/v1/admin/profile")
  ];
  if (managed) routes.push(new URL("http://127.0.0.1:18382/api/v1/auth/me"));
  for (const route of routes) {
    const response = execFileSync(
      "curl",
      [
        "--noproxy",
        "*",
        "-sS",
        "-m",
        "3",
        "-D",
        "-",
        "-o",
        "/dev/null",
        "-w",
        "\n%{http_code}",
        ...(route.protocol === "https:"
          ? ["--resolve", `${route.hostname}:443:127.0.0.1`]
          : []),
        route.href
      ],
      { encoding: "utf8", timeout: 4000 }
    );
    assert.equal(response.slice(-4), "\n401", `${route.host} API probe failed`);
    const observed = [
      ...response.matchAll(/^X-TSZ-API-Slot:[ \t]*([^\r\n]*)\r?$/gim)
    ];
    if (managed || observed.length) {
      assert.deepEqual(
        observed.map((header) => header[1]),
        [port]
      );
    }
  }

  assert.equal(mainPid(unit), pid);
  assert.equal(readFileSync(manifestPath, "utf8"), manifestBytes);
  assert.equal(existsSync(upstreamPath), managed);
  if (managed) assert.equal(readFileSync(upstreamPath, "utf8"), upstream);
  return manifest;
}

if (import.meta.main) console.log(JSON.stringify(readActiveApi()));
