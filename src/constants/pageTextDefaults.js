export const DEFAULT_PAGE_TEXTS = {
  home: {
    heroSlide1Title: 'Eduwisata Belik Ayu',
    heroSlide1Description:
      'Wisata edukasi alam, pertanian organik, dan pemberdayaan UMKM desa.',
    heroSlide2Title: 'Belajar Bersama Alam',
    heroSlide2Description:
      'Paket kunjungan edukatif untuk pelajar, komunitas, dan keluarga.',
    heroSlide3Title: 'Produk Lokal Berkualitas',
    heroSlide3Description:
      'Aneka olahan herbal, dan kerajinan warga.',
    pageTitle: 'Eduwisata Belik Ayu',
    pageSubtitle:
      'Wisata edukasi alam, pertanian organik, dan pemberdayaan UMKM desa.',
    trustBar1: 'Panen Langsung dari Kebun',
    trustBar2: 'Wisata Edukasi Keluarga',
    trustBar3: 'Harga Ramah Petani Lokal',
    trustBar4: 'Budidaya Terawat & Bersih',
    trustBar5: 'Kebun Wilayah DIY',
  },
  products: {
    pageTitle: 'Produk & Paket Eduwisata',
    pageSubtitle:
      'Pilih kategori untuk menjelajahi paket wisata edukasi,  dan produk UMKM Belik Ayu.',
  },
  articles: {
    pageTitle: 'Artikel & Berita Eduwisata',
    pageSubtitle:
      'Cerita kegiatan wisata edukasi, pemberdayaan UMKM desa, dan panduan kunjungan Belik Ayu.',
  },
  about: {
    pageTitle: 'Tentang Eduwisata Belik Ayu',
    pageSubtitle:
      'Mengenal ruang belajar alam terbuka, konservasi mata air, dan pemberdayaan masyarakat desa.',
    profileHeading: 'Profil Kawasan',
    profileParagraph1:
      'Eduwisata Belik Ayu merupakan destinasi wisata edukasi berbasis masyarakat yang memadukan kelestarian sumber mata air alami, lahan pertanian organik, serta produk kreatif UMKM desa. Kawasan ini dirancang sebagai wahana pembelajaran luar ruang yang ramah bagi pelajar, keluarga, komunitas, maupun mitra akademik.',
    profileParagraph2:
      'Melalui pendekatan praktik langsung, pengunjung tidak hanya menikmati suasana asri pedesaan, tetapi juga turut belajar menanam padi, mengenal tanaman obat keluarga, membuat kompos.',
    pillar1Title: 'Edukasi Alam & Pertanian',
    pillar1Description:
      'Program pembelajaran ekosistem mata air, budidaya tanaman organik, dan kegiatan outbound edukatif untuk semua jenjang usia.',
    pillar2Title: 'Pemberdayaan UMKM Lokal',
    pillar2Description:
      'Mendukung kelompok ibu-ibu PKK, pengrajin bambu, dan petani lokal memasarkan produk herbal serta kerajinan khas desa.',
    pillar3Title: 'Pelestarian Budaya Desa',
    pillar3Description:
      'Menjaga kearifan lokal melalui workshop seni ramah lingkungan bersama pemandu desa.',
  },
  address: {
    mapTitle: 'Peta Lokasi Eduwisata Belik Ayu',
    mapSubtitle:
      'Temukan titik kawasan wisata edukasi alam, konservasi mata air, dan galeri UMKM Eduwisata Belik Ayu.',
    sectionTitle: 'Alamat & Lokasi Kunjungan',
    sectionSubtitle:
      'Informasi alamat lengkap, jam operasional, dan panduan akses menuju Eduwisata Belik Ayu.',
    detailLocation:
      'Ketangi, Banyusoco, Kec. Playen, Kabupaten Gunungkidul, Daerah Istimewa Yogyakarta 55861',
    detailHours: 'Setiap Hari (Senin - Minggu), pukul 08.00 - 17.00 WIB',
    detailContact: 'Email: halo@eduwisata-belikayu.id · Telepon / WhatsApp: 0812-0000-0001',
    detailFacilities:
      'Pendopo pertemuan, area parkir bus & kendaraan pribadi, mushola, toilet bersih, area sawah edukasi, dan galeri UMKM.',
    accessHeading: 'Panduan Akses',
    accessParagraph1:
      'Kawasan Eduwisata Belik Ayu dapat ditempuh menggunakan kendaraan roda dua, mobil pribadi, maupun bus rombongan sekolah. Jalan masuk sudah beraspal dengan papan penunjuk arah menuju area pendopo utama.',
    accessParagraph2:
      'Untuk kunjungan rombongan di atas 20 peserta, disarankan melakukan konfirmasi jadwal minimal 3 hari sebelum kedatangan agar tim pemandu lokal dapat menyiapkan area dan perlengkapan praktik.',
    meetingPointLabel: 'Titik Kumpul Pengunjung',
    meetingPointDescription:
      'Pendopo Utama Eduwisata Belik Ayu (Gerbang Timur Area Persawahan)',
  },
  partnership: {
    pageTitle: 'Program Kemitraan',
    pageSubtitle:
      'Terbuka untuk kolaborasi bersama institusi pendidikan, komunitas, pelaku UMKM, dan mitra CSR.',
    program1Title: 'Kemitraan Sekolah & Perguruan Tinggi',
    program1Description:
      'Program outing class, studi lapangan ekologi, kurikulum merdeka belajar, hingga pendampingan KKN dan pengabdian masyarakat.',
    program2Title: 'Kemitraan UMKM & Pemasaran Produk Lokal',
    program2Description:
      'Kolaborasi produksi, pengemasan, serta distribusi produk olahan herbal, dan kerajinan tangan warga.',
    program3Title: 'Kemitraan Komunitas & Perusahaan (CSR)',
    program3Description:
      'Pelaksanaan kegiatan penghijauan, konservasi mata air, workshop ecoprint, serta gathering komunitas bernuansa alam.',
    ctaTitle: 'Tertarik Menjalin Kerja Sama?',
    ctaDescription:
      'Kirimkan proposal atau hubungi tim pengelola Eduwisata Belik Ayu untuk penjadwalan kunjungan dan diskusi kemitraan.',
  },
  footer: {
    tagline:
      'Wisata edukasi alam, pertanian organik, kuliner tradisional, dan pemberdayaan UMKM masyarakat desa.',
    contactInfo: 'Kawasan Eduwisata Belik Ayu · Buka setiap hari 08.00 - 17.00 WIB',
  },
}

export const mergePageTexts = (storedValue) => {
  const source = storedValue && typeof storedValue === 'object' ? storedValue : {}
  const result = {}

  for (const [sectionKey, defaults] of Object.entries(DEFAULT_PAGE_TEXTS)) {
    const incomingSection =
      source[sectionKey] && typeof source[sectionKey] === 'object' ? source[sectionKey] : {}
    result[sectionKey] = {}
    for (const [fieldKey, defaultText] of Object.entries(defaults)) {
      const val = incomingSection[fieldKey]
      result[sectionKey][fieldKey] =
        typeof val === 'string' && val.trim().length > 0 ? val.trim() : defaultText
    }
  }

  return result
}
