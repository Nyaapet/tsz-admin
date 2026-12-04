#!/usr/bin/env bash
set -euo pipefail
{
  stage="$1"
  conf_dir="$2"
  shift 2
  names=("$@")
  existed=" "
  api_upstream="$(dirname "$conf_dir")/tsz-api-upstream.inc"
  seeded_api_upstream=false
  trap 'rm -rf -- "$stage"' EXIT

  # 原来有没有这份配置按备份时的记录判断，不按备份文件还在不在推断：
  # 原来有而备份不见了只能算恢复失败，绝不能把线上文件删掉。
  rollback() {
    local name failed=0
    for name in "${names[@]}"; do
      if [[ "$existed" = *" $name "* ]]; then
        mv -f -- "$stage/backup/$name" "$conf_dir/$name" || failed=1
      else
        rm -f -- "$conf_dir/$name" || failed=1
      fi
    done
    if [[ "$seeded_api_upstream" = true ]]; then
      rm -f -- "$api_upstream" || failed=1
    fi
    if ((failed)); then
      trap - EXIT
      printf '!! %s，且恢复原配置失败；未 reload，配置状态未知，剩余备份（若有）在 %s/backup\n' "$1" "$stage" >&2
    else
      printf '!! %s：已恢复原配置，未 reload\n' "$1" >&2
    fi
    exit 1
  }

  mkdir -- "$stage/backup" || exit 1
  for name in "${names[@]}"; do
    if [[ -e "$conf_dir/$name" ]]; then
      cp -p -- "$conf_dir/$name" "$stage/backup/$name" || exit 1
      existed+="$name "
    fi
  done
  if [[ -f "$stage/tsz-test-domains.conf" ]] &&
      grep -qF 'include /etc/nginx/tsz-api-upstream.inc;' "$stage/tsz-test-domains.conf"; then
    if [[ ! -e "$api_upstream" ]]; then
      printf 'proxy_pass http://127.0.0.1:8383;\n' > "$stage/api-upstream"
      mv -- "$stage/api-upstream" "$api_upstream"
      seeded_api_upstream=true
    fi
  elif [[ -e "$api_upstream" ]]; then
    printf '!! 新配置缺少已启用的 API 上游 include\n' >&2
    exit 1
  fi
  for name in "${names[@]}"; do
    mv -f -- "$stage/$name" "$conf_dir/$name" || rollback "替换 $name 失败"
  done
  nginx -t || rollback "nginx -t 未通过"
  systemctl reload nginx
}
