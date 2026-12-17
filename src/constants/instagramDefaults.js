/**
 * Data contoh fallback ketika Instagram API with Instagram Login belum dihubungkan.
 * Sumber data utama adalah https://graph.instagram.com/v25.0/me dan /me/media?limit=5.
 */

const encodeSvgDataUri = (svg) =>
  `data:image/svg+xml;utf8,${encodeURIComponent(svg.replace(/\s+/g, ' ').trim())}`

const makeSampleSvg = ({ bgStart, bgEnd, accent, tag, title }) =>
  encodeSvgDataUri(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400" width="400" height="400">
      <defs>
        <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${bgStart}"/>
          <stop offset="100%" stop-color="${bgEnd}"/>
        </linearGradient>
      </defs>
      <rect width="400" height="400" fill="url(#g)"/>
      <circle cx="315" cy="90" r="64" fill="${accent}" opacity="0.22"/>
      <circle cx="85" cy="310" r="84" fill="#ffffff" opacity="0.1"/>
      <rect x="28" y="28" width="128" height="30" rx="15" fill="rgba(255,255,255,0.2)"/>
      <text x="92" y="48" text-anchor="middle" font-family="Arial, sans-serif" font-size="12" font-weight="700" fill="#ffffff">${tag}</text>
      <path d="M90 250 C140 165, 220 140, 310 230 L310 278 L90 278 Z" fill="rgba(255,255,255,0.18)"/>
      <circle cx="155" cy="175" r="28" fill="#ffffff" opacity="0.88"/>
      <text x="200" y="328" text-anchor="middle" font-family="Arial, sans-serif" font-size="21" font-weight="700" fill="#ffffff">${title}</text>
      <text x="200" y="356" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" fill="rgba(255,255,255,0.85)">Contoh Lokal • Belum Terhubung IG API</text>
    </svg>
  `)

export const DEFAULT_INSTAGRAM_AVATAR = encodeSvgDataUri(`
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120">
    <defs>
      <linearGradient id="av" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#2d4f3c"/>
        <stop offset="100%" stop-color="#8c4a7e"/>
      </linearGradient>
    </defs>
    <rect width="120" height="120" rx="60" fill="url(#av)"/>
    <path d="M60 28c16 14 22 30 14 44-5 9-14 14-24 14 6-14 5-28-4-40 5-7 9-13 14-18Z" fill="#ffffff" opacity="0.92"/>
    <text x="60" y="102" text-anchor="middle" font-family="Arial, sans-serif" font-size="13" font-weight="700" fill="#ffffff">BELIK AYU</text>
  </svg>
`)

export const DEFAULT_INSTAGRAM_SETTINGS = {
  visible: true,
  username: 'naraksaberdampak.uad2026',
  displayName: 'Naraksa Berdampak UAD 2026',
  profileUrl: 'https://www.instagram.com/naraksaberdampak.uad2026/',
  useCustomProfileLabels: false,
}

export const SAMPLE_INSTAGRAM_POSTS = [
  {
    id: 'sample-1',
    imageUrl: makeSampleSvg({
      bgStart: '#2d4f3c',
      bgEnd: '#467359',
      accent: '#d98e04',
      tag: 'CONTOH 01',
      title: 'Panen Buah & Edukasi Kebun',
    }),
    caption:
      '[Contoh] Kegiatan edukasi petik buah bersama pelajar di Taman Edukasi Belik Ayu.',
    permalink: 'https://www.instagram.com/naraksaberdampak.uad2026/',
    publishedAt: '2026-12-10T08:00:00+07:00',
    mediaType: 'CAROUSEL_ALBUM',
  },
  {
    id: 'sample-2',
    imageUrl: makeSampleSvg({
      bgStart: '#8c4a7e',
      bgEnd: '#633158',
      accent: '#d98e04',
      tag: 'CONTOH 02',
      title: 'Tur Kebun Organik Gunung Kidul',
    }),
    caption:
      '[Contoh] Video singkat suasana pagi di jalur wisata edukasi tanaman produktif.',
    permalink: 'https://www.instagram.com/naraksaberdampak.uad2026/',
    publishedAt: '2026-12-08T10:30:00+07:00',
    mediaType: 'VIDEO',
  },
  {
    id: 'sample-3',
    imageUrl: makeSampleSvg({
      bgStart: '#2d4f3c',
      bgEnd: '#8c4a7e',
      accent: '#ffffff',
      tag: 'CONTOH 03',
      title: 'Olahan Herbal & UMKM Warga',
    }),
    caption:
      '[Contoh] Pendampingan pengemasan produk olahan herbal hasil kebun warga desa.',
    permalink: 'https://www.instagram.com/naraksaberdampak.uad2026/',
    publishedAt: '2026-12-05T14:15:00+07:00',
    mediaType: 'IMAGE',
  },
  {
    id: 'sample-4',
    imageUrl: makeSampleSvg({
      bgStart: '#3d5a47',
      bgEnd: '#262220',
      accent: '#d98e04',
      tag: 'CONTOH 04',
      title: 'Kompos & Pertanian Alami',
    }),
    caption:
      '[Contoh] Praktik pembuatan kompos organik untuk menjaga kesuburan lahan kebun.',
    permalink: 'https://www.instagram.com/naraksaberdampak.uad2026/',
    publishedAt: '2026-12-03T09:00:00+07:00',
    mediaType: 'IMAGE',
  },
  {
    id: 'sample-5',
    imageUrl: makeSampleSvg({
      bgStart: '#8c4a7e',
      bgEnd: '#2d4f3c',
      accent: '#d98e04',
      tag: 'CONTOH 05',
      title: 'Kelas Menanam Pelajar',
    }),
    caption:
      '[Contoh] Rangkaian lokakarya menanam bibit pekarangan bagi pelajar sekitar Belik Ayu.',
    permalink: 'https://www.instagram.com/naraksaberdampak.uad2026/',
    publishedAt: '2026-11-29T11:20:00+07:00',
    mediaType: 'CAROUSEL_ALBUM',
  },
]
