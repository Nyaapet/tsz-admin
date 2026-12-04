#!/usr/bin/env bash
# A manual entrypoint owns its socket. CI supplies one shared socket for the
# contract checks and both components, and closes it in its always-run cleanup.
deploy_transport_init() {
  DEPLOY_SSH_OWNED=false
  if [[ -z "${DEPLOY_SSH_CONTROL_PATH:-}" ]]; then
    DEPLOY_SSH_CONTROL_PATH="$1/ssh-control"
    DEPLOY_SSH_OWNED=true
  fi
  [[ "$DEPLOY_SSH_CONTROL_PATH" = /* && "$DEPLOY_SSH_CONTROL_PATH" != *$'\n'* ]] || {
    echo 'invalid deployment SSH control path' >&2
    return 1
  }
  DEPLOY_SSH_OPTIONS=(
    -o BatchMode=yes -o ConnectTimeout=10 -o StrictHostKeyChecking=yes
    -o ControlMaster=auto -o ControlPersist=60 -S "$DEPLOY_SSH_CONTROL_PATH"
  )
  # rsync tokenizes -e itself; shell-style backslash escaping (printf %q) does
  # not preserve spaces. Its quoted arguments escape a quote by doubling it.
  local option
  DEPLOY_RSYNC_RSH=ssh
  for option in "${DEPLOY_SSH_OPTIONS[@]}"; do
    option="${option//\'/\'\'}"
    DEPLOY_RSYNC_RSH="$DEPLOY_RSYNC_RSH '$option'"
  done
}

deploy_ssh() {
  command ssh "${DEPLOY_SSH_OPTIONS[@]}" "$@"
}

# Read-only deployment probes reserve EX_TEMPFAIL (75) for lock contention.
deploy_wait_for_unlock() {
  local deadline="$1" phase="$2" status remaining delay
  shift 2
  while true; do
    if "$@"; then return 0; else status=$?; fi
    [[ "$status" = 75 ]] || return "$status"
    remaining=$((deadline - SECONDS))
    if ((remaining > 0)); then
      delay=$((remaining < 5 ? remaining : 5))
      printf '[deploy-lock] %s busy; waiting %ss (%ss remaining)\n' "$phase" "$delay" "$remaining" >&2
      sleep "$delay" || return
      ((SECONDS < deadline)) && continue
    fi
    printf '[deploy-lock] %s timed out waiting for deployment locks\n' "$phase" >&2
    return 75
  done
}

deploy_transport_cleanup() {
  [[ "${DEPLOY_SSH_OWNED:-false}" = true ]] || return 0
  # -O exit only addresses an existing master; it never starts a remote command.
  deploy_ssh -O exit tshb-test >/dev/null 2>&1 || true
}
