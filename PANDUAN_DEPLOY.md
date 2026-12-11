# Panduan Deploy & Instalasi Sistem Arefa Mebel

## 1. Struktur File Paket ZIP
- `index.html` — Antarmuka utama Website Shop & Sistem ERP Arefa Mebel (responsif Desktop & HP).
- `app.js` — Logika aplikasi lengkap (IndexedDB offline-first, sinkronisasi Google Sheets, POS, BRILink, Absensi/Gaji, ID Card, Audit Bisnis, Live Score).
- `config.js` — File konfigurasi terpisah berisi URL Web App Google Apps Script & API WhatsApp.
- `sw.js` — Service Worker untuk mode PWA (install ke layar utama HP/Laptop) dan mode Offline.
- `manifest.json` — Konfigurasi ikon & tampilan aplikasi PWA.
- `Code.gs` — Skrip backend Google Apps Script untuk database Google Sheets.

## 2. Langkah Setup Google Apps Script (`Code.gs`)
1. Buka **Google Drive** Anda dan buat satu file **Google Sheets** baru (beri nama misalnya: `Database Arefa Mebel`).
2. Di dalam Google Sheets, klik menu **Ekstensi (Extensions) > Apps Script**.
3. Hapus seluruh kode bawaan di editor Apps Script, lalu salin dan tempel seluruh isi file `Code.gs`.
4. Klik ikon **Simpan (Save)** (`Ctrl + S`).
5. Klik tombol **Terapkan (Deploy) > Kelola deployment (Manage deployments)** (atau **Deployment baru / New deployment**).
6. Pilih jenis **Aplikasi Web (Web App)**:
   - **Jalankan sebagai (Execute as):** `Saya (Me)`
   - **Yang memiliki akses (Who has access):** `Siapa saja (Anyone)`
7. Klik **Terapkan (Deploy)** dan salin URL Web App yang muncul.
8. Pastikan URL tersebut sudah terpasang di dalam file `config.js` pada bagian `GAS_WEB_APP_URL`.

## 3. Langkah Upload & Hosting di GitHub Pages
1. Login ke akun **GitHub** Anda dan buat repositori baru (contoh: `arefa-mebel`).
2. Unggah (upload) file `index.html`, `app.js`, `config.js`, `sw.js`, dan `manifest.json` ke cabang `main` repositori tersebut.
3. Masuk ke menu **Settings > Pages** di repositori GitHub.
4. Pada bagian **Build and deployment > Branch**, pilih `main` dan folder `/ (root)`, lalu klik **Save**.
5. Tunggu 1–2 menit hingga alamat website GitHub Pages aktif dan siap digunakan.

## 4. Akses Login Awal
- **Username:** `owner`
- **Password:** `12345`
- Setelah masuk sebagai **Owner**, buka menu **Pengaturan & Akun** untuk melengkapi identitas usaha, titik koordinat Google Maps, upload barcode pembayaran (QRIS), nomor WhatsApp Akunting, serta membuat akun **Akunting**, **Staf**, dan **Suplayer**.
