# SIMBA MBG

SIMBA MBG adalah prototipe aplikasi web untuk mendukung alur program Makan
Bergizi Gratis: informasi publik, presensi siswa, perhitungan porsi, pencatatan
pengiriman, dan pemantauan oleh sekolah, SPPG, serta BGN. Data akun dan siswa
yang disediakan untuk demo bersifat sintetis.

## Fitur utama

- Halaman publik untuk melihat informasi dan statistik penyaluran.
- Dashboard berdasarkan peran: wali kelas, sekolah, SPPG, dan BGN.
- Pengelolaan data siswa dan status kelayakan penerima.
- Alur presensi kelas dan peninjauan hasil deteksi.
- Perhitungan porsi harian serta pencatatan dan riwayat pengiriman.
- API backend di `/api/v1`.

## Teknologi

- Next.js, React, dan TypeScript untuk aplikasi web.
- PostgreSQL dan Prisma untuk data aplikasi.
- FastAPI dan OpenCV YuNet untuk mendeteksi wajah pada foto presensi.
- Docker Compose untuk menjalankan PostgreSQL dan layanan pendukung.

Deteksi wajah hanya mendeteksi lokasi wajah; sistem **tidak mengenali identitas
siswa**. Pencocokan wajah pada prototipe masih berupa simulasi dan hasil
presensi perlu ditinjau. Jangan gunakan data siswa atau kata sandi pribadi.

## Menjalankan secara lokal

Pastikan Node.js, npm, dan Docker tersedia. Jalankan perintah berikut dari
folder proyek:

```bash
cp .env.example .env
npm install
docker compose up -d postgres cv
npx prisma generate
npx prisma migrate deploy
npm run db:seed
npx tsx --env-file=.env prisma/insert-test-accounts.ts
npm run dev
```

Buka aplikasi di [http://localhost:3000](http://localhost:3000). Halaman masuk
demo tersedia di [http://localhost:3000/masuk](http://localhost:3000/masuk).
Layanan deteksi wajah berjalan di port `8001`.

Pada `.env`, `SEED_PASSWORD` mengatur kata sandi akun seed. Nilai awal dari
`.env.example` adalah `Demo-SIMBA-2026!`. Akun `TEST-*` selalu menggunakan
`TestPass123!`. Jalankan seed dan skrip akun test di atas sebelum login.

## Akun demo

Semua akun berikut menggunakan data sintetis. Akun `TEST-*` dibuat oleh skrip
`prisma/insert-test-accounts.ts`; akun lainnya dibuat oleh `prisma/seed.ts`.

| Peran | Username | Kata sandi | Halaman awal |
|---|---|---|---|
| Publik | `TEST-PUBLIC-001` | `TestPass123!` | `/` |
| Wali kelas | `TEST-WALI-001` | `TestPass123!` | `/wali/beranda` |
| Wali kelas | `WALI-7A-001` | Nilai `SEED_PASSWORD` | `/wali/beranda` |
| Sekolah | `TEST-SCHOOL-001` | `TestPass123!` | `/sekolah/beranda` |
| Sekolah | `SCH-BKT-001` | Nilai `SEED_PASSWORD` | `/sekolah/beranda` |
| SPPG | `TEST-SPPG-001` | `TestPass123!` | `/sppg/beranda` |
| SPPG | `SPPG-BKT-01` | Nilai `SEED_PASSWORD` | `/sppg/beranda` |
| BGN | `TEST-BGN-001` | `TestPass123!` | `/bgn/beranda` |
| BGN | `BGN-DEMO` | Nilai `SEED_PASSWORD` | `/bgn/beranda` |

## Perintah pengembangan

```bash
npm test
npm run typecheck
npm run build
```

Detail menjalankan dan menguji layanan deteksi wajah tersedia di
[`cv-service/README.md`](./cv-service/README.md).
