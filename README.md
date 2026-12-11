# Simulasi POV Kursi JIS — ENHYPEN 'BLOOD SAGA'

Simulator 3D berbasis browser buat ngecek perkiraan sudut pandang dari tiap kursi di Jakarta International Stadium (JIS) untuk konser **ENHYPEN WORLD TOUR 'BLOOD SAGA'** (23 Januari 2027). Dibuat supaya calon penonton punya gambaran kasar soal jarak ke panggung, ketinggian tribun, sampai potensi ketutupan FOH atau delay tower sebelum pilih *section*.

**Live Demo:** https://jis-enhypen-pov.vercel.app
<img width="1278" height="668" alt="image" src="https://github.com/user-attachments/assets/58e3acfc-91e0-4f53-93c7-716f9d695e50" />


## Fitur yang Bisa Dicoba

- **POV Kursi 360° & Denah 3D Stadion:** Pindah bebas antara pandangan langsung dari kursi yang dipilih (*POV dari Kursiku*) atau tampilan *bird's-eye* stadion secara utuh.
- **9 Kategori Tiket, 32 Sektor JIS:** Mencakup area *floor* (*standing* & *seating* dari VIP A/B sampai CAT 7A/7B) serta tribun Tier 1–3, lengkap dengan minimap SVG 2D buat pindah sektor cepat.
- **Kalibrasi Tinggi Badan & Crowd:** Bisa atur tinggi badan sendiri (145–195 cm), posisi duduk/berdiri, dan simulasi kerumunan penonton di depan (tinggi acak 150–178 cm) biar estimasi garis pandangnya lebih masuk akal.
- **Simulasi Zoom Kamera HP:** Bandingkan pandangan mata normal (28mm) dengan zoom kamera HP (`0.6x`, `1x`, `2x`, `3x`, `5x`, `10x`), plus hitungan jarak *real-time* ke Main Stage, Extended Stage, layar LED, dan elevasi kursi.
- **Cek Halangan Pandangan & Info Hari-H:** Evaluasi cepat kalau kursi berpotensi terhalang 4 Delay Tower, FOH, atau sudut samping terlalu ekstrem. Ada juga info atap *retractable* JIS dan akses TransJakarta, KRL, ramp, hingga gate.
- **Mode Konser & Audio Stadion:** 4 fase pertunjukan (*Opening*, *Chorus Pyro*, *Fan Project*, *Encore*) lengkap dengan lighting, laser, efek pyro, kembang api, konfeti, gelombang ENGENE Bong, dan *ambience* suara kerumunan via Web Audio API.
- **Full Prosedural & Export PNG:** Semua objek 3D, tekstur layar LED, sampai audio di-*generate* langsung lewat kode (`InstancedMesh` & Canvas texture) tanpa aset eksternal berat. Tersedia mode hemat grafis dan tombol simpan hasil POV ke file PNG.

## Tech Stack

- **TypeScript 5.8** (strict mode) & **Vite 6.2**
- **Three.js 0.174** (WebGL, `OrbitControls`, `InstancedMesh`, geometri & tekstur prosedural)
- **Web Audio API** (sintesis *ambience* konser langsung di browser)
- **Node.js Native Test/Assert** (`--experimental-strip-types` + `node:assert/strict`, tanpa *test runner* tambahan)

## Menjalankan di Lokal

Pastikan sudah install **Node.js v22.6+** dan **npm** (dibutuhkan buat menjalankan unit test TypeScript secara native).

```bash
git clone [https://github.com/DzakySetya/concert-enhypen-jis-pov.git](https://github.com/DzakySetya/concert-enhypen-jis-pov.git)
cd concert-enhypen-jis-pov

npm ci
npm run dev       # Jalankan lokal di http://localhost:5174
npm test          # Jalankan unit test geometri & seatplan
npm run build     # Type-check + build production ke dist/
npm run preview   # Cek hasil build production
```

## Struktur Folder

```text
concert-enhypen-jis-pov/
├── index.html                  # Struktur antarmuka & kontrol HUD
├── package.json                # Dependensi & skrip npm
├── tsconfig.json               # Konfigurasi TypeScript
├── vite.config.ts              # Konfigurasi build & chunking Vite
├── .vercelignore               # Daftar file/folder yang diabaikan saat deploy CLI
├── src/
│   ├── main.ts                 # Kontrol UI, event listener, & state
│   ├── scene3d.ts              # Engine 3D JIS, kamera POV, crowd, & mode konser
│   ├── proceduralAssets.ts     # Generator geometri kursi, penonton, & tekstur Canvas
│   ├── stadiumData.ts          # Data dimensi JIS, 9 kategori tiket, & 32 sektor
│   ├── concertGuide.ts         # Hitungan jarak, cek halangan, & panduan Hari-H
│   ├── concertAudio.ts         # Sintesis audio kerumunan via Web Audio API
│   ├── minimap.ts              # Seatplan SVG 2D interaktif
│   └── style.css               # Styling & layout responsif
└── tests/
    └── seatplan.test.ts        # Unit test harga, kompas, elevasi tier, & cek halangan
```

## Catatan Pengembangan

Proyek ini saya bangun dengan alur *agentic coding* menggunakan ekosistem **Google Gemini** (Gemini 4 Neon & Gemini 4 Hydrogen). Mulai dari desain arsitektur, kode prosedural 3D, unit test, sampai deployment ke Vercel. Hal merupakan bagian dari eksplorasi pribadi saya di pembuatan web modern dan visualisasi interaktif dengan basis *full Google Gemini workflow*.

## Disclaimer

Dimensi stadion, posisi kursi, elevasi, dan info rute di simulator ini adalah perkiraan matematis dari denah publik dan data arsitektur JIS, jadi fungsinya cuma sebagai gambaran awal. Layout panggung final, nomor kursi/antrean, dan aturan teknis hari-H tetap mengacu ke pengumuman resmi promotor.
