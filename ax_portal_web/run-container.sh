#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required to run the containers." >&2
  exit 1
fi

if [[ ! -f .env ]]; then
  echo "Missing .env. Copy .env.example to .env and run ./scripts/db-setup.sh first." >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running or the current user cannot access it." >&2
  exit 1
fi

docker compose up --build -d "$@"
docker compose ps

echo
echo "Web portal:       http://localhost:45100"
echo "Portal API:       http://localhost:45101/api"
echo "Planning Agent:   http://localhost:45110"
echo "Design Agent:     http://localhost:45111"
echo "Simulation Agent: http://localhost:45112"
echo "Implementation:   http://localhost:45113"
echo "Validation Agent: http://localhost:45114"
