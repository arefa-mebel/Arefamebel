# Sistem Informasi Manajemen & Website Shop — Arefa Mebel (PWA + Offline Auto-Sync)

Paket aplikasi **Progressive Web App (PWA)** lengkap dengan penyimpanan **Offline-First (IndexedDB)** dan **Sinkronisasi Otomatis Setiap Tindakan** ke Google Sheets/Drive.

## Isi Paket ZIP
1. `index.html` — Aplikasi utama (PWA Installable, Website Shop Publik, Katalog Mebel & Galam, Share Produk ke Status WA/FB, Live Score Bola Eropa & Indonesia, Dashboard Keuangan Real-Time, RBAC Owner, Operasional Akunting, Stok & Alert WA, Absensi & Gaji, Piutang & Tagih WA, Printer Thermal Bluetooth ESC/POS, Cetak Kop Dokumen Resmi, & Pesan Internal).
2. `manifest.json` & `icon.svg` — Konfigurasi PWA agar aplikasi dapat diinstal langsung ke layar utama Android, iOS, maupun Desktop.
3. `sw.js` — Service Worker untuk caching aset sehingga aplikasi terbuka 100% tanpa koneksi internet.
4. `config.js` — File konfigurasi terpisah untuk URL Web App Google Apps Script (`GAS_WEB_APP_URL`), pengaturan `AUTO_SYNC`, dan token API WhatsApp otomatis.
5. `Code.gs` — Skrip backend Google Apps Script untuk menyimpan database ke Google Sheets & Google Drive dengan proteksi timestamp konflik.

## Cara Kerja Offline & Auto-Sync Setiap Tindakan
- **Tanpa Sinyal / Offline:** Semua input stok, transaksi harian, absensi, pesanan, maupun foto produk langsung tersimpan ke database internal perangkat (IndexedDB) dalam 0 milidetik dan ditandai sebagai antrean sinkronisasi (`Offline • Antre Sync`).
- **Auto-Sync Otomatis:** Setiap kali Anda menekan tombol simpan/ubah data saat online—atau seketika saat sinyal internet kembali aktif—sistem otomatis mengirimkan perubahan ke Google Sheets tanpa perlu klik manual.

## Langkah Hosting di GitHub Pages & Koneksi Database
1. Buat repositori baru di GitHub (misalnya `arefa-mebel`).
2. Ekstrak file ZIP ini dan upload **semua file** (`index.html`, `manifest.json`, `sw.js`, `icon.svg`, `config.js`, `README.md`) ke repositori tersebut.
3. Buka **Google Drive** -> buat **Google Spreadsheet** baru -> buka menu **Ekstensi -> Apps Script** -> tempel isi file `Code.gs` -> klik **Terapkan (Deploy) -> Deployment Baru -> Aplikasi Web** (Akses: *Siapa saja / Anyone*).
4. Salin **URL Web App** yang muncul, lalu tempel ke dalam file `config.js` pada bagian `GAS_WEB_APP_URL`.
5. Aktifkan **Settings -> Pages** di repositori GitHub Anda, lalu buka URL-nya di Chrome/Safari dan tekan **Install App** / **Tambahkan ke Layar Utama**.

## Akun Login Default
- **Owner**: username `owner` | PIN `123456`
- **Akunting**: username `akunting` | PIN `123456`
