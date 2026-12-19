# Eduwisata Belik Ayu — Backend API (`eduwisata-backend`)

RESTful API untuk CMS Admin (`eduwisata-dashboard`) dan Landing Page (`eduwisata-page`) menggunakan **Express.js 4**, **PostgreSQL (Supabase)**, **Prisma ORM 6**, **Supabase Storage**, **Zod v4**, **JWT (HS256)**, **Multer + `file-type` + Sharp (WebP)**, dan **Swagger (OpenAPI 3.0)** dengan format respons standar **Google JSON Style Guide**.

## Prasyarat

- **Node.js** `>= 22.x`
- **PostgreSQL** `>= 15` (lokal atau Supabase Transaction/Session Pooler)
- Akun **Supabase Storage** (saat `STORAGE_DRIVER=supabase`)

## File Environment

- `.env` — konfigurasi runtime lokal/staging/produksi (lihat [`.env.example`](./.env.example)).
- `.env.test` — konfigurasi khusus pengujian terisolasi (`NODE_ENV=test`, `STORAGE_DRIVER=local`, `STORAGE_LOCAL_ROOT=storage-test`; lihat [`.env.test.example`](./.env.test.example)).

## Setup & Menjalankan Lokal

1. Instal dependensi & generate Prisma Client:
   ```bash
   cd eduwisata-backend
   npm install
   npm run prisma:generate
   ```
2. Salin `.env.example` menjadi `.env`, isi `DATABASE_URL`, `DIRECT_URL`, dan `JWT_SECRET` (minimal 32 karakter), lalu siapkan `.env.test` dari `.env.test.example`.
3. Sinkronkan skema database & isi data awal:
   ```bash
   # Lingkungan dev lokal:
   npm run prisma:migrate
   npm run prisma:seed

   # Lingkungan produksi / staging (aman tanpa menghapus konten):
   npm run prisma:deploy
   SEED_ADMIN_PASSWORD="<password-kuat-min-10-karakter>" npm run seed:admin
   ```
4. Jika menggunakan `STORAGE_DRIVER=supabase`, buat dan verifikasi bucket (`media-public` & `docs-private`):
   ```bash
   npm run storage:init
   npm run storage:verify
   ```
5. Jalankan server development atau produksi:
   ```bash
   npm run dev    # development (--watch)
   npm start      # produksi
   ```

## Pengujian (`npm test`)

```bash
npm test
```
Menjalankan `NODE_ENV=test node --test tests/*.test.js` secara terisolasi menggunakan `.env.test` (atau fallback in-memory Prisma bila PostgreSQL test lokal di `127.0.0.1:5432` tidak aktif) tanpa menyentuh database maupun bucket Supabase produksi.

## Dokumentasi API & Health Probes

- **Health checks:**
  - `GET /health` → `200 ok` (shallow probe untuk Render `healthCheckPath`)
  - `GET /ready` → `200 ready` / `503 db unavailable` (mengecek koneksi PostgreSQL)
  - `GET /api/v1/health` → status API & PostgreSQL dalam format Google JSON
- **Swagger (otomatis nonaktif saat `NODE_ENV=production` atau `ENABLE_DOCS=false`):**
  - Swagger UI: `/api-docs`
  - OpenAPI JSON: `/api-docs.json`

## Konfigurasi Produksi Render & CORS

- **URL Produksi Backend:** `https://eduwisata-belik-ayu-api.onrender.com`
- **Frontend Terhubung:** `https://eduwisata-page.vercel.app` dan `https://eduwisata-dashboard.vercel.app`

Set environment variables penting pada service Render (lihat juga [`../render.yaml`](../render.yaml)):

```env
NODE_ENV=production
ENABLE_DOCS=false
APP_MODE=final
CORS_ORIGINS=https://eduwisata-dashboard.vercel.app,https://eduwisata-page.vercel.app
STORAGE_DRIVER=supabase
STORAGE_BUCKET_PUBLIC=media-public
STORAGE_BUCKET_PRIVATE=docs-private
```

> - **Mode Sesi (`APP_MODE`):** default `final` menerapkan aturan 1 akun hanya bisa aktif di 1 device/IP (beserta idle timeout `SESSION_IDLE_TIMEOUT_MS`). Saat demo/pelatihan dengan 1 akun dipakai di banyak perangkat peserta sekaligus, ubah sementara ke `APP_MODE=demo` di Environment Render, lalu kembalikan ke `APP_MODE=final` setelah demo selesai.
> - `parseOriginList()` di [`src/config/env.js`](./src/config/env.js) otomatis menormalkan trailing slash (`/`), spasi, dan tanda kutip pada `CORS_ORIGINS`, namun disarankan tetap menulis origin bersih tanpa `/` di dashboard Render.

## Rate Limiting Berlapis (Tuned untuk Render Free Tier + Vercel Free Tier)

Dikonfigurasi terpusat di [`src/middlewares/rateLimiter.js`](./src/middlewares/rateLimiter.js) dengan header standar `RateLimit-*`, respons `429 RESOURCE_EXHAUSTED`, dan `skip` untuk preflight `OPTIONS`:

| Limiter | Cakupan | Window | Maksimum | Tujuan |
| :--- | :--- | :---: | :---: | :--- |
| `apiBurstLimiter` | `/api/*` | 1 menit | 60 req/IP | Menahan lonjakan burst agar 0.1 CPU & `connection_limit=5` tidak jenuh |
| `apiGlobalLimiter` | `/api/*` | 15 menit | 240 req/IP | Membatasi trafik berkelanjutan sesuai kapasitas single-instance Free Tier |
| `readyProbeLimiter` | `GET /ready` | 1 menit | 60 req/IP | Mencegah flood query `SELECT 1` ke PostgreSQL |
| `loginLimiter` | `POST /api/v1/auth/login` | 15 menit | 10 gagal/IP | Anti brute-force login (`skipSuccessfulRequests: true`) |
| `passwordLimiter` | `PUT /api/v1/auth/{profile,password}` | 15 menit | 10 gagal/IP | Anti brute-force verifikasi password (`skipSuccessfulRequests: true`) |
| `uploadLimiter` | `POST /api/v1/uploads/image` | 15 menit | 20 req/IP | Melindungi RAM 512 MB saat pemrosesan gambar `sharp` WebP |
| `instagramOAuthLimiter` | `/auth/instagram/callback`, `/api/v1/instagram/{oauth-url,refresh,token}` | 15 menit | 15 req/IP | Membatasi operasi OAuth & pemanggilan Meta Graph API |
| `messageSendLimiter` | `POST /api/v1/messages` | 15 menit | 30 req/IP | Mencegah spam pesan internal CMS |
| `userAdminWriteLimiter` | `POST /api/v1/users`, `POST /api/v1/users/:id/reset-password` | 15 menit | 25 req/IP | Membatasi operasi `bcrypt` cost 12 pada pembuatan/reset user |

## Storage & Bucket Upload

- **Driver:** `local` (`STORAGE_LOCAL_ROOT=storage`) untuk dev atau `supabase` untuk produksi (`media-public` untuk gambar publik tervalidasi magic bytes + WebP max 5 MB; `docs-private` untuk dokumen privat PDF max 10 MB via signed URL).
- **Endpoint Upload:** `POST /api/v1/uploads/image?entity=<kategori>` (field multipart `image`), mewajibkan JWT dan membatasi entity admin-only (`testimonials`, `partners`, `instagram`) khusus `ADMIN`.

## Format Standar Pesan API (Google JSON Style Guide)

- **Sukses:**
  ```json
  {
    "apiVersion": "1.0",
    "context": "eduwisata.products.get",
    "data": { ... }
  }
  ```
- **Error:**
  ```json
  {
    "apiVersion": "1.0",
    "error": {
      "code": 400,
      "status": "INVALID_ARGUMENT",
      "message": "Permintaan tidak valid.",
      "errors": [
        {
          "domain": "validation",
          "reason": "invalidField",
          "message": "Nama produk minimal 2 karakter",
          "location": "name",
          "locationType": "body"
        }
      ]
    }
  }
  ```

## Endpoint Peta Lokasi Wisata (`/api/stores`)

- `GET /api/health` → `{ "ok": true, "instagramConnected": ..., "oauthConfigured": ... }`
- `GET /api/stores` → `{ "data": [...], "total": N }` (mendukung filter `?city=...`, `?q=...`)
- `GET /api/stores/:id` → detail lokasi wisata atau `404` JSON jika tidak ditemukan.
