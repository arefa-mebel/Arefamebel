// ============================================================================
// KONFIGURASI TERPISAH - AREFA MEBEL (config.js)
// Ubah URL Google Apps Script atau Gateway API WhatsApp di sini tanpa mengubah kode inti.
// ============================================================================

window.AREFA_CONFIG = {
  // URL Web App Google Apps Script
  GAS_WEB_APP_URL: "https://script.google.com/macros/s/AKfycbwYdhWFiCYwy-vX8xFvJdk4gwaH-ARk0o2W8W1HVn3j36SsBph3H1cbJzUNeDs33HttFA/exec",

  // Konfigurasi Gateway WhatsApp Otomatis (Opsional - jika kosong otomatis menggunakan wa.me)
  // Contoh provider: "fonnte", "wablas", atau "custom"
  WA_API_PROVIDER: "fonnte",
  WA_API_URL: "",      // Contoh: "https://api.fonnte.com/send"
  WA_API_TOKEN: "",    // Token API Gateway WhatsApp Anda

  // Akun Default Owner
  DEFAULT_OWNER: {
    id: "USR-OWNER",
    username: "owner",
    password: "12345",
    name: "Owner Arefa Mebel",
    role: "Owner",
    phone: "081234567890",
    avatar: "",
    banner: "",
    permissions: [
      "dashboard", "shop_admin", "pos_kasir", "brilink", "stok",
      "keuangan_rutin", "hutang", "absensi_gaji", "nasabah",
      "scan_validasi", "laporan_audit", "pesan", "pengaturan"
    ]
  },

  // Pengaturan Sinkronisasi & Versi
  APP_VERSION: "1.0.0",
  SYNC_INTERVAL_MS: 45000
};
