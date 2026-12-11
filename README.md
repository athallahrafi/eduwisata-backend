# Eduwisata Belik Ayu - Backend API

RESTful API untuk CMS Admin (`eduwisata-dashboard`) dan Landing Page (`kkn`) menggunakan **Express.js**, **MySQL**, **Prisma ORM**, **Zod**, **JWT**, dan **Swagger (OpenAPI 3.0)** dengan standar format pesan **Google JSON Style Guide**.

## Prasyarat
- Node.js >= 20
- MySQL >= 8.0

## Setup & Menjalankan

1. Pastikan database MySQL dibuat dan `.env` sesuai:
   ```sql
   CREATE DATABASE IF NOT EXISTS eduwisata_cms CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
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
