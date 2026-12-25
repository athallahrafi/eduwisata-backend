#!/usr/bin/env bash
set -euo pipefail

# Provisioning Ubuntu 24.04 LTS untuk Eduwisata Belik Ayu (2 vCPU / 2 GB RAM / 30 GB NVMe)
# Penggunaan:
#   sudo bash deploy/vps/scripts/provision-vps.sh --mode a1
#   sudo bash deploy/vps/scripts/provision-vps.sh --mode a2

MODE="a2"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --mode)
      MODE="${2:-}"
      shift 2
      ;;
    *)
      echo "Argumen tidak dikenal: $1 (gunakan --mode a1 atau --mode a2)" >&2
      exit 1
      ;;
  esac
done

if [[ "$MODE" != "a1" && "$MODE" != "a2" ]]; then
  echo "Mode tidak valid: $MODE (hanya mendukung 'a1' atau 'a2')" >&2
  exit 1
fi

if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
  echo "Skrip ini wajib dijalankan sebagai root (sudo)." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DEPLOY_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
DEPLOY_USER="eduwisata"

echo "==> Provisioning Eduwisata VPS (mode: $MODE)"

# 1. Buat swapfile 2 GB (wajib sebagai bantalan OOM di VPS 2 GB RAM)
if [[ ! -f /swapfile ]]; then
  fallocate -l 2G /swapfile
  chmod 600 /swapfile
  mkswap /swapfile
  swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  sysctl -w vm.swappiness=10
  echo 'vm.swappiness=10' > /etc/sysctl.d/99-eduwisata-swap.conf
fi

# 2. Batasi ukuran journald agar aman di partisi 30 GB NVMe
mkdir -p /etc/systemd/journald.conf.d
cat > /etc/systemd/journald.conf.d/99-eduwisata.conf <<'EOF'
[Journal]
SystemMaxUse=200M
RuntimeMaxUse=64M
EOF
systemctl restart systemd-journald

# 3. Buat user non-root deploy
if ! id "$DEPLOY_USER" >/dev/null 2>&1; then
  useradd -m -s /bin/bash "$DEPLOY_USER"
fi

# 4. Instal paket inti
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y --no-install-recommends \
  curl ca-certificates gnupg ufw fail2ban unattended-upgrades \
  nginx postgresql-16 postgresql-client-16 certbot python3-certbot-nginx rclone

# Instal Node.js 22 LTS + PM2
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v)" != v22.* ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
npm install -g pm2
pm2 install pm2-logrotate || true
pm2 set pm2-logrotate:max_size 10M || true
pm2 set pm2-logrotate:retain 7 || true
pm2 set pm2-logrotate:compress true || true

# 5. Terapkan tuning PostgreSQL 16 (2 GB RAM / 30 GB NVMe)
mkdir -p /etc/postgresql/16/main/conf.d
cp "$DEPLOY_ROOT/configs/postgresql-2gb.conf" /etc/postgresql/16/main/conf.d/99-eduwisata-2gb.conf
systemctl restart postgresql

# 6. Konfigurasi Redis 7 hanya bila mode awal = a2
if [[ "$MODE" == "a2" ]]; then
  apt-get install -y --no-install-recommends redis-server
  cp "$DEPLOY_ROOT/configs/redis-a2-64mb.conf" /etc/redis/redis-eduwisata.conf
  if ! grep -q 'include /etc/redis/redis-eduwisata.conf' /etc/redis/redis.conf; then
    echo 'include /etc/redis/redis-eduwisata.conf' >> /etc/redis/redis.conf
  fi
  systemctl enable --now redis-server
  systemctl restart redis-server
  redis-cli PING
else
  echo "==> Mode A1 dipilih: Redis tidak diinstal/diaktifkan."
fi

# 7. Struktur direktori aplikasi, storage, log, dan backup
mkdir -p \
  /var/www/eduwisata/backend \
  /var/www/eduwisata/page/dist \
  /var/www/eduwisata/dashboard/build \
  /var/lib/eduwisata/storage/public \
  /var/lib/eduwisata/storage/private \
  /var/lib/eduwisata/storage/cache/instagram \
  /var/backups/eduwisata/db \
  /var/backups/eduwisata/logs \
  /var/log/pm2

chown -R "$DEPLOY_USER:$DEPLOY_USER" /var/www/eduwisata /var/lib/eduwisata /var/backups/eduwisata /var/log/pm2
chmod 750 /var/lib/eduwisata/storage/private
chmod 755 /var/lib/eduwisata/storage/public /var/lib/eduwisata/storage/cache/instagram

# 8. Hardening firewall UFW (hanya 22, 80, 443)
ufw default deny incoming
ufw default allow outgoing
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

systemctl enable --now fail2ban
systemctl enable --now nginx

echo "==> Provisioning selesai (mode: $MODE)."
echo "Langkah berikutnya:"
echo "  1. Buat DB eduwisata_prod serta role eduwisata_migrator & eduwisata_app."
echo "  2. Salin deploy/vps/env/backend.${MODE}.env.example -> /var/www/eduwisata/backend/.env dan isi secret."
echo "  3. Salin deploy/vps/nginx/eduwisata.conf -> /etc/nginx/sites-available/eduwisata.conf, enable, lalu jalankan certbot --nginx."
echo "  4. Jalankan PM2: pm2 start deploy/vps/pm2/ecosystem.config.cjs && pm2 save"
