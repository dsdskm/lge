#!/usr/bin/env bash
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$repo_root"

./scripts/kill-port.sh
./scripts/apim-host-setup.sh
./scripts/db-setup.sh

exec pnpm dev
