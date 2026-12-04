#!/usr/bin/env bash
# macOS: APIM 호스트 설정 상태를 출력한다. sudo 는 필요 없다.
set -uo pipefail

HOST_NAME="apim-rndinsgt.azure-api.net"
IP="10.182.251.218"
HOSTS_FILE="/etc/hosts"
repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

resolve_host() {
  dscacheutil -q host -a name "$1" 2>/dev/null | awk '/^ip_address:/ { print $2; exit }'
}

echo "=== APIM Host Status (macOS) ==="
echo "Hostname : $HOST_NAME"
echo

echo "[/etc/hosts entries]"
ENTRIES="$(awk -v h="$HOST_NAME" '
  /^[[:space:]]*#/ { next }
  { for (i = 2; i <= NF; i++) if ($i == h) { print NR": "$0; next } }
' "$HOSTS_FILE")"
echo "${ENTRIES:-(no entry)}"
echo

echo "[Current resolution]"
RESOLVED="$(resolve_host "$HOST_NAME")"
if [[ -n "$RESOLVED" ]]; then
  echo "$HOST_NAME -> $RESOLVED"
else
  echo "Not currently resolved."
fi
echo

echo "[Expected]"
echo "$HOST_NAME -> $IP"
if [[ "$RESOLVED" == "$IP" ]]; then
  echo "[SUCCESS] resolution matches $IP"
else
  echo "[WARN] resolution does not match $IP. Run: ./scripts/apim-host-setup.sh"
fi
echo

echo "[Configured OpenAI endpoint]"
ENDPOINT="$(grep -E '^AZURE_OPENAI_ENDPOINT=' "$repo_root/.env" 2>/dev/null | tail -n 1 | cut -d= -f2- || true)"
echo "${ENDPOINT:-https://apim-rndinsgt.azure-api.net/dea-ai (default in code)}"
