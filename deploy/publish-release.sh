#!/usr/bin/env bash
# 在服务器执行完整发布事务。上传目录在锁外准备；在线状态只在同一 flock 内更改。
set -euo pipefail
stage="$1"
component="$2"
[[ "$component" = admin || "$component" = web ]]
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
mkdir -p /opt/tsz-deploy-manifests
# 上次发布若被 SIGKILL/断电打断，保留现场，禁止下一次发布掩盖它。
[[ ! -e /opt/tsz-frontend-transaction ]] || { echo '存在未完成发布，请先按事务记录恢复' >&2; exit 1; }
deploy_phase verify-candidate
"$node_bin" releases.mjs bootstrap /opt/tsz-releases/admin /opt/tsz-admin/dist admin
"$node_bin" releases.mjs bootstrap /opt/tsz-releases/web /opt/tsz-web web
"$node_bin" provenance.mjs verify-candidate --manifest candidate.json --artifact-root artifact
package_id="$("$node_bin" -e 'console.log(JSON.parse(require("fs").readFileSync("artifact/version.json")).release_id)')"
[[ "$package_id" =~ ^[a-zA-Z0-9-]+$ ]]
if [[ "$component" = web ]]; then
  # 页面可启动不代表 Sharp 可用；Next 缩图失败会静默回传原图。
  (
    cd artifact/apps/web
    "$node_bin" <<'NODE'
const assert = require('node:assert/strict');
const sharp = require('next/dist/server/image-optimizer/transform').getSharp();
sharp({ create: { width: 2, height: 2, channels: 3, background: '#ff0000' } })
  .resize(1, 1)
  .webp()
  .toBuffer({ resolveWithObject: true })
  .then(({ info }) => {
    assert.equal(info.width, 1);
    assert.equal(info.height, 1);
    assert.equal(info.format, 'webp');
    console.log('standalone image resize: 2x2 -> 1x1 WebP');
  })
  .catch((error) => { console.error(error); process.exitCode = 1; });
NODE
  )
fi
mkdir -p "$root/releases" backup
[[ ! -e "$release" ]]
old="$(readlink "$root/current")"
deploy_phase verify-current
if [[ -f "$manifest" ]]; then
  "$node_bin" provenance.mjs verify --manifest "$manifest" --artifact-root "$old"
fi
deploy_phase backup
cp -a /etc/nginx/conf.d/tsz.conf backup/tsz.conf
cp -a /etc/nginx/conf.d/tsz-test-domains.conf backup/tsz-test-domains.conf
# 现有裸 IP 的禅道入口也转发 web；只迁移其前端上游，保留禅道配置。
if [[ -f /etc/nginx/conf.d/zentao-ip.conf ]]; then
  cp -a /etc/nginx/conf.d/zentao-ip.conf backup/zentao-ip.conf
fi
[[ ! -f "$manifest" ]] || cp -a "$manifest" backup/manifest.json
had_upstream=false
if [[ -e /etc/nginx/tsz-web-upstream.inc ]]; then
  cp -a /etc/nginx/tsz-web-upstream.inc backup/upstream
  had_upstream=true
fi
had_api_upstream=false
[[ ! -e /etc/nginx/tsz-api-upstream.inc ]] || had_api_upstream=true
[[ ! -f "$root/previous" ]] || cp "$root/previous" backup/previous
[[ ! -f /opt/tsz-releases/web/port ]] || cp /opt/tsz-releases/web/port backup/port
old_port="$(cat /opt/tsz-releases/web/port 2>/dev/null || echo 3000)"
new_port=3100
[[ "$old_port" != 3100 ]] || new_port=3101
started=false
accepted=false
rollback() {
  local code=$?
  trap - EXIT INT TERM
  if [[ "$accepted" = true ]]; then deploy_metrics_finish "$code"; exit "$code"; fi
  deploy_phase rollback failure
  local failed=0
  "$node_bin" releases.mjs point "$root" "$old" || failed=1
  cp -a backup/tsz.conf /etc/nginx/conf.d/tsz.conf || failed=1
  cp -a backup/tsz-test-domains.conf /etc/nginx/conf.d/tsz-test-domains.conf || failed=1
  if [[ -f backup/zentao-ip.conf ]]; then cp -a backup/zentao-ip.conf /etc/nginx/conf.d/zentao-ip.conf || failed=1; fi
  if [[ "$had_upstream" = true ]]; then cp -a backup/upstream /etc/nginx/tsz-web-upstream.inc || failed=1
  else rm -f /etc/nginx/tsz-web-upstream.inc || failed=1; fi
  if [[ "$had_api_upstream" = false ]]; then
    rm -f /etc/nginx/tsz-api-upstream.inc || failed=1
  fi
  if [[ -f backup/manifest.json ]]; then cp -a backup/manifest.json "$manifest" || failed=1
  else rm -f "$manifest" || failed=1; fi
  if [[ -f backup/previous ]]; then cp backup/previous "$root/previous" || failed=1
  else rm -f "$root/previous" || failed=1; fi
  if [[ -f backup/port ]]; then cp backup/port /opt/tsz-releases/web/port || failed=1
  else rm -f /opt/tsz-releases/web/port || failed=1; fi
  nginx -t && systemctl reload nginx || failed=1
  if [[ "$started" = true ]]; then systemctl disable --now "tsz-web@$new_port.service" || failed=1; fi
  if [[ "$failed" = 0 ]]; then rm -f /opt/tsz-frontend-transaction
  else echo "回滚失败，保留事务及备份：$stage" >&2; fi
  if [[ "$failed" = 0 ]]; then deploy_phase_end success
  else deploy_phase_end failure; fi
  deploy_metrics_finish 1
  exit 1
}
printf '%s\n%s\n%s\n' "$stage" "$component" "$old" > /opt/tsz-frontend-transaction
trap rollback EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
deploy_phase prepare-release
# 按退役时间保留，而不是构建文件的 mtime。
"$node_bin" releases.mjs archive "$root" "$old" "$component" "$(basename "$old")"
"$node_bin" releases.mjs archive "$root" artifact "$component" "$id"
mv artifact "$release"
if [[ "$component" = web ]]; then
  deploy_phase start-candidate
  mkdir -p "$root/slots"
  cp systemd/tsz-web@.service /etc/systemd/system/tsz-web@.service
  systemctl daemon-reload
  # 上次发布排空中断可能留下仍 active 的备用实例；enable --now 不会重启它。
  # 先停备用端口，再换链接，确保启动的是本次已校验的 release。
  systemctl stop "tsz-web@$new_port.service"
  ln -sfn "$release" "$root/slots/$new_port"
  started=true
  systemctl enable --now "tsz-web@$new_port.service"
  ready=false
  for attempt in {1..15}; do
    if curl --noproxy '*' -fsS -m 2 "http://127.0.0.1:$new_port/" -o /dev/null; then ready=true; break; fi
    sleep 1
  done
  [[ "$ready" = true ]]
fi
deploy_phase switch-traffic
# 初次迁移时保留旧 web 上游，admin 部署不改变 web 运行版本。
if [[ "$component" = web ]]; then target_port="$new_port"; else target_port="$old_port"; fi
printf 'proxy_pass http://127.0.0.1:%s;\n' "$target_port" > /etc/nginx/tsz-web-upstream.inc.partial
mv /etc/nginx/tsz-web-upstream.inc.partial /etc/nginx/tsz-web-upstream.inc
if [[ -f backup/zentao-ip.conf ]]; then
  sed 's@proxy_pass http://127.0.0.1:3000;@include /etc/nginx/tsz-web-upstream.inc;@g' backup/zentao-ip.conf > /etc/nginx/conf.d/zentao-ip.conf.partial
  mv /etc/nginx/conf.d/zentao-ip.conf.partial /etc/nginx/conf.d/zentao-ip.conf
fi
"$node_bin" releases.mjs point "$root" "$release"
nginx_stage="$(mktemp -d /etc/nginx/.tsz-deploy-nginx.XXXXXX)"
cp nginx/tshb-test.conf "$nginx_stage/tsz.conf"
cp nginx/tshb-test-domains.conf "$nginx_stage/tsz-test-domains.conf"
bash install-nginx-local.sh "$nginx_stage" /etc/nginx/conf.d tsz.conf tsz-test-domains.conf
if [[ "$component" = admin ]]; then host=admin-test.tianshengzhi.com; api_path=admin/profile
else host=test.tianshengzhi.com; api_path=auth/me; fi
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
# 新回环已监听时，旧 worker 的 HTTPS 路由可能仍短暂可用。一起重试到实际槽位生效。
ready=false
for attempt in {1..10}; do
  if curl --noproxy '*' -fsS -m 3 --resolve "$host:443:127.0.0.1" "https://$host/version.json" > served-version.json &&
    "$node_bin" --input-type=module -e 'import fs from "node:fs"; if (JSON.parse(fs.readFileSync("served-version.json")).release_id !== process.argv[1]) process.exit(1)' "$package_id" &&
    probe_slot http://127.0.0.1:18382/api/v1/auth/me 401 X-TSZ-API-Slot "$api_slot" &&
    probe_slot "https://$host/api/v1/$api_path" 401 X-TSZ-API-Slot "$api_slot" --resolve "$host:443:127.0.0.1" &&
    { [[ "$component" = admin ]] ||
      probe_slot "https://$host/" 200 X-TSZ-Web-Slot "$target_port" --resolve "$host:443:127.0.0.1"; }; then
    ready=true
    break
  fi
  sleep 1
done
[[ "$ready" = true ]]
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
if [[ "$component" = web ]]; then printf '%s\n' "$new_port" > "$root/port"; fi
mkdir -p /opt/tsz-deploy-tools
cp provenance.mjs /opt/tsz-deploy-tools/frontend-provenance.mjs.partial
mv /opt/tsz-deploy-tools/frontend-provenance.mjs.partial /opt/tsz-deploy-tools/frontend-provenance.mjs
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
if [[ "$component" = web ]]; then
  deploy_phase old-instance-drain
  # 给旧 nginx worker 的在途请求留出排空时间。
  sleep 30
  if [[ "$old_port" = 3000 ]]; then systemctl disable --now tsz-web.service
  else systemctl disable --now "tsz-web@$old_port.service"; fi
fi
echo "发布完成：$component $id"
