# GeoSentiment Analyzer

Bahasa Indonesia | [English](README.en.md)

Aplikasi web yang membaca ulasan sebuah tempat di Google Maps, menilai sentimennya, lalu merangkum hal yang paling sering dipuji dan dikeluhkan.

![Contoh hasil analisis: kesimpulan, pembagian sentimen, dan kata kunci](docs/demo.png)

**Coba langsung:** buka [location-sentiment-analyzer.vercel.app](https://location-sentiment-analyzer.vercel.app), lalu pilih **Lihat contoh analisis**. Demo ini jalan tanpa backend. Ulasannya karangan, tetapi sentimen, kata kunci, dan terjemahannya keluaran asli model.

## Fitur

- **Pengambilan ulasan:** Playwright membaca hingga 100 ulasan dari halaman Google Maps, dengan kemajuan yang tampil langsung.
- **Sentimen dua jalur:** IndoBERT untuk ulasan berbahasa Indonesia, XLM-R untuk bahasa lain.
- **Pujian dan keluhan sebagai frasa:** "pelayanan lambat" dan "kopi enak", bukan kata lepas "pelayanan" dan "kopi".
- **Stabilo di isi ulasan:** frasa pujian ditandai hijau dan keluhan oranye, jadi alasan di balik kesimpulan terlihat.
- **Kata kunci dengan negasi:** "gak ramah" dihitung sebagai `tidak ramah`, bukan `ramah`.
- **Konflik rating:** menandai ulasan bintang tinggi yang isinya negatif, dan sebaliknya.
- **Terjemahan lokal:** ulasan pilihan diterjemahkan ke bahasa Inggris tanpa API berbayar.
- **Pencarian tempat:** memakai Google Places bila kuncinya diisi; jika tidak, Photon/OpenStreetMap.
- **Dua bahasa:** antarmuka Indonesia, bisa diganti ke Inggris.
- **Ekspor CSV** yang aman dibuka di Excel.

## Teknologi

| Bagian | Teknologi |
| --- | --- |
| Backend | Python 3.11, FastAPI, SSE |
| Pengambilan data | Playwright (Chromium) |
| Model | PyTorch, Transformers |
| Frontend | React, TypeScript, Vite, Tailwind CSS |

## Menjalankan di komputer sendiri

Yang dibutuhkan: Windows 10/11, Node.js 20 atau lebih baru, [uv](https://docs.astral.sh/uv/), dan ruang kosong untuk model (sekitar 3,3 GB).

**1. Ambil kodenya**

```powershell
git clone https://github.com/LaboNapitupulu/location-sentiment_analyzer.git
cd location-sentiment_analyzer
```

**2. Pasang backend**

```powershell
$env:UV_CACHE_DIR = "$PWD\.uv-cache"
$env:UV_PYTHON_INSTALL_DIR = "$PWD\.uv-python"
uv python install 3.11.9
uv venv backend\.venv --python 3.11.9
uv pip install --python backend\.venv\Scripts\python.exe -r backend\requirements.txt
backend\.venv\Scripts\python.exe -m playwright install chromium
Copy-Item .env.example .env
```

**3. Unduh model (sekali saja)**

```powershell
cd backend
.\.venv\Scripts\python.exe download_models.py
```

Langkah ini boleh dilewati, tetapi analisis pertama akan menunggu unduhan selesai dan menahan pengunjung lain.

**4. Jalankan backend** (masih di folder `backend`)

```powershell
.\.venv\Scripts\python.exe main.py
```

**5. Jalankan frontend** di terminal baru, dari folder utama proyek

```powershell
cd frontend
npm install
npm run dev
```

Buka `http://localhost:5173`, lalu cari tempat atau tempel tautan Google Maps.

## Hanya lima ulasan yang terbaca?

Tanpa sesi Google yang login, Google Maps hanya menampilkan sekitar lima ulasan per tempat. Aplikasi tetap menganalisisnya dan memberi peringatan, tetapi jumlah itu terlalu sedikit untuk mewakili sebuah tempat.

Untuk membaca lebih banyak, buat profil peramban lokal. Sebaiknya pakai akun Google terpisah, bukan akun pribadi:

```powershell
cd backend
.\.venv\Scripts\python.exe google_maps_session.py
```

Login di jendela yang terbuka, pastikan ulasan terlihat, lalu tekan Enter di terminal. Setelah itu isi `PLAYWRIGHT_USER_DATA_DIR=.browser-profile` di berkas `.env`.

## Struktur proyek

```text
backend/
  main.py               API dan alur analisis
  config.py             pengaturan dan versi model
  download_models.py    unduh semua model di awal
  google_maps_session.py  buat sesi Google Maps lokal
  services/             scraper, model, kata kunci, terjemahan, pencarian tempat
  scripts/              pembuat data demo dan pemeriksaan langsung
  tests/
frontend/src/
  App.tsx               alur utama halaman
  components/           bagian tampilan
  demo/analysis.json    data demo hasil scripts/build_demo.py
  i18n.ts               teks antarmuka Indonesia dan Inggris
  types.ts              bentuk data hasil analisis
```

## Tes

```powershell
cd backend
.\.venv\Scripts\python.exe -m unittest discover -s tests
```

```powershell
cd frontend
npm run lint
npm test
npm run build
```

GitHub Actions menjalankan pemeriksaan yang sama pada setiap pull request dan push ke `main`.

Kalau model atau alur analisis berubah, buat ulang data demo dari folder `backend`:

```powershell
.\.venv\Scripts\python.exe -m scripts.build_demo
```

## Mengukur akurasi model

1. Analisis beberapa tempat yang beragam, lalu tekan **Ekspor CSV** untuk masing-masing.
2. Dari folder `backend`, buat lembar label. Jawaban model sengaja tidak ditampilkan supaya tidak memengaruhi Anda.

   ```powershell
   .\.venv\Scripts\python.exe -m scripts.evaluate prepare "$HOME\Downloads\sentiment_*.csv"
   ```

3. Buka `backend/evaluation/labels.csv` di Excel. Isi kolom `label` dengan `positif`, `netral`, atau `negatif` berdasarkan isi teksnya, lalu simpan tetap sebagai CSV.
4. Hitung hasilnya:

   ```powershell
   .\.venv\Scripts\python.exe -m scripts.evaluate score
   ```

Usahakan minimal 100 ulasan dan 20 per kelas. Hasilnya mencakup akurasi dengan rentang 95%, macro F1, angka per kelas dan per model, serta `mistakes.csv` berisi ulasan yang meleset. Folder `backend/evaluation` tidak ikut masuk ke Git karena berisi ulasan orang sungguhan.

## Deployment

Frontend tayang di Vercel. Backend berjalan di komputer lokal karena memuat model dan Chromium, lalu dibuka lewat ngrok (`ngrok http 8001`). Isi alamat ngrok sebagai `VITE_API_BASE_URL` di Vercel, dan tambahkan alamat frontend ke `CORS_ORIGINS`.

Antrean dan pembatas permintaan disimpan di memori, jadi rancangan ini hanya cocok untuk satu proses backend.

## Batasan

- **Akurasi belum diukur.** Model belum diuji pada kumpulan ulasan berlabel; lihat [cara mengukurnya](#mengukur-akurasi-model). Ulasan netral, sarkastis, dan campuran paling mungkin salah dinilai.
- **Rata-rata bintang hanya dari ulasan yang terbaca,** jadi bisa berbeda dari angka di Google Maps.
- **Terjemahan bisa keliru,** terutama untuk bahasa gaul, dan hanya mencakup ulasan pilihan.
- **Pengambilan ulasan bergantung pada susunan halaman Google** dan bisa berhenti bekerja saat susunannya berubah.

## Penggunaan yang bertanggung jawab

Proyek ini dibuat untuk belajar dan portofolio. Ketentuan layanan Google membatasi akses otomatis ke Google Maps. Baca ketentuannya sebelum memakai scraper, jaga jumlah permintaan tetap kecil, dan pilih Places API resmi untuk kebutuhan produksi. Akun yang dipakai untuk scraping bisa dibatasi Google.

Aplikasi tidak menyimpan hasil analisis, dan nama pengulas disamarkan. Berkas `.env` dan `.browser-profile` tidak ikut masuk ke Git.

## Lisensi

Kode sumber memakai [Lisensi MIT](LICENSE). Model diunduh terpisah dan mengikuti ketentuannya masing-masing; dua dari tiga model tidak mencantumkan lisensi di metadata halamannya, jadi periksa dulu sebelum pemakaian komersial. Data tempat berasal dari © kontributor OpenStreetMap (ODbL) atau Google Places.
