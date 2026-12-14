# Eduwisata Belik Ayu - Backend API

RESTful API untuk CMS Admin (`eduwisata-dashboard`) dan Landing Page (`kkn`) menggunakan **Express.js**, **PostgreSQL**, **Prisma ORM**, **Zod**, **JWT**, dan **Swagger (OpenAPI 3.0)** dengan standar format pesan **Google JSON Style Guide**.

## Prasyarat
- Node.js >= 20
- PostgreSQL >= 15

## Setup & Menjalankan

1. Pastikan database PostgreSQL dibuat dan `.env` sesuai:
   ```sql
   CREATE DATABASE eduwisata_cms;
   ```
2. Install dependensi & generate Prisma client:
   ```bash
   cd backend
   npm install
   npm run prisma:generate
   ```
3. Sinkronkan skema database & isi data awal (seed):
   ```bash
   npm run prisma:push
   npm run prisma:seed
   ```
4. Jalankan server development:
   ```bash
   npm run dev
   ```

## Dokumentasi API (Swagger)
- Swagger UI: `http://localhost:5000/api-docs`
- OpenAPI JSON: `http://localhost:5000/api-docs.json`

## Akun Admin Default (dari Seed)
- **Email**: `admin@eduwisata.id`
- **Password**: `admin123`

## Format Standar Pesan API (Google JSON Style Guide)
- **Sukses**:
  ```json
  {
    "apiVersion": "1.0",
    "context": "eduwisata.products.get",
    "data": { ... }
  }
  ```
- **Error**:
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

- `GET /api/health` → `{ "ok": true }`
- `GET /api/stores` → `{ "data": [...], "total": N }` (mendukung filter `?type=brand|mitra`, `?city=...`, `?q=...`)
- `GET /api/stores/:id` → detail satu lokasi wisata atau `404` JSON jika tidak ditemukan.

Data awal lokasi berada di `src/data/stores.js` dan dilayani melalui `src/services/store.service.js` (dengan validasi koordinat `lat` -90..90 dan `lng` -180..180). Untuk memindahkan ke database PostgreSQL/Prisma tanpa mengubah kontrak API, cukup ganti implementasi di `src/services/store.service.js`.

### Contoh Skema Tabel `stores` (PostgreSQL)

```sql
CREATE TABLE stores (
  id            SERIAL PRIMARY KEY,
  name          VARCHAR(180) NOT NULL,
  type          VARCHAR(20) NOT NULL DEFAULT 'brand', -- 'brand' | 'mitra'
  city          VARCHAR(120) NOT NULL DEFAULT '',
  address       TEXT NOT NULL DEFAULT '',
  phone         VARCHAR(50) NOT NULL DEFAULT '',
  opening_hours VARCHAR(100) NOT NULL DEFAULT '',
  lat           DECIMAL(10, 7) NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng           DECIMAL(10, 7) NOT NULL CHECK (lng BETWEEN -180 AND 180),
  photo_url     TEXT NOT NULL DEFAULT '',
  route_url     TEXT NOT NULL DEFAULT '',
  created_at    TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMP NOT NULL DEFAULT NOW()
);
```
