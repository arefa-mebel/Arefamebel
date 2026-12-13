# Aplikasi ERP, E-Commerce & Keuangan Usaha Kayu Galam & Mebel

Aplikasi web & PWA (Progressive Web App) siap hosting di **GitHub Pages** dengan **Google Drive** sebagai database cloud dan **IndexedDB** untuk penyimpanan lokal offline-first.

## Struktur File
1. `index.html` — Aplikasi utama (Katalog Pembeli, Keranjang IndexedDB, Checkout COD Maps + Hitung Ongkir Otomatis, Transfer, QRIS, Cash, Dashboard Admin, Akunting, Operator, Staf/Supir/Tukang, 10 Tema Mewah, Kuitansi Canvas Bertanda Tangan, Analisis AI, & Cetak PDF).
2. `config.js` — **Satu-satunya file konfigurasi** untuk mengubah URL Database Google Drive, Gemini AI API Key, WhatsApp Gateway API, dan profil default usaha.
3. `Code.gs` — Kode backend Google Apps Script untuk menyimpan database JSON dan file gambar kuitansi PNG ke Google Drive.
4. `manifest.json` & `sw.js` — Konfigurasi PWA & Service Worker agar aplikasi dapat diinstal di HP Android/iOS dan berjalan cepat secara offline.

## Cara Setup Cepat (5 Menit)
1. **Setup Google Drive Backend (`Code.gs`):**
   - Buka [script.google.com](https://script.google.com) -> Buat Proyek Baru -> Tempel seluruh isi `Code.gs`.
   - Klik **Terapkan (Deploy)** -> **Deployment Baru** -> Pilih jenis **Aplikasi Web**.
   - Jalankan sebagai: **Saya (Me)** | Yang memiliki akses: **Siapa saja (Anyone)**.
   - Salin **URL Web App** lalu tempel ke `gasWebAppUrl` di dalam `config.js`.
2. **Hosting Gratis di GitHub Pages:**
   - Buat repository baru di GitHub, unggah `index.html`, `config.js`, `manifest.json`, dan `sw.js`.
   - Buka **Settings -> Pages -> Branch: main -> Save**. Aplikasi langsung online!
3. **Akun Login Bawaan:**
   - **Super Admin:** `admin` / `admin123`
   - **Akunting:** `akunting` / `123456`
   - **Operator:** `operator` / `123456`
   - **Staf / Supir:** `supir1` / `123456`
