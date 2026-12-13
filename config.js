/**
 * ============================================================================
 * KONFIGURASI SISTEM (config.js)
 * Sistem Manajemen Penjualan, Stok & Keuangan Usaha Kayu & Mebel
 * by : ahmad fd
 * ============================================================================
 */

const APP_CONFIG = {
  defaultCompany: {
    name: "UD. GALAM JAYA & MEBEL KAYU",
    tagline: "Penjualan Kayu Galam, Pintu, Jendela, Lemari & Brugak / Gazebo",
    address: "Jl. Raya Utama No. 88, Kec. Pringgarata, Lombok Tengah, NTB",
    licenseNumber: "NIB: 1804220016539",
    whatsapp: "6287780082550",
    bankName: "Bank BRI",
    bankAccount: "1234-01-009876-53-2",
    bankHolder: "UD. GALAM JAYA",
    qrisImageUrl: "https://api.qrserver.com/v1/create-qr-code/?size=250x250&data=00020101021126570011ID.DANA.WWW011893600915300000000002090000000005204599953033605802ID5915UD_GALAM_JAYA6014LOMBOK_TENGAH6304ABCD",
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
    autoSyncIntervalSec: 15
  },

  ai: {
    geminiApiKey: "",
    model: "gemini-2.5-flash"
  },

  whatsappApi: {
    provider: "fonnte",
    endpoint: "https://api.fonnte.com/send",
    token: "",
    receiptMessageTemplate:
      "Halo *{{nama_pelanggan}}*,\n\n" +
      "Terima kasih telah berbelanja di *{{nama_usaha}}*.\n" +
      "Rincian transaksi Anda:\n" +
      "• No. Kuitansi: *{{no_invoice}}*\n" +
      "• Tanggal: {{tanggal}}\n" +
      "• Total Tagihan: *{{total}}*\n" +
      "• Status Pembayaran: *{{status_bayar}}*\n" +
      "• Metode: {{metode}}\n\n" +
      "Cek keaslian kuitansi secara online melalui tautan verifikasi:\n{{link_verifikasi}}\n\n" +
      "Hormat kami,\n*{{nama_usaha}}*"
  },

  maps: {
    googleMapsApiKey: "",
    defaultRatePerKm: 5000,
    defaultMinFee: 15000,
    freeShippingKm: 2
  }
};
