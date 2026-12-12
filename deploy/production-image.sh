#!/usr/bin/env bash
set -euo pipefail

bundle="$1"
component=admin
repo_root="$(cd "$(dirname "$0")/.." && pwd -P)"
cd "$repo_root"
work="$(mktemp -d)"
container=""
cleanup() {
  if [[ -n "$container" ]]; then docker rm -f "$container" >/dev/null; fi
  find "$work" -depth -delete
}
trap cleanup EXIT

[[ "$DEPLOY_TARGET" = production ]]
bash deploy/production-ci.sh image-context
[[ "$(git -C "$repo_root" rev-parse HEAD)" = "$GITHUB_SHA" ]]
export DEPLOY_GIT_TREE="$(git -C "$repo_root" rev-parse HEAD^{tree})"
node --input-type=module - "$bundle" "$work/artifact" <<'NODE'
import { buildConfig, verifyRelease } from './deploy/release-artifact.mjs';
const [bundle, output] = process.argv.slice(2);
const env = process.env;
await verifyRelease(bundle, {
  component: 'admin',
  identity: {
    repository: env.GITHUB_REPOSITORY,
    sha: env.GITHUB_SHA,
    tree: env.DEPLOY_GIT_TREE,
    runId: Number(env.GITHUB_RUN_ID),
    attempt: Number(env.GITHUB_RUN_ATTEMPT),
    ...(env.GITHUB_REF_TYPE === 'tag' ? { remoteRef: env.GITHUB_REF } : {})
  },
  config: buildConfig('admin')
}, output);
NODE
cp "$repo_root/apps/admin/deploy/nginx.conf" "$work/nginx.conf"
# Image IDs must survive loading on the production containerd image store.
docker info --format '{{json .DriverStatus}}' |
  jq -e 'any(.[]; . == ["driver-type", "io.containerd.snapshotter.v1"])' >/dev/null
release_id="$(jq -er .release_id "$bundle/release.json")"
artifact_sha="$(jq -er .artifact_sha256 "$bundle/release.json")"
image="tsz-production-$component:$release_id"
docker build --platform linux/amd64 --tag "$image" \
  --label "org.opencontainers.image.revision=$GITHUB_SHA" \
  --label "org.opencontainers.image.source=https://github.com/$GITHUB_REPOSITORY" \
  --label "io.tsz.release.id=$release_id" \
  --label "io.tsz.release.artifact-sha256=$artifact_sha" \
  --file "$repo_root/deploy/production.Dockerfile" "$work"
image_id="$(docker image inspect "$image" --format '{{.Id}}')"
[[ "$(docker image inspect "$image" --format '{{.Os}}/{{.Architecture}}')" = linux/amd64 ]]
container="$(docker create --platform linux/amd64 -p "127.0.0.1::3001" "$image_id")"
mkdir "$work/from-image"
docker cp "$container:/srv/tsz-admin/." "$work/from-image"
node deploy/provenance.mjs verify-candidate --manifest "$bundle/candidate.json" \
  --artifact-root "$work/from-image"
docker start "$container" >/dev/null
address="$(docker port "$container" 3001/tcp)"
ready=false
for attempt in {1..30}; do
  if curl --noproxy '*' -fsS --max-time 3 "http://$address/version.json" |
    jq -e --arg release "$release_id" '.release_id == $release' >/dev/null; then
    ready=true
    break
  fi
  sleep 1
done
if [[ "$ready" != true ]]; then
  docker logs "$container" >&2
  exit 1
fi
curl --noproxy '*' -fsS --max-time 10 "http://$address/login" >/dev/null

docker save "$image" | gzip -n > "$bundle/image.tar.gz"
image_archive_sha="$(sha256sum "$bundle/image.tar.gz" | cut -d' ' -f1)"
jq --arg image "$image" --arg iid "$image_id" --arg sha "$image_archive_sha" \
  --argjson source_run "$SOURCE_CI_RUN" --argjson source_attempt "$SOURCE_CI_ATTEMPT" \
  --argjson source_number "$SOURCE_CI_NUMBER" '{
    schema_version: 1, component, identity, config, release_id, app_version, platform, arch,
    artifact_sha256, release_archive_sha256: .archive_sha256,
    source_ci: {run_id: $source_run, attempt: $source_attempt, number: $source_number},
    image: {tag: $image, id: $iid, archive_sha256: $sha}
  }' "$bundle/release.json" > "$bundle/image.json"
cat "$bundle/image.json"
