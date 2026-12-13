/**
 * ============================================================================
 * PUSAT KONFIGURASI SISTEM (config.js)
 * Aplikasi ERP, E-Commerce & Keuangan Usaha Kayu Galam & Mebel
 * Developer: by : ahmad fd
 * ============================================================================
 * Cukup ubah nilai di file ini tanpa perlu menyentuh kode inti aplikasi.
 */

const APP_CONFIG = {
  // 1. IDENTITAS DEFAULT USAHA (Dapat diubah juga lewat Dashboard Admin)
  defaultCompany: {
    name: "UD. GALAM JAYA & MEBEL KAYU",
    tagline: "Pusat Kayu Galam, Pintu, Jendela, Lemari & Brugak / Gazebo Berkualitas",
    address: "Jl. Raya Utama No. 88, Kec. Pringgarata, Lombok Tengah, NTB",
    licenseNumber: "NIB: 1804220016539 / SIUP-KAYU-2026",
    whatsapp: "6287780082550",
    bankName: "Bank BRI",
    bankAccount: "1234-01-009876-53-2",
    bankHolder: "UD. GALAM JAYA",
    qrisImageUrl: "https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=00020101021126570011ID.DANA.WWW011893600915300000000002090000000005204599953033605802ID5915UD_GALAM_JAYA6014LOMBOK_TENGAH6304ABCD",
    storeLat: -8.6186,   // Koordinat Toko/Gudang Utama (Untuk hitung jarak COD otomatis)
    storeLng: 116.2694,
    logoUrl: "",         // Kosongkan untuk ikon kayu default, atau isi URL gambar/Base64
    activeTheme: "theme-royal-teak" // Pilihan dari 10 tema tersedia
  },

  // 2. KONFIGURASI DATABASE GOOGLE (Google Apps Script Web App URL + Google Drive)
  database: {
    // Tempel URL Web App hasil deploy dari file Code.gs di sini:
    gasWebAppUrl: "https://script.google.com/macros/s/AKfycbwYdhWFiCYwy-vX8xFvJdk4gwaH-ARk0o2W8W1HVn3j36SsBph3H1cbJzUNeDs33HttFA/exec",
    // ID Folder Google Drive untuk menyimpan gambar produk & kuitansi PNG bertanda tangan:
    driveFolderId: "1MwMqrLopwtvusWZb6CAfxyCMj38ayH-J?hl=ID",
    // Mode sinkronisasi otomatis ke cloud (detik), 0 = manual/event-based
    autoSyncIntervalSec: 60
  },

  // 3. KONFIGURASI AI ANALISIS PORTOFOLIO & REKOMENDASI EKSPANSI
  ai: {
    // Masukkan Gemini API Key dari Google AI Studio (aistudio.google.com)
    // Jika kosong, aplikasi otomatis menggunakan mesin Analisis Statistik Lokal cerdas
    geminiApiKey: "MASUKKAN_GEMINI_API_KEY_ANDA_DI_SINI",
    model: "gemini-2.5-flash"
  },

  // 4. KONFIGURASI WHATSAPP GATEWAY (Kirim Teks + Gambar Kuitansi Bertanda Tangan)
  whatsappApi: {
    // Pilihan provider: 'fonnte' | 'wablas' | 'waha' | 'wablink' | 'wa_me_fallback'
    // Rekomendasi Gratis / Freemium Terbaik:
    // - 'fonnte' (Paket gratis tersedia, mendukung parameter 'url' atau 'file' untuk kirim gambar kuitansi)
    // - 'waha' (WhatsApp HTTP API Self-Hosted 100% Gratis via Docker/Termux/VPS)
    // - 'wa_me_fallback' (100% Gratis tanpa API Key, membuka WA Web/App + download otomatis gambar kuitansi)
    provider: "fonnte",
    endpoint: "https://api.fonnte.com/send",
    token: "MASUKKAN_TOKEN_API_WA_ANDA_DI_SINI",
    // Template pesan WA otomatis saat kuitansi dikirim
    receiptMessageTemplate:
      "Halo *{{nama_pelanggan}}*,\n\n" +
      "Terima kasih telah berbelanja di *{{nama_usaha}}*.\n" +
      "Berikut rincian transaksi Anda:\n" +
      "• No. Kuitansi: *{{no_invoice}}*\n" +
      "• Tanggal: {{tanggal}}\n" +
      "• Total Tagihan: *{{total}}*\n" +
      "• Status Pembayaran: *{{status_bayar}}*\n" +
      "• Metode: {{metode}}\n\n" +
      "Terlampir adalah *Kuitansi Digital Resmi* yang telah ditandatangani oleh bagian Akunting kami.\n" +
      "Salam hangat,\n*{{nama_usaha}}*"
  },

  // 5. KONFIGURASI GOOGLE MAPS & ONGKIR COD OTOMATIS
  maps: {
    // Opsional: Google Maps JavaScript API Key (Jika kosong, menggunakan Leaflet + OpenStreetMap + OSRM Gratis tanpa kartu kredit!)
    googleMapsApiKey: "",
    // Default tarif ongkir per KM jika belum diset di Akunting
    defaultRatePerKm: 5000,
    defaultMinFee: 15000,
    freeShippingKm: 2
  }
};
