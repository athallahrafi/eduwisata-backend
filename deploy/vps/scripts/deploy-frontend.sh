#!/usr/bin/env bash
set -euo pipefail

# Build frontend di mesin lokal/CI lalu kirim static bundle ke VPS (menghindari Vite build di VPS 2 GB RAM).
# Penggunaan:
#   VPS_HOST=eduwisata@<IP_VPS> VITE_API_BASE_URL=https://api.eduwisatabelikayu.id/api/v1 bash deploy/vps/scripts/deploy-frontend.sh

VPS_HOST="${VPS_HOST:-}"
VITE_API_BASE_URL="${VITE_API_BASE_URL:-}"

if [[ -z "$VPS_HOST" || -z "$VITE_API_BASE_URL" ]]; then
  echo "VPS_HOST dan VITE_API_BASE_URL wajib diisi." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -n "${WORKSPACE_ROOT:-}" ]]; then
  REPO_ROOT="$WORKSPACE_ROOT"
elif [[ -d "$SCRIPT_DIR/../../../eduwisata-page" ]]; then
  REPO_ROOT="$(cd "$SCRIPT_DIR/../../.." && pwd)"
elif [[ -d "$SCRIPT_DIR/../../../../eduwisata-page" ]]; then
  REPO_ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
else
  echo "Tidak dapat menemukan folder eduwisata-page/eduwisata-dashboard. Set WORKSPACE_ROOT secara eksplisit." >&2
  exit 1
fi

echo "==> Build eduwisata-page (dist/)..."
(
  cd "$REPO_ROOT/eduwisata-page"
  VITE_API_BASE_URL="$VITE_API_BASE_URL" npm run build
)

echo "==> Build eduwisata-dashboard (build/)..."
(
  cd "$REPO_ROOT/eduwisata-dashboard"
  VITE_API_BASE_URL="$VITE_API_BASE_URL" npm run build
)

echo "==> Rsync static bundles ke $VPS_HOST..."
rsync -az --delete "$REPO_ROOT/eduwisata-page/dist/" "$VPS_HOST:/var/www/eduwisata/page/dist/"
rsync -az --delete "$REPO_ROOT/eduwisata-dashboard/build/" "$VPS_HOST:/var/www/eduwisata/dashboard/build/"

echo "==> Selesai deploy frontend ke $VPS_HOST."
