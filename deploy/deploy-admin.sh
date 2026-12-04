#!/usr/bin/env bash
# Publish the verified test-mode CI package; compatibility flags select package settings.
set -euo pipefail
cd "$(dirname "$0")/.."
source deploy/deploy-source.sh
source deploy/deploy-ci-artifact.sh
source deploy/deploy-metrics.sh
source deploy/deploy-transport.sh

deploy_metrics_init admin local
deploy_phase source-check
deploy_tmp=""
cleanup() {
  local status=$? cleanup_status=0
  if [[ "$status" != 0 && -n "${DEPLOY_REMOTE_STAGE:-}" ]]; then
    echo "!! remote stage retained for recovery: $DEPLOY_REMOTE_STAGE" >&2
  fi
  if [[ "$status" = 0 ]]; then deploy_phase local-cleanup
  else deploy_phase local-cleanup failure; fi
  remove_deploy_build_tree || cleanup_status=1
  deploy_transport_cleanup
  if [[ -n "$deploy_tmp" ]]; then
    deploy_metrics_remote_summary "$deploy_tmp/remote-publish.log"
    rm -rf -- "$deploy_tmp" || cleanup_status=1
  fi
  if [[ "$cleanup_status" = 0 ]]; then deploy_phase_end success
  else deploy_phase_end failure; status=1; fi
  deploy_metrics_finish "$status"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# Reject invalid settings before even querying the server.
node --input-type=module -e 'import {buildConfig} from "./deploy/release-artifact.mjs"; buildConfig("admin");'
deploy_candidate_checkpoint before-component
prepare_deploy_source admin
deploy_tmp="$(mktemp -d /tmp/tsz-admin-deploy.XXXXXX)"
deploy_transport_init "$deploy_tmp"
deploy_phase node-check
required_node_version="v$(git show "$DEPLOY_GIT_SHA:.node-version" | tr -d '[:space:]')"
[[ "$(node --version)" = "$required_node_version" ]] || { echo "!! local Node must be $required_node_version" >&2; exit 1; }
[[ "$(deploy_ssh tshb-test '/usr/bin/node --version')" = "$required_node_version" ]] || { echo "!! server Node must be $required_node_version" >&2; exit 1; }
started="$SECONDS"
echo '==> download and verify admin CI package'
prepare_deploy_artifact admin "$deploy_tmp"
echo "==> package ready after $((SECONDS - started))s"
# Verify the exported candidate's contract before any server write.
deploy_phase api-contract
candidate_lock="$DEPLOY_BUILD_ROOT/pnpm-lock.yaml"
if ! cmp -s pnpm-lock.yaml "$candidate_lock" ||
  ! cmp -s node_modules/.pnpm/lock.yaml "$candidate_lock"; then
  deploy_source_error 'run pnpm install --frozen-lockfile for the exact candidate before deployment'
  exit 1
fi
ln -s "$PWD/node_modules" "$DEPLOY_BUILD_ROOT/node_modules"
api_sha="$(cd "$DEPLOY_BUILD_ROOT" && node deploy/check-api-contract.mjs)"
[[ -z "${DEPLOY_EXPECTED_API_SHA:-}" || "$DEPLOY_EXPECTED_API_SHA" = "$api_sha" ]] || {
  deploy_source_error 'verified API SHA does not match the expected API SHA'
  exit 1
}
export DEPLOY_EXPECTED_API_SHA="$api_sha"
select_deploy_component admin "$deploy_tmp"
if [[ "$DEPLOY_COMPONENT_ACTION" = skip ]]; then
  accepted_sha="$(node -e 'const s=require(process.argv[1]); if(s.action!=="skip" || !s.accepted_sha) process.exit(1); process.stdout.write(s.accepted_sha)' "$deploy_tmp/selection.json")"
  deploy_component_result "$accepted_sha" "$DEPLOY_EXPECTED_API_SHA"
  echo '✓ admin unchanged; existing accepted version verified; remote writes=0; local build=0'
  exit 0
fi
publish_deploy_artifact admin "$deploy_tmp"
deploy_component_result "$DEPLOY_GIT_SHA" "$DEPLOY_EXPECTED_API_SHA"
echo "✓ admin accepted; total $((SECONDS - started))s; local build=0"
