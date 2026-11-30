#!/usr/bin/env bash
set -euo pipefail

if ! command -v lsof >/dev/null 2>&1; then
  echo "lsof is required to find processes listening on a port." >&2
  exit 1
fi

if [[ "$#" -eq 0 ]]; then
  if ! command -v node >/dev/null 2>&1; then
    echo "Node.js is required to read project port settings." >&2
    exit 1
  fi

  repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
  node_args=()
  if [[ -f "$repo_root/.env" ]]; then
    node_args+=("--env-file=$repo_root/.env")
  fi
  configured_ports="$(node ${node_args[@]+"${node_args[@]}"} -e '
    const defaults = [
      ["API_PORT", "4310"],
      ["PLANNING_AGENT_PORT", "4324"],
      ["DESIGN_AGENT_PORT", "4321"],
      ["SIMULATION_AGENT_PORT", "4323"],
      ["IMPLEMENTATION_AGENT_PORT", "4325"],
      ["VALIDATION_AGENT_PORT", "4322"],
      ["POSTGRES_PORT", "5432"],
    ];
    const ports = defaults.map(([key, fallback]) => {
      const value = process.env[key] || fallback;
      if (!/^[0-9]+$/.test(value) || Number(value) < 1 || Number(value) > 65535) {
        console.error(`Invalid ${key}: ${value}`);
        process.exit(1);
      }
      return value;
    });
    console.log(["3000", ...ports].join(" "));
  ')"
  read -r -a ports <<< "$configured_ports"
else
  ports=("$@")
fi

normalized_ports=()
for port in "${ports[@]}"; do
  if [[ ! "$port" =~ ^[0-9]+$ ]]; then
    echo "Invalid port: $port" >&2
    exit 1
  fi
  while [[ "$port" == 0* && ${#port} -gt 1 ]]; do
    port="${port#0}"
  done

  current_pid_tree=" "
  current_pid="$$"
  while [[ -n "$current_pid" && "$current_pid" != "1" ]]; do
    current_pid_tree+="${current_pid} "
    current_pid="$(ps -o ppid= -p "$current_pid" 2>/dev/null | tr -d ' ' || true)"
  done

  pid_is_current_tree() {
    [[ "$current_pid_tree" == *" $1 "* ]]
  }

  collect_ancestors() {
    local pid="$1"
    while [[ -n "$pid" && "$pid" != "1" ]]; do
      if pid_is_current_tree "$pid"; then
        break
      fi
      if [[ "$process_tree" != *" $pid "* ]]; then
        process_tree+="${pid} "
      fi
      pid="$(ps -o ppid= -p "$pid" 2>/dev/null | tr -d ' ' || true)"
    done
  }

  collect_descendants() {
    local start_pid="$1"
    local changed
    for _ in {1..20}; do
      changed=false
      while read -r pid ppid; do
        pid="${pid// /}"
        ppid="${ppid// /}"
        if pid_is_current_tree "$pid"; then
          continue
        fi
        if [[ "$process_tree" == *" $ppid "* ]] &&
          [[ "$process_tree" != *" $pid "* ]]; then
          process_tree+="${pid} "
          changed=true
        fi
      done < <(ps -eo pid=,ppid=)
      [[ "$changed" == true ]] || break
    done
  }
  if (( ${#port} > 5 || port < 1 || port > 65535 )); then
    echo "Invalid port: $port" >&2
    exit 1
  fi
  normalized_ports+=("$port")
done

for port in "${normalized_ports[@]}"; do
  pids="$(lsof -tiTCP:"$port" -sTCP:LISTEN || true)"
  if [[ -z "$pids" ]]; then
    echo "No process is listening on port $port."
    continue
  fi

  while IFS= read -r pid; do
    [[ -z "$pid" ]] && continue
    process_tree=" "
    collect_ancestors "$pid"
    collect_descendants "$pid"
    for tree_pid in $process_tree; do
      if pid_is_current_tree "$tree_pid"; then
        continue
      fi
      kill "$tree_pid" 2>/dev/null || true
    done
    echo "Stopped process tree for port $port."
  done <<< "$pids"

  for _ in {1..50}; do
    if [[ -z "$(lsof -tiTCP:"$port" -sTCP:LISTEN || true)" ]]; then
      break
    fi
    sleep 0.1
  done
  remaining_pids="$(lsof -tiTCP:"$port" -sTCP:LISTEN || true)"
  if [[ -n "$remaining_pids" ]]; then
    echo "Port $port is still occupied by PID(s): $remaining_pids" >&2
    exit 1
  fi
done
