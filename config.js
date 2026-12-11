/**
 * KONFIGURASI TERPISAH SISTEM AREFA MEBEL (PWA & OFFLINE AUTO-SYNC)
 * Ubah pengaturan Database (Google Apps Script) dan API WhatsApp di file ini
 * tanpa perlu mengedit kode utama di index.html.
 */
window.AREFA_CONFIG = {
  // 1. URL Web App Google Apps Script (Setelah Deploy di script.google.com)
  // Biarkan kosong "" jika ingin menjalankan dalam mode Offline/Lokal terlebih dahulu
  GAS_WEB_APP_URL: "https://script.google.com/macros/s/AKfycbwYdhWFiCYwy-vX8xFvJdk4gwaH-ARk0o2W8W1HVn3j36SsBph3H1cbJzUNeDs33HttFA/exec",

  // 2. Pengaturan Sinkronisasi Otomatis & Offline-First
  AUTO_SYNC: {
    ENABLED: true,
    // Sinkronisasi otomatis langsung setiap ada tindakan/perubahan data
    SYNC_ON_EVERY_ACTION: true,
    // Interval pengecekan antrean offline & tarik pembaruan cloud (dalam milidetik)
    HEARTBEAT_INTERVAL_MS: 25000,
    // Coba ulang otomatis jika koneksi terputus
    RETRY_DELAY_MS: 5000
  },

  // 3. Konfigurasi API WhatsApp Otomatis (Contoh: Fonnte / Wablas / Gateway WA)
  WHATSAPP_API: {
    ENABLED: false, // Ubah ke true jika sudah mengisi TOKEN API WA otomatis
    ENDPOINT: "https://api.fonnte.com/send",
    TOKEN: "ISI_TOKEN_API_WHATSAPP_ANDA_DI_SINI",
    // Jika ENABLED = false atau API gagal, sistem otomatis membuka link wa.me sebagai cadangan
    FALLBACK_TO_WA_ME: true
  },

  // 4. Konfigurasi Menu Live Score Bola (Eropa & Indonesia)
  SPORTS_API: {
    AUTO_REFRESH_SECONDS: 60,
    LEAGUES: [
      { code: "idn.1", name: "Liga 1 Indonesia", region: "Indonesia" },
      { code: "eng.1", name: "Premier League", region: "Eropa" },
      { code: "esp.1", name: "La Liga Spanyol", region: "Eropa" },
      { code: "ita.1", name: "Serie A Italia", region: "Eropa" },
      { code: "uefa.champions", name: "UEFA Champions League", region: "Eropa" }
    ]
  },

  // 5. Pengaturan Bawaan Sistem
  SYSTEM: {
    APP_NAME: "Arefa Mebel",
    CURRENCY: "IDR"
  }
};
