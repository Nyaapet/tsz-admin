#!/usr/bin/env bash

# 受信工具取自 origin/main 的目标 commit，CI 包独立下载校验。
# 临时源码目录只提供验证和远端事务工具，不安装依赖或构建。
#
# 前缀取 /tmp 的真实路径：macOS 上 /tmp 是指向 /private/tmp 的符号链接，而
# provenance.mjs 判断「自己是不是主模块」用的是 import.meta.url(已解析符号链接)与
# argv[1](原样传入)比对。用带符号链接的路径去 node 它，CLI 会整段不执行且静默退出 0——
# 上一版就是这样把产物 rsync 上了服务器却没生成 manifest。
DEPLOY_BUILD_ROOT_PREFIX="$(cd /tmp && pwd -P)/tsz-deploy-build."
DEPLOY_BUILD_ROOT=""

deploy_source_error() {
  printf 'deployment source gate: %s\n' "$1" >&2
  return 1
}

deploy_source_warn() {
  printf 'deployment source gate: %s\n' "$1" >&2
}

deploy_remote_main_sha() {
  git ls-remote --exit-code origin refs/heads/main | awk 'NR == 1 { print $1 }'
}

deploy_github_repository() {
  local origin_url="$1"
  local repository
  case "$origin_url" in
    git@github.com:*) repository="${origin_url#git@github.com:}" ;;
    ssh://git@github.com/*) repository="${origin_url#ssh://git@github.com/}" ;;
    https://github.com/*) repository="${origin_url#https://github.com/}" ;;
    *) deploy_source_error "origin is not a supported GitHub URL"; return 1 ;;
  esac
  repository="${repository%.git}"
  if [[ ! "$repository" =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]]; then
    deploy_source_error "cannot derive a safe owner/repository from origin"
    return 1
  fi
  printf '%s\n' "$repository"
}

deploy_worktree_status() {
  local status_output
  status_output="$(git status --porcelain)" || {
    deploy_source_error "cannot read working tree status"
    return 1
  }
  printf '%s' "$status_output"
}

# 构建目录里绝不能有 Next/Vite 会读的 ignored 环境文件。git archive 只吐 commit 里的
# 文件，正常情况下这一定成立；仍然显式断言一次，让「产物不含本地环境变量」是被检查出来的
# 结论而不是推理出来的。
reject_ignored_build_env() {
  local component="$1"
  local root="$2"
  [[ -n "$root" ]] || {
    deploy_source_error "build root is required"
    return 1
  }
  local candidates=()
  case "$component" in
    web)
      candidates=(apps/web/.env apps/web/.env.local apps/web/.env.production.local)
      ;;
    admin)
      candidates=(
        apps/admin/.env
        apps/admin/.env.local
        apps/admin/.env.test
        apps/admin/.env.test.local
      )
      ;;
    *) deploy_source_error "component must be web or admin"; return 1 ;;
  esac
  local candidate
  for candidate in "${candidates[@]}"; do
    if [[ -e "$root/$candidate" || -L "$root/$candidate" ]]; then
      deploy_source_error "ignored build environment file exists: $root/$candidate"
      return 1
    fi
  done
}

wait_for_http_status() {
  local label="$1"
  local url="$2"
  local expected_status="$3"
  local max_attempts="$4"
  local retry_delay="$5"
  local attempt status

  for ((attempt = 1; attempt <= max_attempts; attempt++)); do
    status="$(curl -sS -m 8 -o /dev/null -w "%{http_code}" "$url" || true)"
    printf '%s attempt %d/%d -> %s\n' \
      "$label" "$attempt" "$max_attempts" "${status:-curl-error}"
    [[ "$status" = "$expected_status" ]] && return 0
    ((attempt == max_attempts)) || sleep "$retry_delay"
  done

  return 1
}

# 服务器上 nginx 配置所在目录。部署脚本 source 本文件时总是这个值；测试会把它指到假服务器目录。
DEPLOY_NGINX_CONF_DIR=/etc/nginx/conf.d
# install_nginx_configs 在服务器上建的暂存目录，只在远端事务开始前由部署脚本 EXIT trap 里的
# remove_nginx_stage 兜底清理（rsync 失败、被打断）；事务一开始清理就交给远端自己。
DEPLOY_NGINX_STAGE=""

# 暂存路径会拼进远端 rm -rf：只认 mktemp 在固定前缀后生成的 6 位字母数字。
is_nginx_stage_path() {
  local suffix="${1#"${DEPLOY_NGINX_CONF_DIR%/*}/.tsz-deploy-nginx."}"
  [[ "$suffix" != "$1" && "$suffix" =~ ^[A-Za-z0-9]{6}$ ]]
}

remove_nginx_stage() {
  local stage="${DEPLOY_NGINX_STAGE:-}"
  [[ -n "$stage" ]] || return 0
  DEPLOY_NGINX_STAGE=""
  is_nginx_stage_path "$stage" || {
    printf '!! refusing to clean unexpected nginx stage: %s\n' "$stage" >&2
    return 1
  }
  ssh tshb-test "rm -rf -- '$stage'"
}

# 把 tsz.conf 与 tsz-test-domains.conf 换装到服务器并 reload。直接 rsync 覆盖的话，nginx -t
# 不过时坏配置就留在磁盘上：在跑的 nginx 不受影响，但下次 restart / 整机重启时 ExecStartPre 的
# nginx -t 失败，IP 入口、8081、禅道全起不来，certbot 续期时的 reload 也会失败。
# 所以先传到暂存目录（与 conf.d 同一文件系统、不在 nginx 任何 include 通配里），再在一次远端
# 事务里备份 -> mv 原子替换 -> nginx -t：不过就恢复原文件、不 reload、非零退出；通过才 reload。
install_nginx_configs() {
  local build_root="$1"
  local stage_prefix="${DEPLOY_NGINX_CONF_DIR%/*}/.tsz-deploy-nginx."
  DEPLOY_NGINX_STAGE="$(ssh tshb-test "mktemp -d '${stage_prefix}XXXXXX'")" || return 1
  is_nginx_stage_path "$DEPLOY_NGINX_STAGE" || {
    printf '!! unexpected nginx stage path: %s\n' "$DEPLOY_NGINX_STAGE" >&2
    return 1
  }
  rsync -az --no-o --no-g "$build_root/deploy/nginx/tshb-test.conf" \
    "tshb-test:$DEPLOY_NGINX_STAGE/tsz.conf" || return 1
  rsync -az --no-o --no-g "$build_root/deploy/nginx/tshb-test-domains.conf" \
    "tshb-test:$DEPLOY_NGINX_STAGE/tsz-test-domains.conf" || return 1
  # 事务一开始，暂存目录（含备份）就只归远端管：本地被 Ctrl-C 时 ssh 客户端退出，远端事务
  # 没有 pty 收不到 SIGHUP、会继续跑完，本地 trap 若再并发 rm -rf 就会删掉回滚要用的备份。
  # 代价是远端 bash 没起来时 /etc/nginx 下会留一个不被 include 的隐藏目录。
  local stage="$DEPLOY_NGINX_STAGE"
  DEPLOY_NGINX_STAGE=""
  # 远端脚本整段包在 { } 里：bash -s 边读边执行，包起来才保证读完整段再动手，
  # 不会因连接中途断开只执行到「已替换、未测试」。
  ssh tshb-test "bash -s -- '$stage' '$DEPLOY_NGINX_CONF_DIR' tsz.conf tsz-test-domains.conf" < "$build_root/deploy/install-nginx-local.sh"
}

# 本地 boot 闸起的子进程句柄：verify_standalone_boot 起服务前写入，收进程只走
# stop_standalone_boot 一条路径（deploy-web.sh 的 EXIT trap 里再兜一次）。
DEPLOY_BOOT_PID=""

stop_standalone_boot() {
  local pid="${DEPLOY_BOOT_PID:-}"
  [[ -n "$pid" ]] || return 0
  DEPLOY_BOOT_PID=""
  # 整段包起来重定向 stderr：被 kill 的后台任务，bash 会在下一个命令边界（这里是轮询用的
  # sleep）往 stderr 打一行 "Terminated: 15"，只重定向 wait 挡不住，部署日志里看着像出事了。
  local tick
  {
    kill "$pid" 2>/dev/null || true
    # 先给 SIGTERM 两秒收尾，赖着不走再 SIGKILL：trap 里绝不能无限 wait。
    for ((tick = 0; tick < 20; tick++)); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.1
    done
    if kill -0 "$pid" 2>/dev/null; then
      kill -9 "$pid" 2>/dev/null || true
    fi
    wait "$pid" || true
  } 2>/dev/null
  return 0
}

# 用 node 自己绑一次来判端口空不空：本机不一定有 lsof/ss，而 node 是部署脚本的硬前置。
port_is_free() {
  node -e 'const s = require("net").createServer();
s.once("error", () => process.exit(1));
s.listen(Number(process.argv[1]), "127.0.0.1", () => s.close(() => process.exit(0)));' "$1" 2>/dev/null
}

# 部署前在本地启动并验证从 CI 下载的 standalone 制品，再决定是否上传：
# 2026-08-21 @swc/helpers 0.5.23 的 exports 新增 module-sync 条件，require() 命中未被 file
# tracing 追到的 esm/，产物启动即 MODULE_NOT_FOUND，就是这样一路全绿到服务器上才炸的。
# 而 rsync --delete 一旦跑完，服务器上原本能用的那份已被覆盖，脚本又只认 origin/main、
# 退不回去，站点只能一直 502——所以这道闸必须在写服务器之前。
verify_standalone_boot() {
  local artifact_root="${1%/}"
  local entry="$2"
  [[ -n "$artifact_root" && -n "$entry" ]] || {
    deploy_source_error "artifact root and entry are required"
    return 1
  }
  [[ -f "$artifact_root/$entry" ]] || {
    deploy_source_error "staged standalone entry is missing: $artifact_root/$entry"
    return 1
  }

  local attempt port url deadline
  local status="" boot_alive="" boot_started=""
  # 日志落在产物目录「旁边」而不是 /tmp 里：产物目录归调用方的 trap 清理，中途被 Ctrl-C
  # 打断也不会留垃圾；同时绝不能落进产物内部，那会被 rsync 送上服务器。
  local log="${artifact_root}.boot.log"

  for ((attempt = 1; attempt <= 3; attempt++)); do
    # 高位随机端口 + 换端口重试：本机可能正跑着 dev server 或上一次部署的残留。
    port=$((40000 + RANDOM % 20000))
    url="http://127.0.0.1:${port}/"
    # 起之前先自己绑一次探真空：端口上若已有人，对方的 200 会被误记成产物起来了。
    if ! port_is_free "$port"; then
      deploy_source_warn "本地 boot 端口 ${port} 被占用，换端口重试"
      continue
    fi
    : >"$log"
    # 只绑回环，且与构建一样跑在干净 env 里：产物起不起得来只能取决于产物自身，
    # 不能取决于跑脚本这台机器的环境变量。
    (
      cd "$artifact_root" || exit 1
      exec env -i PATH="$PATH" TMPDIR="${TMPDIR:-/tmp}" \
        NODE_ENV=production HOSTNAME=127.0.0.1 PORT="$port" node "$entry"
    ) >"$log" 2>&1 &
    DEPLOY_BOOT_PID=$!
    boot_started=1

    status=""
    boot_alive=1
    # 墙钟上限（默认 45s，测试可调短），且进程一死立刻收工：
    # 起不来的产物不该把部署挂在这里。
    deadline=$((SECONDS + ${DEPLOY_BOOT_TIMEOUT_SECONDS:-45}))
    while ((SECONDS < deadline)); do
      if ! kill -0 "$DEPLOY_BOOT_PID" 2>/dev/null; then
        boot_alive=""
        break
      fi
      status="$(curl -sS -m 5 -o /dev/null -w '%{http_code}' "$url" 2>/dev/null || true)"
      if [[ "$status" = 200 ]]; then
        # 收下这个 200 之前再确认产物进程还活着：探真空到起服务之间端口仍可能被别人抢走，
        # 那样应答的就不是产物，这个 200 不能算数。
        kill -0 "$DEPLOY_BOOT_PID" 2>/dev/null || boot_alive=""
        break
      fi
      sleep 0.5
    done
    stop_standalone_boot

    if [[ "$status" = 200 && -n "$boot_alive" ]]; then
      rm -f -- "$log"
      printf '==> staged standalone boot: GET / -> 200 (127.0.0.1:%s)\n' "$port"
      return 0
    fi
    if grep -q EADDRINUSE "$log"; then
      deploy_source_warn "本地 boot 端口 ${port} 被占用，换端口重试"
      continue
    fi
    break
  done

  if [[ -z "$boot_started" ]]; then
    rm -f -- "$log"
    deploy_source_error "no free local port for the boot check after 3 tries; artifact unverified"
    return 1
  fi

  printf '%s\n' '---- staged standalone boot log ----' >&2
  tail -n 40 -- "$log" >&2 || true
  rm -f -- "$log"
  # curl 连不上时 %{http_code} 是 000，照抄进结论里反而费解；产物进程已经死了的话，
  # 拿到的状态码也不是它应答的，同样不该写进结论。
  local outcome="${status:-no-response}"
  [[ "$outcome" != 000 ]] || outcome="no-response"
  [[ -n "$boot_alive" ]] || outcome="process exited"
  deploy_source_error "staged standalone artifact failed to boot locally (GET / -> ${outcome})"
  return 1
}

# 同一精确 SHA 的最新 run/attempt；重新查询只能比较，不能更新已绑定的证据。
deploy_latest_ci_record() {
  local repository="$1" target_sha="$2" record
  record="$(gh api "repos/$repository/actions/runs?branch=main&head_sha=$target_sha&per_page=100" \
    --jq '[.workflow_runs[] | select(.name == "CI")] | sort_by([.created_at, .id]) | last | if . == null then empty else [.id, .status, (.conclusion // "-"), .html_url, .run_attempt, .head_sha, .head_branch] | @tsv end')" || {
    deploy_source_error "GitHub CI query failed"; return 1;
  }
  [[ -n "$record" && "$record" != *$'\n'* ]] || {
    deploy_source_error "no unique CI run exists for the exact main SHA"; return 1;
  }
  local id status conclusion url attempt sha branch extra
  IFS=$'\t' read -r id status conclusion url attempt sha branch extra <<<"$record"
  [[ "$id" =~ ^[1-9][0-9]{0,14}$ && "$attempt" =~ ^[1-9][0-9]{0,14}$ ]] || {
    deploy_source_error "CI run ID or attempt is invalid"; return 1;
  }
  [[ "$url" = "https://github.com/$repository/actions/runs/$id" && "$sha" = "$target_sha" && "$branch" = main && -z "$extra" ]] || {
    deploy_source_error "CI run source does not match repository and exact main SHA"; return 1;
  }
  printf '%s\n' "$record"
}

deploy_ci_record() {
  local record id status conclusion rest
  record="$(deploy_latest_ci_record "$1" "$2")" || return 1
  IFS=$'\t' read -r id status conclusion rest <<<"$record"
  [[ "$status" = completed && "$conclusion" = success ]] || {
    deploy_source_error "exact main CI is not completed/success"; return 1;
  }
  printf '%s\n' "$record"
}

# Return 75 only when fresh authoritative evidence proves this exact candidate
# has been superseded. Query errors and unsuccessful/unknown CI remain failures.
deploy_candidate_current() {
  local sha="${DEPLOY_EXPECTED_SHA:-}" id="${DEPLOY_EXPECTED_CI_RUN_ID:-}" attempt="${DEPLOY_EXPECTED_CI_RUN_ATTEMPT:-}"
  [[ "$sha" =~ ^[0-9a-f]{40}$ && "$id" =~ ^[1-9][0-9]{0,14}$ && "$attempt" =~ ^[1-9][0-9]{0,14}$ ]] || {
    deploy_source_error 'automatic candidate requires an exact SHA and CI run/attempt'; return 1;
  }
  local remote_sha origin_url repository record latest_id status conclusion url latest_attempt record_sha branch extra
  origin_url="$(git remote get-url origin)" || return 1
  repository="$(deploy_github_repository "$origin_url")" || return 1
  [[ "$repository" = Nyaapet/tsz-admin ]] || { deploy_source_error 'automatic candidate repository mismatch'; return 1; }
  remote_sha="$(deploy_remote_main_sha)" || { deploy_source_error 'cannot read origin/main for candidate check'; return 1; }
  [[ "$remote_sha" =~ ^[0-9a-f]{40}$ ]] || { deploy_source_error 'invalid origin/main for candidate check'; return 1; }
  DEPLOY_CANDIDATE_MAIN_SHA="$remote_sha"
  DEPLOY_CANDIDATE_LATEST_ID=""
  DEPLOY_CANDIDATE_LATEST_ATTEMPT=""
  if [[ "$remote_sha" != "$sha" ]]; then
    DEPLOY_CANDIDATE_REASON=main-moved
    return 75
  fi
  record="$(deploy_latest_ci_record "$repository" "$sha")" || return 1
  IFS=$'\t' read -r latest_id status conclusion url latest_attempt record_sha branch extra <<<"$record"
  case "$status" in
    queued | in_progress | waiting | pending | requested) [[ "$conclusion" = - ]] || { deploy_source_error 'invalid pending candidate CI conclusion'; return 1; } ;;
    completed)
      case "$conclusion" in success | failure | neutral | cancelled | skipped | timed_out | action_required | startup_failure | stale) ;;
        *) deploy_source_error 'unknown completed candidate CI conclusion'; return 1 ;;
      esac ;;
    *) deploy_source_error 'unknown candidate CI status'; return 1 ;;
  esac
  DEPLOY_CANDIDATE_LATEST_ID="$latest_id"
  DEPLOY_CANDIDATE_LATEST_ATTEMPT="$latest_attempt"
  remote_sha="$(deploy_remote_main_sha)" || { deploy_source_error 'cannot re-read origin/main for candidate check'; return 1; }
  [[ "$remote_sha" =~ ^[0-9a-f]{40}$ ]] || { deploy_source_error 'invalid origin/main for candidate recheck'; return 1; }
  DEPLOY_CANDIDATE_MAIN_SHA="$remote_sha"
  if [[ "$remote_sha" != "$sha" ]]; then
    DEPLOY_CANDIDATE_REASON=main-moved
    return 75
  fi
  if ((latest_id > id || (latest_id == id && latest_attempt > attempt))); then
    DEPLOY_CANDIDATE_REASON=ci-superseded
    return 75
  fi
  [[ "$latest_id" = "$id" && "$latest_attempt" = "$attempt" ]] || {
    deploy_source_error 'latest candidate CI is older than the expected identity'; return 1;
  }
  [[ "$status" = completed && "$conclusion" = success ]] || {
    deploy_source_error 'exact candidate CI is not completed/success'; return 1;
  }
}

# This helper must run directly in the entrypoint shell, before remote staging.
# Exiting invokes its normal cleanup; no candidate is accepted or relabelled.
deploy_candidate_checkpoint() {
  local phase="$1" status=0
  [[ "${DEPLOY_AUTO_SKIP_STALE:-}" = 1 ]] || return 0
  [[ "${DEPLOY_REMOTE_STAGE_CREATED:-0}" = 0 ]] || {
    deploy_source_error 'cannot skip a candidate after remote staging'; return 1;
  }
  [[ "$phase" =~ ^[a-z-]+$ ]] || return 1
  deploy_candidate_current || status=$?
  [[ "$status" != 0 ]] || return 0
  [[ "$status" = 75 ]] || return "$status"
  printf '[deploy-candidate] outcome=superseded phase=%s reason=%s candidate_sha=%s current_main=%s expected_ci=%s/%s latest_ci=%s/%s remote_writes=0\n' \
    "$phase" "$DEPLOY_CANDIDATE_REASON" "$DEPLOY_EXPECTED_SHA" "$DEPLOY_CANDIDATE_MAIN_SHA" \
    "$DEPLOY_EXPECTED_CI_RUN_ID" "$DEPLOY_EXPECTED_CI_RUN_ATTEMPT" "$DEPLOY_CANDIDATE_LATEST_ID" "$DEPLOY_CANDIDATE_LATEST_ATTEMPT"
  if [[ -n "${GITHUB_STEP_SUMMARY:-}" ]]; then
    printf '\n### Superseded deployment candidate\n\nOutcome: **superseded** (%s, %s). Remote writes: **0**.\n\nCandidate: `%s`, CI `%s/%s`. Current main: `%s`; latest CI: `%s/%s`.\n' \
      "$phase" "$DEPLOY_CANDIDATE_REASON" "$DEPLOY_EXPECTED_SHA" "$DEPLOY_EXPECTED_CI_RUN_ID" "$DEPLOY_EXPECTED_CI_RUN_ATTEMPT" \
      "$DEPLOY_CANDIDATE_MAIN_SHA" "$DEPLOY_CANDIDATE_LATEST_ID" "$DEPLOY_CANDIDATE_LATEST_ATTEMPT" >> "$GITHUB_STEP_SUMMARY" || deploy_source_warn 'cannot append superseded candidate summary'
  fi
  if [[ -n "${DEPLOY_SUPERSEDED_MARKER:-}" ]]; then
    printf '%s\n' "$DEPLOY_CANDIDATE_REASON" > "$DEPLOY_SUPERSEDED_MARKER" || {
      deploy_source_error 'cannot write superseded candidate marker'
      return 1
    }
  fi
  exit 0
}

deploy_component_result() {
  local component_sha="$1" api_sha="${2:-}"
  [[ "$component_sha" =~ ^[0-9a-f]{40}$ ]] || {
    deploy_source_error "component result SHA is invalid"
    return 1
  }
  [[ -z "${DEPLOY_COMPONENT_RESULT_MARKER:-}" ]] ||
    printf '%s\t%s\n' "$component_sha" "$api_sha" > "$DEPLOY_COMPONENT_RESULT_MARKER"
}

prepare_deploy_source() {
  local component="$1"
  case "$component" in
    web | admin) ;;
    *) deploy_source_error "component must be web or admin"; return 1 ;;
  esac
  command -v gh >/dev/null 2>&1 || {
    deploy_source_error "gh is required to prove the exact CI run"
    return 1
  }

  # 目标 commit 直接取自 origin/main：部署的永远是 main 的 HEAD，与本地在哪个分支无关。
  local target_sha git_tree origin_url repository ci_run
  target_sha="$(deploy_remote_main_sha)" || {
    deploy_source_error "cannot read origin/main"
    return 1
  }
  [[ "$target_sha" =~ ^[0-9a-f]{40}$ ]] || {
    deploy_source_error "origin/main is not a full lowercase commit SHA"
    return 1
  }
  if [[ "${DEPLOY_EXPECTED_SHA+x}" = x ]]; then
    [[ "$DEPLOY_EXPECTED_SHA" =~ ^[0-9a-f]{40}$ && "$DEPLOY_EXPECTED_SHA" = "$target_sha" ]] || {
      deploy_source_error "DEPLOY_EXPECTED_SHA must equal current origin/main (full lowercase SHA)"
      return 1
    }
  fi
  if ! git cat-file -e "${target_sha}^{commit}" 2>/dev/null; then
    git fetch --no-tags --quiet origin main || {
      deploy_source_error "cannot fetch origin/main"
      return 1
    }
    git cat-file -e "${target_sha}^{commit}" 2>/dev/null || {
      deploy_source_error "origin/main commit is still missing after fetch"
      return 1
    }
  fi
  git_tree="$(git rev-parse "${target_sha}^{tree}")" || {
    deploy_source_error "cannot read the target commit tree"
    return 1
  }
  [[ "$git_tree" =~ ^[0-9a-f]{40}$ ]] || {
    deploy_source_error "target tree is not a full lowercase SHA"
    return 1
  }

  origin_url="$(git remote get-url origin)"
  repository="$(deploy_github_repository "$origin_url")" || return 1
  [[ "$component" = admin && "$repository" = Nyaapet/tsz-admin ]] || {
    deploy_source_error "Admin deployment requires Nyaapet/tsz-admin"; return 1
  }
  ci_run="$(deploy_ci_record "$repository" "$target_sha")" || return 1
  local run_id run_status run_conclusion run_url run_attempt
  IFS=$'\t' read -r run_id run_status run_conclusion run_url run_attempt _ <<<"$ci_run"
  if [[ "${DEPLOY_EXPECTED_CI_RUN_ID+x}" = x || "${DEPLOY_EXPECTED_CI_RUN_ATTEMPT+x}" = x ]]; then
    [[ "${DEPLOY_EXPECTED_CI_RUN_ID:-}" = "$run_id" && "${DEPLOY_EXPECTED_CI_RUN_ATTEMPT:-}" = "$run_attempt" ]] || {
      deploy_source_error "expected CI run/attempt changed"; return 1;
    }
  fi
  DEPLOY_CI_RECORD="$ci_run"

  # 工作区状态不再是门，但保留提醒：让人一眼看出「跑脚本的这棵树不是被部署的东西」。
  local worktree_status worktree_head
  worktree_status="$(deploy_worktree_status)" || worktree_status=""
  [[ -z "$worktree_status" ]] ||
    deploy_source_warn "工作区有未提交改动，不会进入产物"
  worktree_head="$(git rev-parse HEAD 2>/dev/null)" || worktree_head=""
  [[ "$worktree_head" = "$target_sha" ]] ||
    deploy_source_warn "工作区 HEAD (${worktree_head:-unknown}) 不是 origin/main，产物仍按 origin/main 构建"

  export DEPLOY_GIT_SHA="$target_sha"
  export DEPLOY_GIT_TREE="$git_tree"
  export DEPLOY_REPOSITORY="$repository"
  export DEPLOY_CI_RUN_ID="$run_id"
  export DEPLOY_CI_RUN_URL="$run_url"
  export DEPLOY_CI_RUN_ATTEMPT="$run_attempt"
  printf 'deployment source gate: %s @ %s, CI %s\n' \
    "$repository" "$target_sha" "$run_url"
}

# 导出精确候选中的受信工具；该目录永远不用于重建发布产物。
prepare_deploy_tools() {
  local component="$1"
  [[ "${DEPLOY_GIT_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || {
    deploy_source_error "source gate has not been prepared"
    return 1
  }
  local root
  root="$(mktemp -d "${DEPLOY_BUILD_ROOT_PREFIX}XXXXXX")" || {
    deploy_source_error "cannot create a build directory"
    return 1
  }
  # 先记住路径再做任何可能失败的事，失败时 trap 才能清掉它。
  DEPLOY_BUILD_ROOT="$root"
  printf '==> export %s -> %s\n' "$DEPLOY_GIT_SHA" "$root"
  git archive --format=tar "$DEPLOY_GIT_SHA" | tar -xf - -C "$root" || {
    deploy_source_error "cannot export the target commit into the build tree"
    return 1
  }
  reject_ignored_build_env "$component" "$root" || return 1

}

remove_deploy_build_tree() {
  local root="${DEPLOY_BUILD_ROOT:-}"
  [[ -n "$root" ]] || return 0
  case "$root" in
    "$DEPLOY_BUILD_ROOT_PREFIX"*) rm -rf -- "$root" ;;
    *)
      printf '!! refusing to clean unexpected build root: %s\n' "$root" >&2
      return 1
      ;;
  esac
}

# 复用原生 candidate 验证（含制品摘要），额外把来源与本次不可变的门禁证据绑定。
# schema v1 没有 attempt 字段；attempt 保存在本次门禁状态/日志中，变化即拒绝，绝不重标 manifest。
verify_deploy_candidate() {
  local component="$1" manifest="$2" artifact="$3"
  node --input-type=module - "$DEPLOY_BUILD_ROOT/deploy/provenance.mjs" "$manifest" "$artifact" \
    "$component" "$DEPLOY_REPOSITORY" "$DEPLOY_GIT_SHA" "$DEPLOY_GIT_TREE" "$DEPLOY_CI_RUN_ID" "$DEPLOY_CI_RUN_URL" <<'NODE'
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const [modulePath, manifestPath, artifactRoot, component, repository, sha, tree, id, url] = process.argv.slice(2);
const { verifyCandidateManifest } = await import(pathToFileURL(modulePath));
const candidate = await verifyCandidateManifest({ manifestPath, artifactRoot });
assert.equal(candidate.component, component);
assert.deepEqual(candidate.source, {repository, git_sha: sha, git_tree: tree, remote_ref: 'refs/heads/main'});
assert.deepEqual(candidate.ci, {workflow: 'CI', run_id: Number(id), run_url: url, conclusion: 'success'});
NODE
}

recheck_deploy_source() {
  local component="$1"
  [[ "${DEPLOY_GIT_SHA:-}" =~ ^[0-9a-f]{40}$ ]] || {
    deploy_source_error "source gate has not been prepared"
    return 1
  }
  [[ -n "${DEPLOY_BUILD_ROOT:-}" ]] || {
    deploy_source_error "build tree has not been prepared"
    return 1
  }
  reject_ignored_build_env "$component" "$DEPLOY_BUILD_ROOT" || return 1
  local remote_sha latest_ci
  latest_ci="$(deploy_ci_record "$DEPLOY_REPOSITORY" "$DEPLOY_GIT_SHA")" || return 1
  [[ "$latest_ci" = "${DEPLOY_CI_RECORD:-}" ]] || {
    deploy_source_error "latest CI run/attempt changed after source gate"; return 1;
  }
  remote_sha="$(deploy_remote_main_sha)" || {
    deploy_source_error "cannot re-read origin/main"
    return 1
  }
  [[ "$remote_sha" = "$DEPLOY_GIT_SHA" ]] || {
    deploy_source_error "origin/main advanced after source gate"
    return 1
  }
  printf 'deployment source recheck: %s CI %s attempt %s\n' "$DEPLOY_GIT_SHA" "$DEPLOY_CI_RUN_ID" "$DEPLOY_CI_RUN_ATTEMPT"
}
