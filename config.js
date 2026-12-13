/**
 * Konfigurasi Universal Anti-Macet - AREFA MEBEL
 * Developer: by : ahmad fd
 */

const GAS_ENDPOINT = "https://script.google.com/macros/s/AKfycbwYdhWFiCYwy-vX8xFvJdk4gwaH-ARk0o2W8W1HVn3j36SsBph3H1cbJzUNeDs33HttFA/exec";
const DRIVE_ID = "1MwMqrLopwtvusWZb6CAfxyCMj38ayH-J";

const CONFIG = {
  gasWebAppUrl: GAS_ENDPOINT,
  gasUrl: GAS_ENDPOINT,
  scriptUrl: GAS_ENDPOINT,
  webAppUrl: GAS_ENDPOINT,
  driveFolderId: DRIVE_ID,
  folderId: DRIVE_ID,
  dbFileName: "database_usaha_kayu_master.json",
  autoSyncEnabled: true,
  autoSyncIntervalMs: 30000,
  syncTimeoutMs: 12000,
  appVersion: "2.2.1",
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
  defaultAdmin: {
    username: "admin",
    password: "123",
    fullName: "Administrator Utama",
    role: "admin"
  },
  printSettings: {
    paperWidthMm: 58,
    currencySymbol: "Rp",
    locale: "id-ID",
    footerCredit: "by : ahmad fd"
  }
};

window.CONFIG = CONFIG;
window.APP_CONFIG = CONFIG;
window.GAS_WEB_APP_URL = GAS_ENDPOINT;
window.GAS_URL = GAS_ENDPOINT;
window.DRIVE_FOLDER_ID = DRIVE_ID;
