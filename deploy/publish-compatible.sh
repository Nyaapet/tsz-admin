#!/usr/bin/env bash
# Hold the shared lock while the frontend transaction runs. The backend holds
# the same lock while creating its persistent transaction lock.
set -euo pipefail
stage="$1"
component="$2"
expected_api_sha="$3"
[[ "$stage" =~ ^/opt/tsz-release-stage\.[a-zA-Z0-9]{6}$ ]]
[[ "$component" = web || "$component" = admin ]]
[[ -z "$expected_api_sha" || "$expected_api_sha" =~ ^[0-9a-f]{40}$ ]]
exec 8>/opt/tsz-cross-deploy.lock
flock -n 8 || { echo 'Cross-component deployment lock is busy' >&2; exit 1; }
[[ ! -e /opt/tsz-rust/deploy.lock ]] || { echo 'API deployment is active' >&2; exit 1; }
if [[ -n "$expected_api_sha" ]]; then
  active_api="$(/usr/bin/node "$stage/active-api.mjs")"
  /usr/bin/node -e '
    const actual = JSON.parse(process.argv[1]).source.git_sha;
    const expected = process.argv[2];
    if (actual !== expected) {
      console.error(`Active API changed before publication: expected ${expected}, got ${actual}`);
      process.exit(1);
    }
  ' "$active_api" "$expected_api_sha"
fi
bash "$stage/publish-release.sh" "$stage" "$component"
