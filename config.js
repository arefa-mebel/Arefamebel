/**
 * Konfigurasi Aplikasi E-Commerce, Kasir, Keuangan & Stok - AREFA MEBEL
 * Developer: by : ahmad fd
 */

const APP_CONFIG = {
  defaultCompany: {
    name: "AREFA MEBEL",
    tagline: "Penjualan Kayu Galam, Pintu, Jendela, Lemari & Brugak / Gazebo",
    address: "Jl. Raya Utama No. 88, Kec. Pringgarata, Lombok Tengah, NTB",
    licenseNumber: "NIB: 1804220016539",
    whatsapp: "6287780082550",
    bankName: "Bank BRI",
    bankAccount: "1234-01-009876-53-2",
    bankHolder: "AREFA MEBEL",
    qrisImageUrl: "",
    storeLat: -8.6186,
    storeLng: 116.2694,
    logoUrl: "",
    activeTheme: "theme-royal-teak",
    receiptValidText: "DOKUMEN SAH & TERVERIFIKASI RESMI OLEH SISTEM AKUNTING",
    receiptInvalidText: "DOKUMEN TIDAK TERDAFTAR / TIDAK VALID PADA SISTEM"
  },
  database: {
    gasWebAppUrl: "https://script.google.com/macros/s/AKfycbwYdhWFiCYwy-vX8xFvJdk4gwaH-ARk0o2W8W1HVn3j36SsBph3H1cbJzUNeDs33HttFA/exec",
    driveFolderId: "1MwMqrLopwtvusWZb6CAfxyCMj38ayH-J",
    autoSyncIntervalSec: 20
  },
  ai: {
    geminiApiKey: "",
    model: "gemini-2.5-flash"
  },
  whatsappApi: {
    provider: "wa_me_fallback",
    endpoint: "",
    token: "",
    receiptMessageTemplate: "Halo *{{nama_pelanggan}}*, berikut kuitansi resmi dari *{{nama_usaha}}*:\nNo. Invoice: *{{no_invoice}}*\nTanggal: {{tanggal}}\nTotal: *{{total}}* ({{status_bayar}})\nCek keaslian: {{link_verifikasi}}"
  },
  maps: {
    defaultRatePerKm: 5000,
    defaultMinFee: 15000,
    freeShippingKm: 2
  }
};

window.APP_CONFIG = APP_CONFIG;
window.CONFIG = APP_CONFIG;
window.GAS_WEB_APP_URL = APP_CONFIG.database.gasWebAppUrl;
window.DRIVE_FOLDER_ID = APP_CONFIG.database.driveFolderId;
