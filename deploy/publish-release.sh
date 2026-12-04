#!/usr/bin/env bash
# 在服务器执行完整发布事务。上传目录在锁外准备；在线状态只在同一 flock 内更改。
set -euo pipefail
stage="$1"
component="$2"
[[ "$component" = admin ]]
node_bin=/usr/bin/node
source "$stage/deploy-metrics.sh"
deploy_metrics_init "$component" remote
trap 'deploy_metrics_finish "$?"' EXIT
deploy_phase lock-check
exec 9>/opt/tsz-frontend-deploy.lock
flock -n 9 || { echo '已有前端发布正在运行，请稍后重试' >&2; exit 1; }
cd "$stage"
root="/opt/tsz-releases/$component"
id="$(cat release-id)"
[[ "$id" =~ ^[a-zA-Z0-9-]+$ ]]
release="$root/releases/$id"
manifest="/opt/tsz-deploy-manifests/$component.json"
[[ ! -e /opt/tsz-frontend-transaction ]] || { echo '存在未完成发布，请先按事务记录恢复' >&2; exit 1; }
deploy_phase verify-candidate
"$node_bin" provenance.mjs verify-candidate --manifest candidate.json --artifact-root artifact
"$node_bin" -e '
  const assert = require("node:assert/strict");
  const candidate = require("./candidate.json");
  assert.equal(candidate.component, "admin");
  assert.equal(candidate.source.repository, "Nyaapet/tsz-admin");
'
package_id="$("$node_bin" -e 'console.log(require("./artifact/version.json").release_id)')"
[[ "$package_id" =~ ^[a-zA-Z0-9-]+$ ]]
[[ ! -e "$release" && -L "$root/current" && -f "$manifest" ]]
old="$(readlink "$root/current")"
deploy_phase verify-current
"$node_bin" provenance.mjs verify --manifest "$manifest" --artifact-root "$old"

deploy_phase backup
mkdir backup
cp -a "$manifest" backup/manifest.json
tool=/opt/tsz-deploy-tools/frontend-provenance.mjs
[[ ! -f "$tool" ]] || cp -a "$tool" backup/provenance.mjs
[[ ! -f "$root/previous" ]] || cp -a "$root/previous" backup/previous
accepted=false
rollback() {
  local code=$? failed=0
  trap - EXIT INT TERM
  if [[ "$accepted" = true ]]; then deploy_metrics_finish "$code"; exit "$code"; fi
  deploy_phase rollback failure
  "$node_bin" releases.mjs point "$root" "$old" || failed=1
  cp -a backup/manifest.json "$manifest" || failed=1
  if [[ -f backup/previous ]]; then cp -a backup/previous "$root/previous" || failed=1
  else rm -f "$root/previous" || failed=1; fi
  if [[ -f backup/provenance.mjs ]]; then cp -a backup/provenance.mjs "$tool" || failed=1
  else rm -f "$tool" || failed=1; fi
  rm -f "$tool.partial" "$root/manifests/$id.json" "$root/manifests/$id.ci.json" || failed=1
  if [[ "$failed" = 0 ]]; then
    rm -f /opt/tsz-frontend-transaction
    deploy_phase_end success
  else
    echo "回滚失败，保留事务及备份：$stage" >&2
    deploy_phase_end failure
  fi
  deploy_metrics_finish 1
  exit 1
}
printf '%s\n%s\n%s\n' "$stage" "$component" "$old" > /opt/tsz-frontend-transaction
trap rollback EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

deploy_phase prepare-release
"$node_bin" releases.mjs archive "$root" "$old" "$component" "$(basename "$old")"
"$node_bin" releases.mjs archive "$root" artifact "$component" "$id"
mv artifact "$release"
deploy_phase switch-traffic
"$node_bin" releases.mjs point "$root" "$release"

host=admin-test.tianshengzhi.com
api_path=admin/profile
deploy_phase smoke
case "$(cat /etc/nginx/tsz-api-upstream.inc)" in
  'proxy_pass http://127.0.0.1:8383;') api_slot=8383 ;;
  'proxy_pass http://127.0.0.1:18384;') api_slot=18384 ;;
  *) echo 'API 上游配置无效' >&2; exit 1 ;;
esac
probe_slot() {
  local url="$1" expected_status="$2" header="$3" slot="$4" code
  shift 4
  code="$(curl --noproxy '*' -sS -m 3 -D smoke-slot.headers -o /dev/null -w '%{http_code}' "$@" "$url")" &&
    [[ "$code" = "$expected_status" ]] &&
    tr -d '\r' < smoke-slot.headers | grep -Fxi "$header: $slot" >/dev/null
}
# 等待 HTTPS 入口读取到新版本，并核对实际 API 槽位。
ready=false
for attempt in {1..10}; do
  if curl --noproxy '*' -fsS -m 3 --resolve "$host:443:127.0.0.1" "https://$host/version.json" > served-version.json &&
    "$node_bin" --input-type=module -e 'import fs from "node:fs"; if (JSON.parse(fs.readFileSync("served-version.json")).release_id !== process.argv[1]) process.exit(1)' "$package_id" &&
    probe_slot http://127.0.0.1:18382/api/v1/auth/me 401 X-TSZ-API-Slot "$api_slot" &&
    probe_slot "https://$host/api/v1/$api_path" 401 X-TSZ-API-Slot "$api_slot" --resolve "$host:443:127.0.0.1"; then
    ready=true
    break
  fi
  sleep 1
done
if [[ "$ready" != true ]]; then
  echo 'Admin 版本或 API 槽位未通过冒烟检查' >&2
  exit 1
fi
curl --noproxy '*' -fsS -m 8 --retry 3 --retry-all-errors --retry-delay 1 --retry-max-time 30 --resolve "$host:443:127.0.0.1" "https://$host/" -o smoke-page.body
code="$(curl --noproxy '*' -sS -m 8 --retry 3 --retry-all-errors --retry-delay 1 --retry-max-time 30 -o smoke-api.body -w '%{http_code}' --resolve "$host:443:127.0.0.1" "https://$host/api/v1/$api_path")"
[[ "$code" = 401 ]]
for port in 80 8081; do
  for http_host in unknown.invalid 47.121.142.19; do
    for path in / /login /api/v1/auth/me /api/v1/admin/profile; do
      code="$(curl --noproxy '*' -sS -m 8 -o /dev/null -w '%{http_code}' -H "Host: $http_host" "http://127.0.0.1:$port$path")"
      [[ "$code" = 404 ]] || { echo "明文入口未关闭：$http_host:$port$path ($code)，请核对独立 IP 配置" >&2; exit 1; }
    done
  done
done
for http_host in test.tianshengzhi.com admin-test.tianshengzhi.com; do
  result="$(curl --noproxy '*' -sS -m 8 -o /dev/null -w '%{http_code} %{redirect_url}' --resolve "$http_host:80:127.0.0.1" "http://$http_host/login")"
  [[ "$result" = "301 https://$http_host/login" ]]
done
deploy_phase accept
"$node_bin" provenance.mjs accept --manifest candidate.json --artifact-root "$release" --output "$manifest"
"$node_bin" provenance.mjs verify --manifest "$manifest" --artifact-root "$release"
printf '%s\n' "$(basename "$old")" > "$root/previous"
mkdir -p /opt/tsz-deploy-tools
cp provenance.mjs "$tool.partial"
mv "$tool.partial" "$tool"
mkdir -p "$root/manifests"
cp "$manifest" "$root/manifests/$id.json"
if [[ -f ci-release.json ]]; then
  cp ci-release.json "$root/manifests/$id.ci.json"
fi
accepted=true
rm /opt/tsz-frontend-transaction
trap 'deploy_metrics_finish "$?"' EXIT
trap - INT TERM
deploy_metrics_mark verified-available
deploy_phase prune
# 清理不影响已成功接受的发布；失败返回明确维护告警。
"$node_bin" releases.mjs prune "$root" || {
  deploy_phase_end failure
  echo '历史资源清理失败，当前版本已发布' >&2
}
echo "发布完成：$component $id"
