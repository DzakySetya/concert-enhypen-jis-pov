# Simulasi POV Kursi Konser ENHYPEN 'BLOOD SAGA' — Jakarta International Stadium (JIS)

Aplikasi web simulasi sudut pandang kursi (*Point of View* / POV) berbasis 3D untuk konser **ENHYPEN WORLD TOUR 'BLOOD SAGA' di Jakarta International Stadium (JIS)** pada **23 Januari 2027**. Aplikasi ini dirancang untuk membantu calon penonton memperkirakan jarak pandang, sudut menghadap ke panggung utama maupun *extended stage*, ketinggian tribun, serta potensi halangan pandangan secara interaktif langsung melalui browser.

**Demo Production (Vercel):** https://jis-enhypen-pov.vercel.app  

---

## Fitur Utama

- **Simulasi POV 3D & Denah Stadion (360 Derajat)**  
  Beralih antara mode kamera pandangan langsung dari kursi (`POV dari Kursiku`) dengan kontrol menoleh 360 derajat dan mode tinjauan keseluruhan stadion (`Denah 3D Stadion`).
- **Pemetaan 9 Kategori Tiket & 32 Sektor JIS**  
  Mencakup seluruh kategori area konser (`VIP A & B`, `CAT 1`, `CAT 2A & 2B`, `CAT 2C`, `CAT 3`, `CAT 4`, `CAT 5`, `CAT 6A & 6B`, dan `CAT 7A & 7B`) pada lantai lapangan (*standing* dan *floor seating*) serta tribun 3 tingkat (Tier 1, Tier 2, dan Tier 3) beserta minimap 2D interaktif.
- **Kalibrasi Tinggi Badan, Postur, & Kerumunan Realistis**  
  Mendukung penyesuaian tinggi badan pengguna (`145–195 cm`), pilihan postur duduk/berdiri, kondisi penonton depan, serta variasi alami tinggi badan penonton sekitar (`150–178 cm`) dan warna pakaian agar estimasi garis pandang lebih mendekati situasi lapangan.
- **Simulasi Lensa Kamera Ponsel & Jarak Real-Time**  
  Preset zoom dari `Mata Normal (28mm)` hingga zoom ponsel (`0.6x`, `1x`, `2x`, `3x`, `5x`, dan `10x`) disertai kalkulasi jarak ke Main Stage, Extended Stage, Layar LED Utama, dan elevasi kursi.
- **Deteksi Potensi Halangan Pandangan & Panduan Hari-H**  
  Mengevaluasi garis pandang terhadap 4 titik Delay Tower, struktur FOH (*Front of House*), sudut samping ekstrem, informasi atap *retractable* JIS, serta rute akses menuju stadion (TransJakarta, KRL, ramp, dan gate).
- **Mode Euforia Konser & Audio Stadion Prosedural**  
  Animasi 4 fase pertunjukan (`Opening`, `Chorus Pyro`, `Fan Project`, dan `Encore`) lengkap dengan efek tata cahaya, laser panggung, semburan api pyro, kembang api, konfeti, gelombang lightstick (ENGENE Bong), serta sintesis suara kerumunan stadion melalui Web Audio API tanpa aset audio eksternal.
- **Ringan Tanpa Aset Eksternal & Ekspor Snapshot**  
  Seluruh model panggung, kursi tribun, kursi lipat lantai, penonton 3D, tekstur LED, dan audio disusun secara prosedural dengan `InstancedMesh` dan Canvas texture, disertai mode hemat grafis serta tombol simpan tangkapan POV ke berkas PNG.

---

## Teknologi yang Digunakan

- **TypeScript 5.8** (`strict` mode)
- **Three.js 0.174** (WebGL rendering, `OrbitControls`, `InstancedMesh`, geometri & tekstur prosedural)
- **Vite 6.2** (development server dan production bundler)
- **Web Audio API** (sintesis audio suasana konser secara real-time di sisi klien)
- **Node.js Native Type Stripping + `node:assert/strict`** (eksekusi unit test tanpa dependensi test runner tambahan)

---

## Struktur Proyek

```text
concert-enhypen-jis-pov/
├── index.html                  # Struktur antarmuka & kontrol HUD aplikasi
├── package.json                # Konfigurasi dependensi dan skrip npm
├── tsconfig.json               # Konfigurasi compiler TypeScript
├── vite.config.ts              # Konfigurasi chunking dan build Vite
├── .vercelignore               # Daftar file/folder yang dikecualikan saat CLI deploy
├── src/
│   ├── main.ts                 # Kontroler UI, event listener, dan sinkronisasi state
│   ├── scene3d.ts              # Engine stadion JIS 3D, kamera POV, kerumunan, & mode euforia
│   ├── proceduralAssets.ts     # Pembentuk geometri kursi, penonton 3D, dan tekstur Canvas
│   ├── stadiumData.ts          # Data dimensi JIS, 9 kategori tiket, 32 sektor, & posisi kursi
│   ├── concertGuide.ts         # Kalkulasi jarak, evaluasi halangan pandang, & panduan Hari-H
│   ├── concertAudio.ts         # Engine Web Audio API untuk ambience stadion
│   ├── minimap.ts              # Peta seatplan SVG 2D interaktif dengan kerucut arah pandang
│   └── style.css               # Tata letak responsif dan styling antarmuka
└── tests/
    └── seatplan.test.ts        # Unit test harga, kompas, elevasi 3 tier, dan cek halangan
```

---

## Menjalankan Proyek Secara Lokal

### Prasyarat
- Node.js (v22.6+ direkomendasikan; mendukung `--experimental-strip-types` untuk eksekusi tes TypeScript)
- npm

### Instalasi dan Perintah

```bash
# 1. Clone repository
git clone https://github.com/DzakySetya/concert-enhypen-jis-pov.git
cd concert-enhypen-jis-pov

# 2. Pasang dependensi
npm ci

# 3. Jalankan server pengembangan lokal (http://localhost:5174)
npm run dev

# 4. Jalankan unit test geometri & seatplan
npm test

# 5. Lakukan type-check dan build production ke folder dist/
npm run build

# 6. Pratinjau hasil build production
npm run preview
```

---

## Transparansi Pengembangan AI & Fokus Teknologi

Secara terbuka, seluruh perancangan arsitektur, penulisan kode sumber, penyusunan geometri dan tekstur prosedural 3D, pengujian otomatis, penyusunan dokumentasi, hingga proses deployment proyek ini dikembangkan bersama **Google Gemini** dengan model **Gemini 4 Neon** dan **Gemini 4 Hydrogen** dalam alur kerja *agentic coding*.

Repository ini merupakan bagian dari fokus pribadi saya (**DzakySetya**) di bidang **Teknologi Informasi (IT)**—mencakup pengembangan website modern, visualisasi antarmuka interaktif berbasis web, serta proyek-proyek perangkat lunak lainnya—dengan mengandalkan ekosistem model **Google Gemini secara penuh** (*full Google Gemini workflow*) mulai dari tahap eksplorasi konsep, arsitektur sistem, implementasi teknis, validasi otomatis, hingga rilis ke lingkungan produksi.

---

## Catatan Penafian (Disclaimer)

Visualisasi stadion, posisi kursi, ketinggian, serta panduan rute di dalam simulator ini merupakan pendekatan matematis berbasis denah konser publik dan perkiraan dimensi arsitektur Jakarta International Stadium untuk membantu gambaran calon penonton. Tata letak panggung, nomor antrean/kursi final, serta ketentuan teknis di lapangan sepenuhnya mengikuti pengumuman resmi promotor acara.
