/**
 * Konfigurasi Aplikasi E-Commerce, Kasir, Keuangan & Stok - AREFA MEBEL
 * Developer: by : ahmad fd
 */

const CONFIG = {
  // 1. Koneksi Cloud Google Apps Script & Google Drive
  gasWebAppUrl: "https://script.google.com/macros/s/AKfycbwYdhWFiCYwy-vX8xFvJdk4gwaH-ARk0o2W8W1HVn3j36SsBph3H1cbJzUNeDs33HttFA/exec",
  driveFolderId: "1MwMqrLopwtvusWZb6CAfxyCMj38ayH-J",
  driveFolderUrl: "https://drive.google.com/drive/folders/1MwMqrLopwtvusWZb6CAfxyCMj38ayH-J?hl=ID",
  dbFileName: "database_usaha_kayu_master.json",

  // 2. Pengaturan Sinkronisasi Otomatis & Offline PWA
  autoSyncEnabled: true,
  autoSyncIntervalMs: 30000,
  syncTimeoutMs: 25000,
  appVersion: "2.2.0",

  // 3. Identitas Default Usaha
  defaultCompany: {
    name: "AREFA MEBEL",
    tagline: "Penjualan Kayu Galam, Pintu, Jendela, Lemari & Brugak / Gazebo",
    nib: "1804220016539",
    whatsapp: "6287780082550",
    address: "Jl. Raya Utama No. 88, Kec. Pringgarata, Lombok Tengah, NTB",
    latitude: "-8.6186",
    longitude: "116.2564",
    bankName: "Bank BRI",
    bankAccountNumber: "",
    bankAccountHolder: "AREFA MEBEL",
    logoBase64: "",
    receiptValidText: "DOKUMEN SAH & TERVERIFIKASI RESMI OLEH SISTEM AKUNTING",
    receiptInvalidText: "DOKUMEN TIDAK TERDAFTAR / TIDAK VALID PADA SISTEM",
    theme: "royal-teak"
  },

  // 4. Kredensial Admin Awal
  defaultAdmin: {
    username: "admin",
    password: "123",
    fullName: "Administrator Utama",
    role: "admin"
  },

  // 5. Pengaturan Cetak Struk / Kuitansi Thermal & A4
  printSettings: {
    paperWidthMm: 58,
    currencySymbol: "Rp",
    locale: "id-ID",
    footerCredit: "by : ahmad fd"
  }
};

window.CONFIG = CONFIG;
window.APP_CONFIG = CONFIG;
window.GAS_WEB_APP_URL = CONFIG.gasWebAppUrl;
window.DRIVE_FOLDER_ID = CONFIG.driveFolderId;
