#!/usr/bin/env bash
set -euo pipefail

# Backup harian 30 GB NVMe-safe untuk Eduwisata Belik Ayu:
# - Hanya menyimpan 7 hari dump PostgreSQL lokal (<100 MB)
# - TIDAK membuat arsip zip/tar gambar lokal (agar tidak menggandakan pemakaian disk)
# - Langsung rclone sync folder storage ke offsite (Cloudflare R2 / Backblaze B2)

STAMP="$(date +%F-%H%M)"
BACKUP_DIR="/var/backups/eduwisata/db"
STORAGE_ROOT="${STORAGE_ROOT:-/var/lib/eduwisata/storage}"
RCLONE_REMOTE="${RCLONE_REMOTE:-offsite:eduwisata-backups}"

if [[ -z "${VPS_BACKUP_DB_URL:-}" ]]; then
  echo "VPS_BACKUP_DB_URL wajib diset (mis. di /etc/eduwisata-backup.env)." >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"

# 1. Dump database PostgreSQL
pg_dump --format=custom --no-owner "$VPS_BACKUP_DB_URL" -f "$BACKUP_DIR/eduwisata-$STAMP.dump"

# 2. Retensi lokal 7 hari
find "$BACKUP_DIR" -name "eduwisata-*.dump" -mtime +7 -delete

# 3. Sinkronisasi ke offsite object storage
if command -v rclone >/dev/null 2>&1; then
  rclone copy "$BACKUP_DIR/eduwisata-$STAMP.dump" "$RCLONE_REMOTE/db/"
  rclone sync "$STORAGE_ROOT/public" "$RCLONE_REMOTE/storage/public/"
  rclone sync "$STORAGE_ROOT/private" "$RCLONE_REMOTE/storage/private/"
else
  echo "PERINGATAN: rclone belum terinstal; backup offsite dilewati." >&2
  exit 1
fi

echo "Backup selesai: eduwisata-$STAMP.dump"
