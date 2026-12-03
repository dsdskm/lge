#!/usr/bin/env bash
# macOS: apim-rndinsgt.azure-api.net 을 사내 내부 IP 로 고정한다.
# 기존 항목은 제거하고 /etc/hosts 백업을 남긴다. 쓰기 작업에만 sudo 를 사용한다.
set -euo pipefail

HOST_NAME="apim-rndinsgt.azure-api.net"
IP="10.182.251.218"
HOSTS_FILE="/etc/hosts"

resolve_host() {
  dscacheutil -q host -a name "$1" 2>/dev/null | awk '/^ip_address:/ { print $2; exit }'
}

# 동일 호스트명 항목(주석 제외)을 뺀 /etc/hosts 내용을 출력한다.
hosts_without_entry() {
  awk -v h="$HOST_NAME" '
    /^[[:space:]]*#/ { print; next }
    {
      for (i = 2; i <= NF; i++) if ($i == h) next
      print
    }
  ' "$HOSTS_FILE"
}

echo "=== APIM Host Setup (macOS) ==="
echo "Hostname : $HOST_NAME"
echo "IP       : $IP"
echo

CURRENT="$(resolve_host "$HOST_NAME")"
if [[ "$CURRENT" == "$IP" ]]; then
  echo "[OK] Already configured."
  echo "$HOST_NAME -> $IP"
  exit 0
fi

echo "[INFO] Current resolution: ${CURRENT:-Not currently resolved.}"
echo

BACKUP="/etc/hosts.backup.$(date +%Y%m%d_%H%M%S)"
TMP_FILE="$(mktemp "${TMPDIR:-/tmp}/hosts.XXXXXX")"
trap 'rm -f "$TMP_FILE"' EXIT

hosts_without_entry > "$TMP_FILE"
echo "$IP $HOST_NAME" >> "$TMP_FILE"

echo "[INFO] Backup: $BACKUP"
sudo cp "$HOSTS_FILE" "$BACKUP"
sudo cp "$TMP_FILE" "$HOSTS_FILE"
echo "[OK] Host entry written."

# macOS DNS 캐시를 비워야 바로 반영된다.
sudo dscacheutil -flushcache
sudo killall -HUP mDNSResponder 2>/dev/null || true

RESULT="$(resolve_host "$HOST_NAME")"
if [[ "$RESULT" == "$IP" ]]; then
  echo "[SUCCESS] $HOST_NAME -> $RESULT"
else
  echo "[ERROR] Host resolution is not $IP (got: ${RESULT:-none})" >&2
  exit 1
fi
