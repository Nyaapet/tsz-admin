#!/usr/bin/env bash
set -euo pipefail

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
