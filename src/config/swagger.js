import swaggerJsdoc from 'swagger-jsdoc'
import { env } from './env.js'

const options = {
  definition: {
    openapi: '3.0.3',
    info: {
      title: 'Eduwisata Belik Ayu CMS & Landing Page API',
      version: '1.0.0',
      description:
        'RESTful API untuk dashboard CMS (`eduwisata-dashboard`) dan landing page (`eduwisata-page`) menggunakan Express.js, PostgreSQL, Prisma ORM, serta format respons standar Google JSON Style Guide.',
    },
    servers: [
      {
        url: `http://localhost:${env.PORT}`,
        description: 'Local Development Server',
      },
    ],
    tags: [
      { name: 'System', description: 'Health check dan informasi API' },
      { name: 'Auth', description: 'Autentikasi admin & editor CMS' },
      { name: 'Dashboard', description: 'Statistik ringkasan CMS' },
      { name: 'Categories', description: 'Manajemen kategori produk (CMS)' },
      { name: 'Products', description: 'Manajemen produk & paket wisata (CMS)' },
      { name: 'Articles', description: 'Manajemen & editor artikel (CMS)' },
      { name: 'Testimonials', description: 'Manajemen testimoni & visibilitas landing page (CMS)' },
      { name: 'Page Texts', description: 'Pengaturan teks deskriptif & naratif halaman eduwisata-page' },
      { name: 'Appearance', description: 'Pengaturan carousel beranda dan foto sampul halaman' },
      { name: 'Uploads', description: 'Unggah gambar produk & sampul artikel' },
      { name: 'Public Landing Page', description: 'Endpoint publik untuk landing page (folder eduwisata-page)' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
          description: 'Masukkan JWT token dari endpoint `/api/v1/auth/login`',
        },
      },
      schemas: {
        GoogleErrorItem: {
          type: 'object',
          properties: {
            domain: { type: 'string', example: 'validation' },
            reason: { type: 'string', example: 'invalidField' },
            message: { type: 'string', example: 'Nama produk minimal 2 karakter' },
            location: { type: 'string', example: 'name' },
            locationType: { type: 'string', example: 'body' },
          },
        },
        GoogleErrorResponse: {
          type: 'object',
          properties: {
            apiVersion: { type: 'string', example: '1.0' },
            error: {
              type: 'object',
              properties: {
                code: { type: 'integer', example: 400 },
                status: { type: 'string', example: 'INVALID_ARGUMENT' },
                message: { type: 'string', example: 'Permintaan tidak valid.' },
                errors: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/GoogleErrorItem' },
                },
              },
            },
          },
        },
        RegisterRequest: {
          type: 'object',
          required: ['name', 'email', 'password'],
          properties: {
            name: { type: 'string', example: 'Pengelola Desa' },
            email: { type: 'string', format: 'email', example: 'editor@eduwisata.id' },
            password: { type: 'string', minLength: 6, example: 'rahasia123' },
          },
        },
        LoginRequest: {
          type: 'object',
          required: ['email', 'password'],
          properties: {
            email: { type: 'string', format: 'email', example: 'admin@eduwisata.id' },
            password: { type: 'string', example: 'admin123' },
          },
        },
        GoogleAuthResponse: {
          type: 'object',
          properties: {
            apiVersion: { type: 'string', example: '1.0' },
            context: { type: 'string', example: 'eduwisata.auth.login' },
            data: {
              type: 'object',
              properties: {
                kind: { type: 'string', example: 'eduwisata#authSession' },
                accessToken: { type: 'string' },
                tokenType: { type: 'string', example: 'Bearer' },
                expiresIn: { type: 'string', example: '7d' },
              },
            },
          },
        },
        CategoryInput: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string', example: 'Paket Eduwisata' },
            slug: { type: 'string', example: 'paket-eduwisata' },
            color: {
              type: 'string',
              enum: ['success', 'primary', 'warning', 'info', 'danger', 'secondary'],
              default: 'success',
            },
            description: {
              type: 'string',
              example: 'Paket kunjungan wisata edukasi alam dan pertanian.',
            },
          },
        },
        ProductInput: {
          type: 'object',
          required: ['name'],
          properties: {
            name: { type: 'string', example: 'Paket Edukasi Tanam Padi' },
            slug: { type: 'string', example: 'paket-edukasi-tanam-padi' },
            categoryId: { type: 'string', nullable: true },
            price: { type: 'integer', example: 45000 },
            unit: { type: 'string', example: 'orang' },
            stock: { type: 'integer', example: 50 },
            status: { type: 'string', enum: ['ACTIVE', 'DRAFT'], default: 'ACTIVE' },
            featured: { type: 'boolean', default: false },
            image: {
              type: 'string',
              nullable: true,
              example: 'http://localhost:5000/uploads/sample.jpg',
            },
            shortDescription: {
              type: 'string',
              example: 'Belajar menanam padi langsung di sawah tradisional.',
            },
            description: {
              type: 'string',
              example: 'Penjelasan lengkap paket wisata edukasi.',
            },
          },
        },
        ArticleInput: {
          type: 'object',
          required: ['title', 'content'],
          properties: {
            title: { type: 'string', example: 'Mengenal Wisata Edukasi Alam di Belik Ayu' },
            slug: { type: 'string', example: 'mengenal-wisata-edukasi-alam-di-belik-ayu' },
            excerpt: {
              type: 'string',
              example: 'Ringkasan singkat artikel yang tampil di landing page.',
            },
            content: {
              type: 'string',
              example: '<h2>Judul Bagian</h2><p>Isi artikel lengkap dalam HTML.</p>',
            },
            coverImage: { type: 'string', nullable: true },
            authorName: { type: 'string', example: 'Tim KKN Belik Ayu' },
            topic: { type: 'string', example: 'Profil Wisata' },
            tags: {
              type: 'array',
              items: { type: 'string' },
              example: ['eduwisata', 'alam'],
            },
            status: { type: 'string', enum: ['PUBLISHED', 'DRAFT'], default: 'DRAFT' },
            publishedAt: { type: 'string', format: 'date-time', nullable: true },
          },
        },
      },
      responses: {
        InvalidArgument: {
          description: 'Input tidak valid (INVALID_ARGUMENT)',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/GoogleErrorResponse' },
            },
          },
        },
        Unauthenticated: {
          description: 'Token autentikasi tidak ada atau tidak valid (UNAUTHENTICATED)',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/GoogleErrorResponse' },
            },
          },
        },
        NotFound: {
          description: 'Data tidak ditemukan (NOT_FOUND)',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/GoogleErrorResponse' },
            },
          },
        },
        AlreadyExists: {
          description: 'Konflik data unik (ALREADY_EXISTS)',
          content: {
            'application/json': {
              schema: { $ref: '#/components/schemas/GoogleErrorResponse' },
            },
          },
        },
      },
    },
  },
  apis: ['./src/routes/*.js'],
}

export const swaggerSpec = swaggerJsdoc(options)
