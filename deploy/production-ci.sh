#!/usr/bin/env bash
set -euo pipefail

is_version_tag() {
  [[ "${GITHUB_REF:-}" =~ ^refs/tags/v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$ ]]
}

if [[ "${1:-}" == version-tag ]]; then
  is_version_tag
  exit
fi

if [[ "${1:-}" == image-context ]]; then
  if [[ "${GITHUB_REF:-}" == refs/heads/main && "${GITHUB_EVENT_NAME:-}" == workflow_dispatch ]]; then
    exit 0
  fi
  if is_version_tag && [[ "${GITHUB_EVENT_NAME:-}" == push &&
        "${GITHUB_JOB:-}" == production-hotfix-image &&
        "${GITHUB_RUN_ID:-}" =~ ^[1-9][0-9]*$ &&
        "${GITHUB_RUN_ATTEMPT:-}" =~ ^[1-9][0-9]*$ &&
        "${GITHUB_RUN_NUMBER:-}" =~ ^[1-9][0-9]*$ &&
        "${SOURCE_CI_RUN:-}" == "$GITHUB_RUN_ID" &&
        "${SOURCE_CI_ATTEMPT:-}" == "$GITHUB_RUN_ATTEMPT" &&
        "${SOURCE_CI_NUMBER:-}" == "$GITHUB_RUN_NUMBER" ]]; then
    exit 0
  fi
  echo 'Production image requires main dispatch or the same version-tag push CI attempt' >&2
  exit 1
fi

run_id="$1"
[[ "$run_id" =~ ^[1-9][0-9]*$ ]] || { echo 'Invalid source CI run ID' >&2; exit 1; }
gh api "repos/$GITHUB_REPOSITORY/actions/runs/$run_id" |
  jq -er --arg id "$run_id" --arg repo "$GITHUB_REPOSITORY_ID" --arg sha "$GITHUB_SHA" '
    select(
      (.id | tostring) == $id and .path == ".github/workflows/ci.yml" and
      .event == "push" and .head_branch == "main" and .head_sha == $sha and
      (.head_repository.id | tostring) == $repo and
      .status == "completed" and .conclusion == "success"
    ) | [.run_attempt, .run_number] |
      select(all(type == "number" and . > 0 and floor == .)) | @tsv
  '
