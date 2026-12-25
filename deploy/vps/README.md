# Deployment Bundle VPS Dual-Mode (`Opsi A1` & `Opsi A2`)

Paket konfigurasi produksi **Eduwisata Belik Ayu** yang disetel khusus untuk spesifikasi di [`Panduan/specvps.md`](../../Panduan/specvps.md):
- **2 vCPU**, **2 GB RAM**, **30 GB NVMe**, **Ubuntu 24.04 LTS**
- Masa pakai **1 tahun**, maks **200 artikel**, **200 produk**, **10.000 assets gambar**

Arsitektur backend sudah mendukung **dua profil cache/rate-limit/presence** secara *plug-and-play* lewat variabel `.env` tanpa perlu mengubah kode:

| Profil | `CACHE_DRIVER` | Deskripsi | Kapan Dipakai |
|---|---|---|---|
| **Opsi A1** | `memory` | Tanpa Redis (state di RAM 1 worker PM2, presence langsung di PostgreSQL). Paling hemat RAM (~520–730 MB idle). | Start paling sederhana, RAM sangat ketat, atau cadangan darurat bila Redis bermasalah. |
| **Opsi A2** | `redis` | Redis 7 lokal (`maxmemory 64mb`, tanpa AOF berat) dengan ***automatic fail-open fallback*** ke Opsi A1 jika Redis timeout/down. | Rekomendasi utama bila beban polling CMS/write PostgreSQL meningkat atau ingin cache IG & rate limit tetap utuh saat backend restart. |

> **Branch Target:** seluruh file pada folder ini berada di branch **`vps`** repositori `eduwisata-backend` (`eduwisata-backend/deploy/vps/`). Branch `main` tetap dikhususkan untuk Cloud (Vercel + Render + Supabase).
>
> **Catatan keamanan:** Jangan commit file `.env` nyata ke git. Gunakan template `env/*.env.example` dan isi nilai rahasia acak (`openssl rand -hex 32` / `openssl rand -hex 48`) langsung di VPS.

---

## Struktur File

- `env/backend.a1.env.example` — Template `.env` backend **Opsi A1** (tanpa Redis)
- `env/backend.a2.env.example` — Template `.env` backend **Opsi A2** (+ Redis 64 MB)
- `env/frontend-page.vps.env.example` — Template env build `eduwisata-page`
- `env/frontend-dashboard.vps.env.example` — Template env build `eduwisata-dashboard`
- `pm2/ecosystem.config.cjs` — Konfigurasi PM2 fork mode (`instances: 1`, `--max-old-space-size=512`)
- `nginx/eduwisata.conf` — Virtual host Nginx (SPA landing, admin `noindex`, API reverse proxy + `X-Accel-Redirect`, `/media` immutable)
- `configs/postgresql-2gb.conf` — Tuning PostgreSQL 16 (2 GB RAM + `max_wal_size=512MB`)
- `configs/redis-a2-64mb.conf` — Tuning Redis 7 khusus Opsi A2 (`maxmemory 64mb`, `appendonly no`, `save ""`)
- `scripts/provision-vps.sh` — Provisioning Ubuntu 24.04 (`--mode a1` atau `--mode a2`)
- `scripts/switch-cache-mode.sh` — Switch cepat produksi **`a1` ↔ `a2`** + backup `.env.bak` + verifikasi `/api/v1/health`
- `scripts/backup-eduwisata.sh` — Backup harian 30 GB NVMe-safe (`pg_dump` lokal 7 hari + `rclone sync` storage ke offsite)
- `scripts/deploy-frontend.sh` — Build frontend di lokal/CI lalu `rsync --delete` ke VPS (tanpa build Vite di VPS)

---

## 1. Provisioning Awal VPS

```bash
# Pastikan berada di branch vps repositori eduwisata-backend
# Pilih salah satu mode awal (bisa diganti kapan saja di produksi):
sudo bash /var/www/eduwisata/backend/deploy/vps/scripts/provision-vps.sh --mode a2   # Rekomendasi (+ Redis 64MB)
# atau
sudo bash /var/www/eduwisata/backend/deploy/vps/scripts/provision-vps.sh --mode a1   # Minimalis (tanpa Redis)
```

---

## 2. Verifikasi Mode Aktif

Cek endpoint kesehatan API setelah backend berjalan:

```bash
curl -s https://api.eduwisatabelikayu.id/api/v1/health | jq
```

Output penting:
- Pada **Opsi A1**: `"cacheMode": "A1-memory"`, `"cacheStatus": { "driver": "memory", "redisConnected": false, "fallbackActive": false }`
- Pada **Opsi A2** (normal): `"cacheMode": "A2-redis"`, `"cacheStatus": { "driver": "redis", "redisConnected": true, "fallbackActive": false }`
- Pada **Opsi A2** (jika Redis sedang gangguan): API **tetap HTTP 200** dan otomatis fallback ke memory (`"fallbackActive": true`) tanpa error 500.

---

## 3. Switch Cepat Produksi (`A1 ↔ A2`)

Jika di produksi prediksi beban/RAM meleset dan perlu berpindah mode secara cepat:

```bash
# Turun ke Opsi A1 (matikan Redis untuk hemat RAM):
sudo bash /var/www/eduwisata/backend/deploy/vps/scripts/switch-cache-mode.sh a1

# Naik ke Opsi A2 (aktifkan Redis 64MB untuk offload DB presence & cache):
sudo bash /var/www/eduwisata/backend/deploy/vps/scripts/switch-cache-mode.sh a2
```

Skrip otomatis:
1. Menyimpan backup `.env.bak.<timestamp>`.
2. Menyalakan / menghentikan `redis-server` sesuai target mode (menerapkan `redis-a2-64mb.conf` saat pindah ke `a2`).
3. Mengubah `CACHE_DRIVER` & `REDIS_URL` di `/var/www/eduwisata/backend/.env`.
4. Menjalankan `pm2 reload eduwisata-api --update-env`.
5. Memverifikasi `http://127.0.0.1:5000/api/v1/health`.

---

## 4. Build & Deploy Frontend (Wajib di Luar VPS)

Jangan menjalankan `npm run build` di dalam VPS 2 GB RAM:

```bash
VPS_HOST=eduwisata@<IP_VPS> \
VITE_API_BASE_URL=https://api.eduwisatabelikayu.id/api/v1 \
bash eduwisata-backend/deploy/vps/scripts/deploy-frontend.sh
```
