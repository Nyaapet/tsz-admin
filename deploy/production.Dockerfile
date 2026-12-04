FROM nginxinc/nginx-unprivileged:1.27-alpine@sha256:28d91bdce70ad09025ea901458fdd149259d8e05982ade79d4ef2c0d9470eb48
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY artifact/ /srv/tsz-admin/
EXPOSE 3001
