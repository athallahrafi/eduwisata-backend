import 'dotenv/config'
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main() {
  const rawSeedPassword = process.env.SEED_ADMIN_PASSWORD || ''
  if (process.env.NODE_ENV === 'production' && rawSeedPassword.length < 10) {
    throw new Error('SEED_ADMIN_PASSWORD wajib diisi minimal 10 karakter pada lingkungan produksi.')
  }
  const adminPassword = rawSeedPassword || 'AdminEduwisata#2026'
  const adminPasswordHash = await bcrypt.hash(adminPassword, 12)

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

  // Hapus data kategori & produk lama (mulai dari 0 untuk 2 kategori: Anggrek & Madu Lanceng)
  await prisma.orchidAttribute.deleteMany({})
  await prisma.honeyAttribute.deleteMany({})
  await prisma.product.deleteMany({})
  await prisma.category.deleteMany({})

  const categoriesData = [
    {
      name: 'Anggrek',
      slug: 'anggrek',
      type: 'anggrek',
      color: 'success',
      description:
        'Koleksi anggrek spesies dan hibrida hasil budidaya kebun Eduwisata Belik Ayu.',
    },
    {
      name: 'Madu Lanceng',
      slug: 'madu-lanceng',
      type: 'madu_lanceng',
      color: 'warning',
      description:
        'Madu murni lebah tanpa sengat (klanceng/kelulut) panen lokal Eduwisata Belik Ayu.',
    },
  ]

  const categoryBySlug = {}
  for (const cat of categoriesData) {
    const record = await prisma.category.create({ data: cat })
    categoryBySlug[cat.slug] = record
  }

  // Minimal 3 produk Anggrek dan 2 produk Madu Lanceng sebagai [Data Contoh]
  const productsData = [
    {
      name: 'Anggrek Bulan Putih (Contoh)',
      slug: 'contoh-anggrek-bulan-putih',
      categoryId: categoryBySlug.anggrek.id,
      price: 125000,
      unit: 'pot',
      stock: 18,
      status: 'ACTIVE',
      featured: true,
      image: 'https://placehold.co/600x600/2d4f3c/ffffff?text=Anggrek+Bulan+Putih',
      images: [
        'https://placehold.co/600x600/2d4f3c/ffffff?text=Anggrek+Bulan+Putih',
        'https://placehold.co/600x600/8c4a7e/ffffff?text=Detail+Kelopak+Bulan',
      ],
      shortDescription:
        '[Data Contoh] Anggrek bulan kelopak putih bersih siap pajang untuk pemula di teras teduh.',
      description:
        '[Data Contoh] Anggrek Bulan (*Phalaenopsis amabilis*) berdaun tebal dan tangkai bunga kokoh. Cocok dirawat di area terang tidak langsung dengan sirkulasi udara baik.',
      storageLocation: 'Teras Teduh (Terang Tidak Langsung)',
      suitableFor: 'Hiasan Rumah & Koleksi Pemula',
      orchidAttribute: {
        create: {
          localName: 'Anggrek Bulan Putih',
          scientificName: 'Phalaenopsis amabilis',
          orchidType: 'spesies',
          flowerColor: 'putih',
          flowerPattern: 'polos',
          growthStage: 'dewasa',
          bloomStatus: 'berbunga',
          potSize: 'Pot 12 cm',
          careDifficulty: 'pemula',
          lightRequirement: 'sedang',
          careNotes: 'Siram akar 2–3 kali seminggu saat media moss mulai mengering.',
        },
      },
    },
    {
      name: 'Anggrek Dendrobium Ungu Keriting (Contoh)',
      slug: 'contoh-anggrek-dendrobium-ungu-keriting',
      categoryId: categoryBySlug.anggrek.id,
      price: 95000,
      unit: 'pot',
      stock: 24,
      status: 'ACTIVE',
      featured: true,
      image: 'https://placehold.co/600x600/8c4a7e/ffffff?text=Dendrobium+Ungu',
      images: [
        'https://placehold.co/600x600/8c4a7e/ffffff?text=Dendrobium+Ungu',
        'https://placehold.co/600x600/2d4f3c/ffffff?text=Tangkai+Kuncup',
      ],
      shortDescription:
        '[Data Contoh] Dendrobium kelopak keriting warna ungu pekat dalam kondisi spike kuncup.',
      description:
        '[Data Contoh] Koleksi Dendrobium adaptif cuaca tropis dataran rendah hingga menengah, menyukai cahaya pagi yang cukup dengan media arang kayu.',
      storageLocation: 'Area Ternaung Paranet 50–65%',
      suitableFor: 'Hiasan Teras & Koleksi',
      orchidAttribute: {
        create: {
          localName: 'Anggrek Larat / Dendrobium Ungu',
          scientificName: 'Dendrobium sp.',
          orchidType: 'hibrida',
          flowerColor: 'ungu',
          flowerPattern: 'gradasi',
          growthStage: 'siap_berbunga',
          bloomStatus: 'kuncup',
          potSize: 'Pot 15 cm',
          careDifficulty: 'menengah',
          lightRequirement: 'tinggi',
          careNotes: 'Tempatkan di area ternaung paranet 50–65% dan pupuk seminggu sekali.',
        },
      },
    },
    {
      name: 'Anggrek Cattleya Kuning Emas (Contoh)',
      slug: 'contoh-anggrek-cattleya-kuning-emas',
      categoryId: categoryBySlug.anggrek.id,
      price: 110000,
      unit: 'pot',
      stock: 12,
      status: 'ACTIVE',
      featured: false,
      image: 'https://placehold.co/600x600/d98e04/ffffff?text=Cattleya+Kuning',
      images: ['https://placehold.co/600x600/d98e04/ffffff?text=Cattleya+Kuning'],
      shortDescription:
        '[Data Contoh] Tanaman remaja Cattleya dengan umbi semu sehat dan daun hijau segar.',
      description:
        '[Data Contoh] Anggrek Cattleya usia remaja hasil aklimatisasi kebun. Membutuhkan media kasar cepat tiris agar akar tidak lembap berlebihan.',
      storageLocation: 'Area Terang Sirkulasi Udara Baik',
      suitableFor: 'Koleksi Pecinta Anggrek',
      orchidAttribute: {
        create: {
          localName: 'Anggrek Cattleya Kuning',
          scientificName: 'Cattleya hybrid',
          orchidType: 'hibrida',
          flowerColor: 'kuning',
          flowerPattern: 'gradasi',
          growthStage: 'remaja',
          bloomStatus: 'belum_berbunga',
          potSize: 'Pot 10 cm',
          careDifficulty: 'menengah',
          lightRequirement: 'sedang',
          careNotes: 'Gunakan media pakis cacah atau kulit pinus yang cepat mengalirkan air.',
        },
      },
    },
    {
      name: 'Madu Lanceng Multiflora 250 ml (Contoh)',
      slug: 'contoh-madu-lanceng-multiflora-250ml',
      categoryId: categoryBySlug['madu-lanceng'].id,
      price: 85000,
      unit: 'botol kaca 250 ml',
      stock: 30,
      status: 'ACTIVE',
      featured: true,
      image: 'https://placehold.co/600x600/b45309/ffffff?text=Madu+Lanceng+250ml',
      images: [
        'https://placehold.co/600x600/b45309/ffffff?text=Madu+Lanceng+250ml',
        'https://placehold.co/600x600/2d4f3c/ffffff?text=Kemasan+Botol+Kaca',
      ],
      shortDescription:
        '[Data Contoh] Madu klanceng multiflora rasa asam segar khas lebah tanpa sengat.',
      description:
        '[Data Contoh] Dipanen langsung dari stup koloni lebah tanpa sengat di pekarangan kebun Eduwisata Belik Ayu tanpa pemanasan atau tambahan gula.',
      storageLocation: 'Suhu Ruang Sejuk (Hindari Sinar Langsung)',
      suitableFor: 'Konsumsi Harian',
      honeyAttribute: {
        create: {
          beeSpecies: 'Heterotrigona itama',
          nectarSource: 'Multiflora Kelengkeng & Kopi',
          color: 'cokelat',
          taste: 'asam_segar',
          packageVolumeMl: 250,
          packageType: 'botol_kaca',
          originLocation: 'Kebun Belik Ayu, Gunungkidul',
          harvestDate: new Date('2026-11-15T00:00:00.000Z'),
          expiryDate: new Date('2028-11-15T00:00:00.000Z'),
          pirtNumber: 'P-IRT 2093403010001-29 (Contoh)',
          halalStatus: true,
          usageNote:
            'Konsumsi 1–2 sendok teh per hari atau campur air dingin/hangat kuku. Tidak diberikan kepada bayi di bawah usia 1 tahun.',
        },
      },
    },
    {
      name: 'Madu Lanceng Kaliandra 150 ml (Contoh)',
      slug: 'contoh-madu-lanceng-kaliandra-150ml',
      categoryId: categoryBySlug['madu-lanceng'].id,
      price: 55000,
      unit: 'botol 150 ml',
      stock: 40,
      status: 'ACTIVE',
      featured: false,
      image: 'https://placehold.co/600x600/d97706/ffffff?text=Madu+Kaliandra+150ml',
      images: ['https://placehold.co/600x600/d97706/ffffff?text=Madu+Kaliandra+150ml'],
      shortDescription:
        '[Data Contoh] Kemasan praktis 150 ml madu klanceng nektar bunga kaliandra manis asam.',
      description:
        '[Data Contoh] Madu lanceng dari koloni Tetragonula laeviceps dengan karakter aroma bunga kaliandra ringan dalam kemasan botol praktis.',
      storageLocation: 'Suhu Ruang Sejuk & Tertutup Rapat',
      suitableFor: 'Konsumsi Harian & Oleh-oleh',
      honeyAttribute: {
        create: {
          beeSpecies: 'Tetragonula laeviceps',
          nectarSource: 'Bunga Kaliandra',
          color: 'kuning_keemasan',
          taste: 'manis_asam',
          packageVolumeMl: 150,
          packageType: 'botol_plastik',
          originLocation: 'Kebun Belik Ayu, Gunungkidul',
          harvestDate: new Date('2026-12-01T00:00:00.000Z'),
          expiryDate: new Date('2028-12-01T00:00:00.000Z'),
          pirtNumber: 'P-IRT 2093403010002-29 (Contoh)',
          halalStatus: true,
          usageNote:
            'Simpan tertutup rapat pada suhu ruang dan hindari sinar matahari langsung. Tidak untuk bayi di bawah 1 tahun.',
        },
      },
    },
  ]

  for (const prod of productsData) {
    await prisma.product.create({
      data: {
        ...prod,
        createdById: admin.id,
        createdByName: admin.name,
        updatedById: admin.id,
        updatedByName: admin.name,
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
      authorName: 'Tim Naraksa | Aksara Mahasiswa Universitas Ahmad Dahlan',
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
