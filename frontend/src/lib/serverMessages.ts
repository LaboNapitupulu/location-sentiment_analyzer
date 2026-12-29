import type { Language } from '../i18n'

// The backend reports its progress and errors in English. Messages missing here
// are shown as they are, so a new one is never lost.
const INDONESIAN: Record<string, string> = {
  'Waiting for an analysis slot...': 'Menunggu giliran analisis…',
  'Preparing the sentiment model...': 'Menyiapkan model sentimen…',
  'The sentiment model could not be loaded. Ensure internet access is available on first use and check the model configuration.':
    'Model sentimen tidak bisa dimuat. Pastikan ada internet saat pertama dipakai, lalu periksa pengaturan modelnya.',
  'The sentiment model is not ready. Check the connection while the model is downloaded, or the SENTIMENT_MODEL_ID setting.':
    'Model sentimen belum siap. Periksa koneksi saat model diunduh, atau pengaturan SENTIMENT_MODEL_ID.',
  'Google Maps did not return any reviews that could be analyzed.': 'Google Maps tidak memberikan ulasan yang bisa dianalisis.',
  'Sentiment analysis failed; fabricated results will not be shown.': 'Analisis sentimen gagal, jadi tidak ada hasil yang ditampilkan.',
  'English translation is temporarily unavailable; original reviews are still shown.':
    'Terjemahan Inggris sedang tidak tersedia. Ulasan aslinya tetap ditampilkan.',
  'Building statistics and keywords...': 'Menyusun ringkasan dan kata kunci…',
  'An internal error occurred while processing the analysis.': 'Terjadi kesalahan di server saat memproses analisis.',
  'Preparing the browser...': 'Menyiapkan peramban…',
  'Opening Google Maps...': 'Membuka Google Maps…',
  'Google Maps is still loading some resources; continuing with the available page...':
    'Google Maps belum selesai dimuat. Analisis dilanjutkan dengan halaman yang ada.',
  'The page is loading slowly; attempting to continue...': 'Halaman lambat dimuat. Analisis tetap dilanjutkan.',
  'The link did not open place details directly; searching by place name...':
    'Tautan tidak langsung membuka tempatnya, jadi tempat dicari lewat namanya.',
  'Selecting the place...': 'Memilih tempat…',
  'Place found. Opening the reviews panel...': 'Tempat ditemukan. Membuka panel ulasan…',
  'Opening the reviews panel...': 'Membuka panel ulasan…',
  'Google Maps is showing a limited view, so only a few reviews are available.':
    'Google Maps menampilkan versi terbatas, jadi hanya sedikit ulasan yang tersedia.',
  'Reviews were sorted from newest to oldest.': 'Ulasan diurutkan dari yang terbaru.',
  'Google Maps redirected to a host that is not allowed.': 'Google Maps mengalihkan ke alamat yang tidak diizinkan.',
  'No place was found from that link. Make sure it opens a place details page in Google Maps.':
    'Tempat tidak ditemukan dari tautan itu. Pastikan tautannya membuka halaman tempat di Google Maps.',
  'Google Maps is showing a limited view and hiding reviews. Create a local session with google_maps_session.py, sign in once in the browser window, then use PLAYWRIGHT_USER_DATA_DIR=.browser-profile.':
    'Google Maps menampilkan versi terbatas dan menyembunyikan ulasan. Buat sesi lokal dengan google_maps_session.py, login sekali di jendela peramban, lalu isi PLAYWRIGHT_USER_DATA_DIR=.browser-profile.',
  'The reviews panel could not be opened. The place may not have reviews, or the Google Maps interface may have changed.':
    'Panel ulasan tidak bisa dibuka. Tempat ini mungkin belum punya ulasan, atau tampilan Google Maps berubah.',
  'No review text could be read from that place.': 'Tidak ada isi ulasan yang bisa dibaca dari tempat itu.',
  'Scraping timed out. Try again or use a different Google Maps place link.':
    'Pengambilan ulasan terlalu lama. Coba lagi, atau pakai tautan tempat lain.',
  'An error occurred while opening Google Maps. Check the connection and Chromium installation.':
    'Terjadi kesalahan saat membuka Google Maps. Periksa koneksi dan pemasangan Chromium di server.',
  'Paste a Google Maps place link.': 'Tempel tautan tempat dari Google Maps.',
  'The input is too long.': 'Teks yang dimasukkan terlalu panjang.',
  'The Google Maps link must use HTTPS.': 'Tautan Google Maps harus memakai HTTPS.',
  'Links containing credentials are not allowed.': 'Tautan yang berisi nama pengguna atau kata sandi tidak diizinkan.',
  'Only official Google Maps links are allowed.': 'Hanya tautan resmi Google Maps yang diterima.',
  'That goo.gl link is not a Google Maps link.': 'Tautan goo.gl itu bukan tautan Google Maps.',
  'The Google link does not point to Google Maps.': 'Tautan Google itu tidak menuju Google Maps.',
  'The input must be an official Google Maps link, not a place name.': 'Masukkan tautan resmi Google Maps, bukan nama tempat.',
  Airport: 'Bandara',
  Cafe: 'Kafe',
  'Shopping mall': 'Pusat perbelanjaan',
  Restaurant: 'Restoran',
  Hospital: 'Rumah sakit',
  School: 'Sekolah',
  Park: 'Taman',
  'Tourist attraction': 'Tempat wisata',
  University: 'Universitas',
}

const INDONESIAN_PATTERNS: Array<[RegExp, string]> = [
  [/^Analyzing (\d+) reviews with IndoBERT\.\.\.$/, 'Menilai sentimen $1 ulasan…'],
  [/^Translating (\d+) featured reviews into English\.\.\.$/, 'Menerjemahkan $1 ulasan pilihan ke bahasa Inggris…'],
  [/^Collecting reviews \((\d+)\/(\d+)\)\.\.\.$/, 'Mengumpulkan ulasan ($1/$2)…'],
  [/^Scraping complete: (\d+) reviews found\.$/, '$1 ulasan terkumpul.'],
  [
    /^Google Maps limited view: only (\d+) reviews could be read, too few to represent this place\.$/,
    'Google Maps menampilkan versi terbatas. Hanya $1 ulasan yang terbaca, terlalu sedikit untuk mewakili tempat ini.',
  ],
  [/^Only (\d+) reviews were available or could be loaded\.$/, 'Hanya $1 ulasan yang tersedia atau bisa dimuat.'],
]

export function serverText(message: string, language: Language): string {
  if (language === 'en') return message
  const exact = INDONESIAN[message]
  if (exact) return exact
  const match = INDONESIAN_PATTERNS.find(([pattern]) => pattern.test(message))
  return match ? message.replace(match[0], match[1]) : message
}
