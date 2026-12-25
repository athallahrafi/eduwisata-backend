#!/usr/bin/env bash
set -euo pipefail

# Switch cepat profil produksi Eduwisata Backend antara Opsi A1 (memory) dan Opsi A2 (redis).
# Penggunaan:
#   sudo bash deploy/vps/scripts/switch-cache-mode.sh a1
#   sudo bash deploy/vps/scripts/switch-cache-mode.sh a2

TARGET_MODE="${1:-}"
BACKEND_ENV_FILE="${BACKEND_ENV_FILE:-/var/www/eduwisata/backend/.env}"
REDIS_URL_DEFAULT="${REDIS_URL_DEFAULT:-redis://127.0.0.1:6379/0}"
PM2_APP_NAME="${PM2_APP_NAME:-eduwisata-api}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:5000/api/v1/health}"

if [[ "$TARGET_MODE" != "a1" && "$TARGET_MODE" != "a2" ]]; then
  echo "Penggunaan: $0 <a1|a2>" >&2
  exit 1
fi

if [[ ! -f "$BACKEND_ENV_FILE" ]]; then
  echo "File .env tidak ditemukan di: $BACKEND_ENV_FILE" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
BACKUP_FILE="${BACKEND_ENV_FILE}.bak.$(date +%Y%m%d-%H%M%S)"
cp "$BACKEND_ENV_FILE" "$BACKUP_FILE"
echo "==> Backup .env disimpan ke $BACKUP_FILE"

set_env_var() {
  local key="$1"
  local value="$2"
  local file="$3"
  if grep -q "^${key}=" "$file"; then
    sed -i "s|^${key}=.*|${key}=\"${value}\"|" "$file"
  else
    echo "${key}=\"${value}\"" >> "$file"
  fi
}

if [[ "$TARGET_MODE" == "a2" ]]; then
  echo "==> Menyiapkan Redis 7 untuk Opsi A2 (maxmemory 64mb)..."
  if ! command -v redis-server >/dev/null 2>&1; then
    apt-get update && apt-get install -y --no-install-recommends redis-server
  fi
  if [[ -f "$DEPLOY_ROOT/configs/redis-a2-64mb.conf" ]]; then
    cp "$DEPLOY_ROOT/configs/redis-a2-64mb.conf" /etc/redis/redis-eduwisata.conf
    if ! grep -q 'include /etc/redis/redis-eduwisata.conf' /etc/redis/redis.conf; then
      echo 'include /etc/redis/redis-eduwisata.conf' >> /etc/redis/redis.conf
    fi
  fi
  systemctl enable --now redis-server
  systemctl restart redis-server
  redis-cli PING

  set_env_var "CACHE_DRIVER" "redis" "$BACKEND_ENV_FILE"
  set_env_var "REDIS_URL" "$REDIS_URL_DEFAULT" "$BACKEND_ENV_FILE"
else
  echo "==> Beralih ke Opsi A1 (memory, tanpa Redis)..."
  set_env_var "CACHE_DRIVER" "memory" "$BACKEND_ENV_FILE"
  set_env_var "REDIS_URL" "" "$BACKEND_ENV_FILE"
fi

echo "==> Reload PM2 app: $PM2_APP_NAME"
pm2 reload "$PM2_APP_NAME" --update-env
sleep 2

echo "==> Verifikasi endpoint kesehatan: $HEALTH_URL"
curl -fsS "$HEALTH_URL"
echo ""

if [[ "$TARGET_MODE" == "a1" ]] && systemctl is-active --quiet redis-server 2>/dev/null; then
  echo "==> Menghentikan dan menonaktifkan redis-server untuk menghemat RAM..."
  systemctl disable --now redis-server
fi

echo "==> Sukses berpindah ke Opsi ${TARGET_MODE^^}."
