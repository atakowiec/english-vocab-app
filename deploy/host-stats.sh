#!/bin/sh
# Writes container and disk metrics to backups/metrics/host.prom for Fluent Bit's textfile collector.
# Run every minute from cron while monitoring is on (install.sh sets that up).
#
# Why not cAdvisor: on this server (unprivileged LXC, Docker with the containerd image store) cAdvisor
# could not name the containers, and giving it containerd's socket hung the Docker daemon. Reading
# the cgroup files directly is a few small file reads a minute and needs no long-running process.
set -eu
cd "$(dirname "$0")"
mkdir -p backups/metrics
out=backups/metrics/host.prom
samples=$out.samples

cgroup_dir() {
  # cgroup v2 with the systemd driver (Mikrus), else the cgroupfs driver.
  for d in "/sys/fs/cgroup/system.slice/docker-$1.scope" "/sys/fs/cgroup/docker/$1"; do
    if [ -d "$d" ]; then echo "$d"; return 0; fi
  done
  return 0
}

# One sample per line: "<metric>{service="…"} <value>".
: >"$samples"
ids=$(timeout 20 docker ps -q --no-trunc --filter label=com.docker.compose.project=english-vocab)
if [ -n "$ids" ]; then
  # shellcheck disable=SC2086 # one argument per id
  timeout 20 docker inspect --format \
    '{{.Id}} {{index .Config.Labels "com.docker.compose.service"}} {{.State.StartedAt}}' $ids |
    while read -r id service started; do
      dir=$(cgroup_dir "$id")
      [ -n "$dir" ] || continue
      l="service=\"$service\""
      usage=$(cat "$dir/memory.current")
      inactive=$(awk '$1 == "inactive_file" { print $2 }' "$dir/memory.stat")
      echo "container_memory_usage_bytes{$l} $usage"
      echo "container_memory_working_set_bytes{$l} $((usage - ${inactive:-0}))"
      limit=$(cat "$dir/memory.max")
      if [ "$limit" != "max" ]; then echo "container_spec_memory_limit_bytes{$l} $limit"; fi
      awk -v l="$l" '$1 == "usage_usec" { printf "container_cpu_usage_seconds_total{%s} %.3f\n", l, $2 / 1e6 }' "$dir/cpu.stat"
      echo "container_start_time_seconds{$l} $(date -d "$started" +%s)"
    done >>"$samples"
fi
# The root filesystem, under node_exporter's names (the dashboards and the disk alert use them).
df -B1 --output=size,avail / | awk 'NR == 2 {
  print "node_filesystem_size_bytes{mountpoint=\"/\"} " $1
  print "node_filesystem_avail_bytes{mountpoint=\"/\"} " $2
}' >>"$samples"

# The text format wants each metric's samples together, under one HELP and TYPE.
family() { # name type help
  if grep -q "^$1{" "$samples"; then
    echo "# HELP $1 $3"
    echo "# TYPE $1 $2"
    grep "^$1{" "$samples"
  fi
  return 0
}
{
  family container_memory_working_set_bytes gauge "Memory in use by the container, without reclaimable page cache."
  family container_memory_usage_bytes gauge "Memory charged to the container, page cache included."
  family container_spec_memory_limit_bytes gauge "The container's memory limit (absent when unlimited)."
  family container_cpu_usage_seconds_total counter "CPU time used by the container."
  family container_start_time_seconds gauge "When the container last started."
  family node_filesystem_size_bytes gauge "Filesystem size in bytes."
  family node_filesystem_avail_bytes gauge "Filesystem space available to non-root users in bytes."
} >"$out.tmp"
mv "$out.tmp" "$out"
rm -f "$samples"
