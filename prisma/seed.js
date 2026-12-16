import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const adminPasswordHash = await bcrypt.hash('admin123', 10)

  const admin = await prisma.user.upsert({
    where: { email: 'admin@eduwisata.id' },
    update: {},
    create: {
      name: 'Admin Eduwisata Belik Ayu',
      email: 'admin@eduwisata.id',
      passwordHash: adminPasswordHash,
      role: 'ADMIN',
      isActive: true,
    },
  })

  const categoriesData = [
    {
      name: 'Paket Eduwisata',
      slug: 'paket-eduwisata',
      color: 'success',
      description:
        'Paket kunjungan wisata edukasi alam, pertanian, dan budaya desa untuk sekolah maupun keluarga.',
    },
    {
      name: 'Produk UMKM',
      slug: 'produk-umkm',
      color: 'primary',
      description: 'Produk olahan lokal warga desa berupa minuman herbal, madu, dan kerajinan tangan.',
    },
    {
      name: 'Kuliner Tradisional',
      slug: 'kuliner-tradisional',
      color: 'warning',
      description: 'Sajian kuliner khas pedesaan berbahan alami dari kebun masyarakat setempat.',
    },
    {
      name: 'Workshop & Pelatihan',
      slug: 'workshop-pelatihan',
      color: 'info',
      description:
        'Kelas praktik langsung membatik ecoprint, pembuatan kompos, dan budidaya hidroponik.',
    },
  ]

  const categoryBySlug = {}
  for (const cat of categoriesData) {
    const record = await prisma.category.upsert({
      where: { slug: cat.slug },
      update: {
        name: cat.name,
        color: cat.color,
        description: cat.description,
      },
      create: cat,
    })
    categoryBySlug[cat.slug] = record
  }

  const productsData = [
    {
      name: 'Paket Edukasi Tanam Padi & Outbound',
      slug: 'paket-edukasi-tanam-padi-outbound',
      categoryId: categoryBySlug['paket-eduwisata'].id,
      price: 45000,
      unit: 'orang',
      stock: 100,
      status: 'ACTIVE',
      featured: true,
      image: 'https://placehold.co/600x360/198754/ffffff?text=Tanam+Padi+%26+Outbound',
      shortDescription:
        'Pengalaman belajar menanam padi di sawah tradisional lengkap dengan pemandu lokal dan permainan outbound.',
      description:
        'Paket edukasi sehari penuh yang dirancang untuk pelajar SD/SMP maupun keluarga. Peserta akan diajak mengenal proses bertani ramah lingkungan, menanam bibit padi secara langsung, serta menikmati permainan ketangkasan air di kawasan Belik Ayu.',
    },
    {
      name: 'Jamu Kunyit Asam Belik Ayu',
      slug: 'jamu-kunyit-asam-belik-ayu',
      categoryId: categoryBySlug['produk-umkm'].id,
      price: 15000,
      unit: 'botol 350ml',
      stock: 48,
      status: 'ACTIVE',
      featured: true,
      image: 'https://placehold.co/600x360/d97706/ffffff?text=Jamu+Kunyit+Asam',
      shortDescription:
        'Minuman herbal segar olahan ibu-ibu PKK menggunakan rimpang kunyit pilihan tanpa bahan pengawet.',
      description:
        'Diproses secara higienis dari kunyit segar hasil kebun warga, dipadukan dengan asam jawa dan gula aren murni. Cocok sebagai oleh-oleh sehat khas Eduwisata Belik Ayu.',
    },
    {
      name: 'Workshop Membatik Ecoprint Daun Lokal',
      slug: 'workshop-membatik-ecoprint-daun-lokal',
      categoryId: categoryBySlug['workshop-pelatihan'].id,
      price: 75000,
      unit: 'peserta',
      stock: 30,
      status: 'ACTIVE',
      featured: true,
      image: 'https://placehold.co/600x360/0284c7/ffffff?text=Workshop+Ecoprint',
      shortDescription:
        'Pelatihan mencetak motif daun alami di atas kain katun ramah lingkungan yang dapat dibawa pulang.',
      description:
        'Peserta mempelajari teknik pemilihan daun, proses mordanting, hingga teknik pounding dan pengukusan warna alami. Sudah termasuk kain totebag atau syal katun siap pakai.',
    },
    {
      name: 'Paket Kuliner Nasi Liwet Daun Pisang',
      slug: 'paket-kuliner-nasi-liwet-daun-pisang',
      categoryId: categoryBySlug['kuliner-tradisional'].id,
      price: 30000,
      unit: 'porsi',
      stock: 60,
      status: 'ACTIVE',
      featured: false,
      image: 'https://placehold.co/600x360/15803d/ffffff?text=Nasi+Liwet+Tradisional',
      shortDescription:
        'Sajian makan siang tradisional dengan nasi liwet gurih, ayam kampung panggang, urap sayur, dan sambal terasi.',
      description:
        'Disajikan hangat di pendopo utama dengan pemandangan sawah. Bisa dipesan untuk rombongan kunjungan maupun wisatawan keluarga.',
    },
    {
      name: 'Keranjang Anyaman Bambu Serbaguna',
      slug: 'keranjang-anyaman-bambu-serbaguna',
      categoryId: categoryBySlug['produk-umkm'].id,
      price: 40000,
      unit: 'pcs',
      stock: 20,
      status: 'DRAFT',
      featured: false,
      image: 'https://placehold.co/600x360/6d28d9/ffffff?text=Anyaman+Bambu',
      shortDescription:
        'Kerajinan anyaman bambu buatan pengrajin lokal yang kuat, estetik, dan ramah lingkungan.',
      description:
        'Terbuat dari bambu pilihan yang telah dikeringkan dan dianyam rapi oleh pengrajin desa. Ideal untuk wadah hampers oleh-oleh maupun dekorasi rumah.',
    },
  ]

  for (const prod of productsData) {
    await prisma.product.upsert({
      where: { slug: prod.slug },
      update: {
        ...prod,
        createdById: admin.id,
        createdByName: admin.name,
      },
      create: {
        ...prod,
        createdById: admin.id,
        createdByName: admin.name,
      },
    })
  }

  const articlesData = [
    {
      title: 'Mengenal Wisata Edukasi Alam di Belik Ayu',
      slug: 'mengenal-wisata-edukasi-alam-di-belik-ayu',
      excerpt:
        'Jelajahi sumber mata air jernih, area pertanian organik, dan kearifan lokal yang menjadi daya tarik utama Eduwisata Belik Ayu.',
      content: `<h2>Pesona Mata Air dan Edukasi Desa</h2>
<p><strong>Eduwisata Belik Ayu</strong> hadir sebagai ruang belajar terbuka yang memadukan kelestarian alam pedesaan dengan aktivitas edukatif bagi semua usia.</p>
<h3>Kegiatan Utama Pengunjung</h3>
<ul>
  <li>Pengenalan ekosistem air dan konservasi sumber daya alam.</li>
  <li>Praktik bercocok tanam organik di lahan percontohan warga.</li>
  <li>Menikmati kuliner tradisional serta berbelanja produk UMKM lokal.</li>
</ul>`,
      coverImage: 'https://placehold.co/600x360/198754/ffffff?text=Wisata+Edukasi+Belik+Ayu',
      authorName: 'Tim KKN Belik Ayu',
      authorId: admin.id,
      topic: 'Profil Wisata',
      tags: ['eduwisata', 'alam', 'belik ayu'],
      status: 'PUBLISHED',
      publishedAt: new Date('2026-02-02T10:00:00.000Z'),
    },
    {
      title: 'Belajar Bertani Organik Bersama Siswa Sekolah Dasar',
      slug: 'belajar-bertani-organik-bersama-siswa-sd',
      excerpt:
        'Antusiasme puluhan siswa saat mengikuti program pengenalan kompos, penanaman bibit, hingga panen sayuran segar.',
      content: `<h2>Pengalaman Seru di Lahan Pertanian</h2>
<p>Eduwisata Belik Ayu menerima kunjungan edukatif dari rombongan siswa sekolah dasar untuk mengenal pembuatan pupuk kompos dan teknik bertani organik.</p>`,
      coverImage: 'https://placehold.co/600x360/0d9488/ffffff?text=Bertani+Organik',
      authorName: 'Siti Aminah',
      authorId: admin.id,
      topic: 'Edukasi',
      tags: ['pertanian', 'sekolah', 'organik'],
      status: 'PUBLISHED',
      publishedAt: new Date('2026-02-09T10:00:00.000Z'),
    },
    {
      title: 'Pemberdayaan UMKM Lokal Melalui Produk Olahan Herbal',
      slug: 'pemberdayaan-umkm-lokal-produk-herbal',
      excerpt:
        'Bagaimana kelompok ibu-ibu desa mengolah tanaman toga pekarangan menjadi minuman jamu kemasan yang diminati wisatawan.',
      content: `<h2>Dari Pekarangan Rumah ke Etalase Wisata</h2>
<p>Tanaman obat keluarga (TOGA) seperti kunyit, jahe merah, dan serai diolah secara higienis menjadi produk unggulan wisatawan.</p>`,
      coverImage: 'https://placehold.co/600x360/d97706/ffffff?text=UMKM+Olahan+Herbal',
      authorName: 'Budi Santoso',
      authorId: admin.id,
      topic: 'UMKM',
      tags: ['umkm', 'herbal', 'jamu'],
      status: 'PUBLISHED',
      publishedAt: new Date('2026-02-15T10:00:00.000Z'),
    },
    {
      title: 'Panduan Berkunjung dan Fasilitas di Eduwisata Belik Ayu',
      slug: 'panduan-berkunjung-dan-fasilitas-belik-ayu',
      excerpt:
        'Informasi rute akses, jam operasional, area parkir, serta rekomendasi paket kegiatan untuk kunjungan rombongan.',
      content: `<h2>Persiapan Sebelum Berkunjung</h2>
<p>Eduwisata Belik Ayu buka setiap hari pukul 08.00 hingga 17.00 WIB dengan fasilitas pendopo, mushola, area parkir luas, dan pemandu wisata lokal.</p>`,
      coverImage: 'https://placehold.co/600x360/2563eb/ffffff?text=Panduan+Berkunjung',
      authorName: 'Admin Eduwisata Belik Ayu',
      authorId: admin.id,
      topic: 'Informasi',
      tags: ['panduan', 'fasilitas', 'kunjungan'],
      status: 'DRAFT',
      publishedAt: null,
    },
  ]

  for (const art of articlesData) {
    await prisma.article.upsert({
      where: { slug: art.slug },
      update: {
        ...art,
        createdById: admin.id,
        createdByName: admin.name,
      },
      create: {
        ...art,
        createdById: admin.id,
        createdByName: admin.name,
      },
    })
  }

  await prisma.siteSetting.upsert({
    where: { key: 'testimonials' },
    update: {},
    create: {
      key: 'testimonials',
      value: { visible: true },
    },
  })

  console.log('Seed Eduwisata Belik Ayu CMS selesai.')
}

main()
  .catch((err) => {
    console.error('Seed gagal:', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
