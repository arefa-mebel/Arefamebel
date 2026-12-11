// ============================================================================
// AREFA MEBEL - CORE APPLICATION ENGINE (app.js)
// Offline-First IndexedDB + Google Apps Script Sync + PWA + Thermal ESC/POS
// ============================================================================

const CFG = window.AREFA_CONFIG || {};

// ----------------------------------------------------------------------------
// 1. INDEXEDDB OFFLINE-FIRST STORAGE
// ----------------------------------------------------------------------------
const ArefaDB = {
  dbName: 'ArefaMebelDB_v1',
  version: 1,
  db: null,
  stores: [
    'settings', 'users', 'products', 'transactions', 'debts',
    'brilink', 'attendance', 'employees', 'routine_categories',
    'news', 'customers', 'messages', 'budgets', 'sync_queue'
  ],

  async init() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(this.dbName, this.version);
      req.onupgradeneeded = (e) => {
        const db = e.target.result;
        this.stores.forEach((s) => {
          if (!db.objectStoreNames.contains(s)) {
            db.createObjectStore(s, { keyPath: s === 'settings' ? 'key' : 'id' });
          }
        });
      };
      req.onsuccess = (e) => {
        this.db = e.target.result;
        resolve(this.db);
      };
      req.onerror = (e) => reject(e.target.error);
    });
  },

  async getAll(storeName) {
    if (!this.db) await this.init();
    return new Promise((resolve) => {
      const tx = this.db.transaction(storeName, 'readonly');
      const store = tx.objectStore(storeName);
      const req = store.getAll();
      req.onsuccess = () => resolve(req.result || []);
      req.onerror = () => resolve([]);
    });
  },

  async put(storeName, item) {
    if (!this.db) await this.init();
    return new Promise((resolve, reject) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      const req = store.put(item);
      req.onsuccess = () => resolve(item);
      req.onerror = (e) => reject(e.target.error);
    });
  },

  async bulkPut(storeName, items) {
    if (!this.db) await this.init();
    return new Promise((resolve) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      const store = tx.objectStore(storeName);
      (items || []).forEach((item) => store.put(item));
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  },

  async delete(storeName, key) {
    if (!this.db) await this.init();
    return new Promise((resolve) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    });
  },

  async clearStore(storeName) {
    if (!this.db) await this.init();
    return new Promise((resolve) => {
      const tx = this.db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).clear();
      tx.oncomplete = () => resolve(true);
    });
  }
};

// ----------------------------------------------------------------------------
// 2. UTILITIES (Formatters, Image Compression, QR/Barcode SVG, Thermal Print)
// ----------------------------------------------------------------------------
const Utils = {
  uid(prefix = 'ID') {
    return `${prefix}-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`;
  },

  rp(num) {
    const n = Number(num) || 0;
    return 'Rp ' + n.toLocaleString('id-ID');
  },

  today() {
    return new Date().toISOString().slice(0, 10);
  },

  nowIso() {
    return new Date().toISOString();
  },

  formatDate(dStr) {
    if (!dStr) return '-';
    try {
      const d = new Date(dStr);
      if (isNaN(d.getTime())) return dStr;
      return d.toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return dStr;
    }
  },

  formatDateTime(dStr) {
    if (!dStr) return '-';
    try {
      const d = new Date(dStr);
      if (isNaN(d.getTime())) return dStr;
      return d.toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
      return dStr;
    }
  },

  cleanPhone(phone) {
    let p = String(phone || '').replace(/[^0-9]/g, '');
    if (p.startsWith('0')) p = '62' + p.slice(1);
    else if (p.startsWith('8')) p = '62' + p;
    return p;
  },

  esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  // Kompres gambar otomatis sebelum simpan ke IndexedDB / Google Sheets
  compressImage(file, maxW = 720, quality = 0.72) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let w = img.width;
          let h = img.height;
          if (w > maxW) {
            h = Math.round((h * maxW) / w);
            w = maxW;
          }
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.onerror = reject;
        img.src = e.target.result;
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  },

  // Deterministic Visual QR & 1D Code128-style Barcode SVG (Works 100% Offline!)
  renderCodeSVG(codeText, size = 110) {
    const text = String(codeText || 'AREFA');
    let hash = 2166136261;
    for (let i = 0; i < text.length; i++) {
      hash ^= text.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const grid = 21;
    let rects = '';
    const isFinder = (r, c) =>
      (r < 7 && c < 7) || (r < 7 && c >= grid - 7) || (r >= grid - 7 && c < 7);
    const drawFinder = (ox, oy) => {
      rects += `<rect x="${ox}" y="${oy}" width="7" height="7" fill="#111"/>`;
      rects += `<rect x="${ox + 1}" y="${oy + 1}" width="5" height="5" fill="#fff"/>`;
      rects += `<rect x="${ox + 2}" y="${oy + 2}" width="3" height="3" fill="#111"/>`;
    };
    drawFinder(0, 0);
    drawFinder(grid - 7, 0);
    drawFinder(0, grid - 7);

    let seed = Math.abs(hash) + 1337;
    for (let r = 0; r < grid; r++) {
      for (let c = 0; c < grid; c++) {
        if (isFinder(r, c)) continue;
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        const charBit = text.charCodeAt((r * grid + c) % text.length) & (1 << ((r + c) % 7));
        if (((seed >>> 16) ^ charBit) & 1) {
          rects += `<rect x="${c}" y="${r}" width="1" height="1" fill="#111"/>`;
        }
      }
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -1 ${grid + 2} ${grid + 2}" width="${size}" height="${size}" class="bg-white p-1 border border-stone-300 rounded">${rects}</svg>`;
  },

  renderLinearBarcodeSVG(codeText, width = 200, height = 42) {
    const text = String(codeText || 'INV-000');
    let bars = '';
    let x = 4;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      for (let b = 0; b < 6; b++) {
        const w = ((code >> b) & 1) ? 2.4 : 1.1;
        if (b % 2 === 0) {
          bars += `<rect x="${x.toFixed(1)}" y="2" width="${w}" height="${height - 14}" fill="#111"/>`;
        }
        x += w + 1.1;
        if (x > width - 6) break;
      }
      if (x > width - 6) break;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" class="bg-white mx-auto">
      ${bars}
      <text x="${width / 2}" y="${height - 2}" font-family="monospace" font-size="9" font-weight="bold" text-anchor="middle" fill="#111">${this.esc(text)}</text>
    </svg>`;
  },

  // Pengiriman WhatsApp Otomatis (API Gateway jika diisi di config.js, atau fallback wa.me)
  async sendWhatsApp(phone, message, autoOpenFallback = true) {
    const clean = this.cleanPhone(phone);
    if (!clean) return false;

    if (CFG.WA_API_URL && CFG.WA_API_TOKEN) {
      try {
        await fetch(CFG.WA_API_URL, {
          method: 'POST',
          headers: {
            'Authorization': CFG.WA_API_TOKEN,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            target: clean,
            phone: clean,
            message: message
          })
        });
        App.toast('Notifikasi WA terkirim otomatis', 'success');
        return true;
      } catch (err) {
        console.warn('WA API fallback ke wa.me:', err);
      }
    }

    if (autoOpenFallback) {
      const url = `https://wa.me/${clean}?text=${encodeURIComponent(message)}`;
      window.open(url, '_blank', 'noopener');
    }
    return true;
  },

  // Web Bluetooth ESC/POS Thermal Printer
  async printThermalESC(lines) {
    if (!navigator.bluetooth) {
      App.toast('Browser tidak mendukung Web Bluetooth. Gunakan Cetak Standar.', 'warning');
      return false;
    }
    try {
      const device = await navigator.bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: ['000018f0-0000-1000-8000-00805f9b34fb', 'e7810a71-73ae-499d-8c15-faa9aef0c3f2']
      });
      const server = await device.gatt.connect();
      const services = await server.getPrimaryServices();
      let writableChar = null;
      for (const svc of services) {
        const chars = await svc.getCharacteristics();
        for (const ch of chars) {
          if (ch.properties.write || ch.properties.writeWithoutResponse) {
            writableChar = ch;
            break;
          }
        }
        if (writableChar) break;
      }
      if (!writableChar) throw new Error('Karakteristik printer tidak ditemukan');

      const encoder = new TextEncoder();
      const initCmd = new Uint8Array([0x1B, 0x40]); // ESC @
      const centerCmd = new Uint8Array([0x1B, 0x61, 0x01]);
      const leftCmd = new Uint8Array([0x1B, 0x61, 0x00]);
      const feedCmd = new Uint8Array([0x1B, 0x64, 0x04]);

      await writableChar.writeValue(initCmd);
      await writableChar.writeValue(centerCmd);
      const payload = encoder.encode(lines.join('\n') + '\n\n');
      // Chunk 180 bytes untuk kompatibilitas BLE MTU
      for (let i = 0; i < payload.length; i += 180) {
        await writableChar.writeValue(payload.slice(i, i + 180));
      }
      await writableChar.writeValue(leftCmd);
      await writableChar.writeValue(feedCmd);
      App.toast('Berhasil mencetak ke Printer Thermal!', 'success');
      return true;
    } catch (err) {
      App.toast('Koneksi Thermal dibatalkan / gagal: ' + err.message, 'error');
      return false;
    }
  }
};


// ----------------------------------------------------------------------------
// 3. MAIN APPLICATION CONTROLLER
// ----------------------------------------------------------------------------
const MODULE_DEFS = [
  { id: 'shop', label: 'Toko & Katalog', public: true, icon: 'store' },
  { id: 'livescore', label: 'Live Score Bola', public: true, icon: 'trophy' },
  { id: 'dashboard', label: 'Dashboard Keuangan', public: false, icon: 'chart' },
  { id: 'pos_kasir', label: 'Kasir & Kwitansi', public: false, icon: 'receipt' },
  { id: 'brilink', label: 'BRILink', public: false, icon: 'bank' },
  { id: 'stok', label: 'Stok & Suplai', public: false, icon: 'box' },
  { id: 'keuangan_rutin', label: 'Kas Rutin & Anggaran', public: false, icon: 'wallet' },
  { id: 'hutang', label: 'Hutang & Tagihan WA', public: false, icon: 'alert' },
  { id: 'absensi_gaji', label: 'Absensi, Gaji & ID Card', public: false, icon: 'users' },
  { id: 'nasabah', label: 'Data Nasabah', public: false, icon: 'contact' },
  { id: 'scan_validasi', label: 'Scan Validasi Kwitansi', public: false, icon: 'qr' },
  { id: 'laporan_audit', label: 'Laporan & Portofolio Audit', public: false, icon: 'file' },
  { id: 'pesan', label: 'Pesan Internal', public: false, icon: 'chat' },
  { id: 'pengaturan', label: 'Pengaturan & Akun', public: false, icon: 'settings' }
];

const App = {
  state: {
    activeTab: 'shop',
    viewportMode: 'auto', // 'auto' | 'desktop' | 'mobile'
    currentUser: null,
    cart: [],
    shopFilterCat: 'Semua',
    shopFilterStock: 'Semua',
    shopSearch: '',
    liveLeague: 'idn.1',
    liveMatches: [],
    liveLoading: false,
    data: {
      settings: {},
      users: [],
      products: [],
      transactions: [],
      debts: [],
      brilink: [],
      attendance: [],
      employees: [],
      routine_categories: [],
      news: [],
      customers: [],
      messages: [],
      budgets: []
    },
    syncQueue: [],
    isOnline: navigator.onLine
  },

  async init() {
    await ArefaDB.init();
    await this.loadFromLocalDB();
    await this.seedDefaultsIfEmpty();

    // Restore viewport mode
    const savedVp = localStorage.getItem('arefa_viewport_mode');
    if (savedVp) this.state.viewportMode = savedVp;
    this.applyViewportMode();

    // Restore session
    try {
      const savedUser = JSON.parse(localStorage.getItem('arefa_session') || 'null');
      if (savedUser && savedUser.id) {
        const freshUser = this.state.data.users.find((u) => u.id === savedUser.id) || savedUser;
        this.state.currentUser = freshUser;
      }
    } catch {}

    // Restore cart
    try {
      this.state.cart = JSON.parse(localStorage.getItem('arefa_cart') || '[]');
    } catch {}

    // Restore active tab on refresh (hash or localStorage)
    const hashTab = window.location.hash.replace('#', '').trim();
    const savedTab = hashTab || localStorage.getItem('arefa_active_tab') || 'shop';
    this.state.activeTab = this.canAccess(savedTab) ? savedTab : 'shop';

    this.applyThemeBackground();
    this.registerSW();
    this.bindNetworkListeners();
    this.renderShell();
    this.renderCurrentView();

    if (this.state.activeTab === 'livescore') {
      this.fetchLiveScores(this.state.liveLeague);
    }

    // Background cloud sync
    if (navigator.onLine) {
      this.syncNow(false);
    }
    setInterval(() => {
      if (navigator.onLine) this.syncNow(false);
    }, CFG.SYNC_INTERVAL_MS || 45000);
  },

  registerSW() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  },

  bindNetworkListeners() {
    window.addEventListener('online', () => {
      this.state.isOnline = true;
      this.updateNetBadge();
      this.syncNow(false);
    });
    window.addEventListener('offline', () => {
      this.state.isOnline = false;
      this.updateNetBadge();
    });
    window.addEventListener('hashchange', () => {
      const h = window.location.hash.replace('#', '').trim();
      if (h && h !== this.state.activeTab && this.canAccess(h)) {
        this.state.activeTab = h;
        localStorage.setItem('arefa_active_tab', h);
        this.renderShell();
        this.renderCurrentView();
      }
    });
  },

  updateNetBadge() {
    const el = document.getElementById('net-status-badge');
    if (!el) return;
    if (this.state.isOnline) {
      el.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800';
      el.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> Online';
    } else {
      el.className = 'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-100 text-amber-800';
      el.innerHTML = '<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span> Offline';
    }
    const qBadge = document.getElementById('sync-queue-badge');
    if (qBadge) {
      qBadge.textContent = this.state.syncQueue.length > 0 ? `${this.state.syncQueue.length} Antrean` : 'Tersinkron';
    }
  },

  async loadFromLocalDB() {
    const settingsArr = await ArefaDB.getAll('settings');
    const settingsObj = {};
    settingsArr.forEach((s) => { settingsObj[s.key] = s.value; });
    this.state.data.settings = settingsObj;

    const collections = [
      'users', 'products', 'transactions', 'debts', 'brilink',
      'attendance', 'employees', 'routine_categories', 'news',
      'customers', 'messages', 'budgets'
    ];
    for (const col of collections) {
      this.state.data[col] = await ArefaDB.getAll(col);
    }
    this.state.syncQueue = await ArefaDB.getAll('sync_queue');
  },

  async seedDefaultsIfEmpty() {
    const s = this.state.data.settings;
    if (!s.bizName) {
      const defaultSettings = {
        bizName: 'Arefa Mebel',
        bizTagline: 'Mebel Berkualitas, Kayu Galam & Layanan Keuangan',
        bizAddress: 'Jl. Utama Arefa Mebel, Indonesia',
        bizPhone: '081234567890',
        bizEmail: 'arefa.mebel@gmail.com',
        accountingPhone: '081234567890',
        mapLat: '-8.5833',
        mapLng: '116.1167',
        paymentBarcode: '',
        paymentBankInfo: 'Transfer / QRIS Arefa Mebel',
        bgPreset: 'ivory',
        bgCustomImage: '',
        brilinkBankBalance: 15000000,
        brilinkCashBalance: 10000000
      };
      for (const [k, v] of Object.entries(defaultSettings)) {
        await this.saveSetting(k, v, false);
      }
    }

    if (this.state.data.users.length === 0) {
      const fallbackOwner = {
        id: 'USR-OWNER',
        username: 'owner',
        password: '12345',
        name: 'Owner Arefa Mebel',
        role: 'Owner',
        phone: '081234567890',
        avatar: '',
        banner: '',
        permissions: [
          'dashboard', 'shop_admin', 'pos_kasir', 'brilink', 'stok',
          'keuangan_rutin', 'hutang', 'absensi_gaji', 'nasabah',
          'scan_validasi', 'laporan_audit', 'pesan', 'pengaturan'
        ]
      };
      const baseOwner = (CFG.DEFAULT_OWNER && CFG.DEFAULT_OWNER.id) ? CFG.DEFAULT_OWNER : fallbackOwner;
      const owner = { ...baseOwner, updatedAt: Utils.nowIso() };
      await this.upsertRecord('users', owner, false);
    }

    if (this.state.data.routine_categories.length === 0) {
      const cats = [
        { id: 'CAT-1', name: 'Penjualan Mebel', type: 'income', defaultAmount: 0 },
        { id: 'CAT-2', name: 'Penjualan Kayu Galam', type: 'income', defaultAmount: 0 },
        { id: 'CAT-3', name: 'Gaji Karyawan', type: 'expense', defaultAmount: 150000 },
        { id: 'CAT-4', name: 'Bahan Baku Kayu & Cat', type: 'expense', defaultAmount: 500000 },
        { id: 'CAT-5', name: 'Sewa Mobil / Angkutan', type: 'expense', defaultAmount: 250000 },
        { id: 'CAT-6', name: 'Konsumsi Harian', type: 'expense', defaultAmount: 50000 },
        { id: 'CAT-7', name: 'Listrik & Air', type: 'expense', defaultAmount: 300000 }
      ];
      for (const c of cats) {
        await this.upsertRecord('routine_categories', { ...c, updatedAt: Utils.nowIso() }, false);
      }
    }

    if (this.state.data.products.length === 0) {
      const sampleProducts = [
        {
          id: 'PRD-001',
          name: 'Kursi Tamu Minimalis Kayu Jati',
          category: 'Mebel',
          price: 3500000,
          costPrice: 2400000,
          stock: 6,
          minStock: 2,
          unit: 'Set',
          description: 'Set kursi tamu 3-2-1 + meja utama finishing melamine halus tahan lama.',
          image: '',
          updatedAt: Utils.nowIso()
        },
        {
          id: 'PRD-002',
          name: 'Lemari Pakaian 3 Pintu Sliding',
          category: 'Mebel',
          price: 2850000,
          costPrice: 1950000,
          stock: 4,
          minStock: 2,
          unit: 'Unit',
          description: 'Lemari pakaian ukuran besar dengan cermin penuh dan laci penyimpanan.',
          image: '',
          updatedAt: Utils.nowIso()
        },
        {
          id: 'PRD-003',
          name: 'Kayu Galam Bulat Konstruksi (4 Meter)',
          category: 'Galam',
          price: 28000,
          costPrice: 18000,
          stock: 180,
          minStock: 30,
          unit: 'Batang',
          description: 'Kayu galam lurus pilihan untuk pondasi bangunan, cerucuk, dan proyek.',
          image: '',
          updatedAt: Utils.nowIso()
        },
        {
          id: 'PRD-004',
          name: 'Dipan Tempat Tidur Queen Size',
          category: 'Mebel',
          price: 2100000,
          costPrice: 1450000,
          stock: 2,
          minStock: 2,
          unit: 'Unit',
          description: 'Rangka tempat tidur kokoh ukuran 160x200 cm anti rayap.',
          image: '',
          updatedAt: Utils.nowIso()
        }
      ];
      for (const p of sampleProducts) {
        await this.upsertRecord('products', p, false);
      }
    }

    if (this.state.data.news.length === 0) {
      await this.upsertRecord('news', {
        id: 'NWS-001',
        title: 'Stok Baru Mebel & Kayu Galam Siap Kirim!',
        content: 'Arefa Mebel menyediakan berbagai pilihan kursi tamu, lemari, dipan, serta kayu galam konstruksi berbagai ukuran. Pesan langsung melalui website ini dengan pembayaran QRIS atau COD.',
        date: Utils.today(),
        image: '',
        author: 'Admin Arefa Mebel',
        updatedAt: Utils.nowIso()
      }, false);
    }
  },

  // --------------------------------------------------------------------------
  // DATA MUTATION & CLOUD SYNC (Google Apps Script)
  // --------------------------------------------------------------------------
  async saveSetting(key, value, queueSync = true) {
    this.state.data.settings[key] = value;
    const rec = { key, value, updatedAt: Utils.nowIso() };
    await ArefaDB.put('settings', rec);
    if (queueSync) {
      await this.enqueueSync({ action: 'upsert', sheet: 'Settings', record: rec });
    }
  },

  async upsertRecord(collection, record, queueSync = true) {
    const rec = { ...record, updatedAt: Utils.nowIso() };
    const idx = this.state.data[collection].findIndex((r) => r.id === rec.id);
    if (idx >= 0) this.state.data[collection][idx] = rec;
    else this.state.data[collection].unshift(rec);

    await ArefaDB.put(collection, rec);
    if (queueSync) {
      const sheetMap = {
        users: 'Users', products: 'Products', transactions: 'Transactions',
        debts: 'Debts', brilink: 'Brilink', attendance: 'Attendance',
        employees: 'Employees', routine_categories: 'RoutineCategories',
        news: 'News', customers: 'Customers', messages: 'Messages', budgets: 'Budgets'
      };
      await this.enqueueSync({ action: 'upsert', sheet: sheetMap[collection], record: rec });
    }
    return rec;
  },

  async deleteRecord(collection, id, queueSync = true) {
    this.state.data[collection] = this.state.data[collection].filter((r) => r.id !== id);
    await ArefaDB.delete(collection, id);
    if (queueSync) {
      const sheetMap = {
        users: 'Users', products: 'Products', transactions: 'Transactions',
        debts: 'Debts', brilink: 'Brilink', attendance: 'Attendance',
        employees: 'Employees', routine_categories: 'RoutineCategories',
        news: 'News', customers: 'Customers', messages: 'Messages', budgets: 'Budgets'
      };
      await this.enqueueSync({ action: 'delete', sheet: sheetMap[collection], id });
    }
  },

  async enqueueSync(op) {
    const item = { id: Utils.uid('SYNC'), op, createdAt: Utils.nowIso() };
    this.state.syncQueue.push(item);
    await ArefaDB.put('sync_queue', item);
    this.updateNetBadge();
    if (navigator.onLine) {
      this.syncNow(false);
    }
  },

  async syncNow(manual = false) {
    const url = CFG.GAS_WEB_APP_URL;
    if (!url || !navigator.onLine) {
      if (manual) this.toast('Sedang offline. Data tersimpan aman di perangkat.', 'warning');
      return;
    }
    try {
      // 1. Flush pending queue items
      if (this.state.syncQueue.length > 0) {
        const queueCopy = [...this.state.syncQueue];
        for (const qItem of queueCopy) {
          await fetch(url, {
            method: 'POST',
            mode: 'no-cors',
            headers: { 'Content-Type': 'text/plain;charset=utf-8' },
            body: JSON.stringify(qItem.op)
          });
          await ArefaDB.delete('sync_queue', qItem.id);
          this.state.syncQueue = this.state.syncQueue.filter((x) => x.id !== qItem.id);
        }
        this.updateNetBadge();
      }

      // 2. Pull remote updates
      const res = await fetch(`${url}?action=syncAll`);
      const json = await res.json();
      if (json && json.status === 'ok' && json.data) {
        const remote = json.data;
        if (Array.isArray(remote.Settings) && remote.Settings.length > 0) {
          for (const row of remote.Settings) {
            if (row.key) {
              let val = row.value;
              if (val === 'true') val = true;
              else if (val === 'false') val = false;
              this.state.data.settings[row.key] = val;
              await ArefaDB.put('settings', { key: row.key, value: val, updatedAt: row.updatedAt || Utils.nowIso() });
            }
          }
        }
        const mapRemote = {
          Users: 'users', Products: 'products', Transactions: 'transactions',
          Debts: 'debts', Brilink: 'brilink', Attendance: 'attendance',
          Employees: 'employees', RoutineCategories: 'routine_categories',
          News: 'news', Customers: 'customers', Messages: 'messages', Budgets: 'budgets'
        };
        for (const [sheetName, localCol] of Object.entries(mapRemote)) {
          if (Array.isArray(remote[sheetName]) && remote[sheetName].length > 0) {
            const cleaned = remote[sheetName].filter((r) => r.id).map((r) => {
              if (localCol === 'users' && typeof r.permissions === 'string') {
                try { r.permissions = JSON.parse(r.permissions); } catch { r.permissions = []; }
              }
              return r;
            });
            if (cleaned.length > 0) {
              this.state.data[localCol] = cleaned;
              await ArefaDB.bulkPut(localCol, cleaned);
            }
          }
        }
        this.renderShell();
        if (manual) {
          this.renderCurrentView();
          this.toast('Sinkronisasi Google Drive & Sheets berhasil!', 'success');
        }
      }
    } catch (err) {
      if (manual) this.toast('Sinkronisasi cloud tertunda (mode offline aktif).', 'warning');
    }
  },

  async pushFullSnapshotToCloud() {
    const url = CFG.GAS_WEB_APP_URL;
    if (!url || !navigator.onLine) return;
    const settingsRows = Object.entries(this.state.data.settings).map(([key, value]) => ({
      key, value, updatedAt: Utils.nowIso()
    }));
    const payload = {
      action: 'pushAll',
      data: {
        Settings: settingsRows,
        Users: this.state.data.users,
        Products: this.state.data.products,
        Transactions: this.state.data.transactions,
        Debts: this.state.data.debts,
        Brilink: this.state.data.brilink,
        Attendance: this.state.data.attendance,
        Employees: this.state.data.employees,
        RoutineCategories: this.state.data.routine_categories,
        News: this.state.data.news,
        Customers: this.state.data.customers,
        Messages: this.state.data.messages,
        Budgets: this.state.data.budgets
      }
    };
    await fetch(url, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
  },


  // --------------------------------------------------------------------------
  // 4. ACCESS CONTROL, NAVIGATION, VIEWPORT MODE & SHELL RENDERING
  // --------------------------------------------------------------------------
  canAccess(tabId) {
    const def = MODULE_DEFS.find((m) => m.id === tabId);
    if (!def) return false;
    if (def.public) return true;
    const u = this.state.currentUser;
    if (!u) return false;
    if (u.role === 'Owner') return true;
    return Array.isArray(u.permissions) && u.permissions.includes(tabId);
  },

  navigate(tabId) {
    if (!this.canAccess(tabId)) {
      this.toast('Akses dibatasi. Silakan login dengan akun yang berwenang.', 'warning');
      this.openLoginModal();
      return;
    }
    this.state.activeTab = tabId;
    localStorage.setItem('arefa_active_tab', tabId);
    window.location.hash = tabId;
    this.closeDrawer();
    this.renderShell();
    this.renderCurrentView();
    if (tabId === 'livescore' && this.state.liveMatches.length === 0) {
      this.fetchLiveScores(this.state.liveLeague);
    }
  },

  cycleViewportMode() {
    const order = ['auto', 'desktop', 'mobile'];
    const next = order[(order.indexOf(this.state.viewportMode) + 1) % order.length];
    this.state.viewportMode = next;
    localStorage.setItem('arefa_viewport_mode', next);
    this.applyViewportMode();
  },

  applyViewportMode() {
    const body = document.body;
    body.classList.remove('force-desktop-mode', 'force-mobile-mode');
    const lbl = document.getElementById('viewport-mode-label');
    if (this.state.viewportMode === 'desktop') {
      body.classList.add('force-desktop-mode');
      if (lbl) lbl.textContent = 'Desktop';
    } else if (this.state.viewportMode === 'mobile') {
      body.classList.add('force-mobile-mode');
      if (lbl) lbl.textContent = 'Mode HP';
    } else {
      if (lbl) lbl.textContent = 'Auto';
    }
  },

  applyThemeBackground() {
    const s = this.state.data.settings;
    const root = document.documentElement;
    const presets = {
      ivory: { bg: '#f6f5f2', img: 'none' },
      warm_wood: { bg: '#f5efe6', img: 'radial-gradient(circle at top right, #fde68a 0%, #f5efe6 45%, #e7e5e4 100%)' },
      emerald: { bg: '#ecfdf5', img: 'radial-gradient(circle at top left, #d1fae5 0%, #f0fdf4 50%, #e2e8f0 100%)' },
      slate: { bg: '#f1f5f9', img: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)' }
    };
    if (s.bgCustomImage) {
      root.style.setProperty('--app-bg', '#f6f5f2');
      root.style.setProperty('--app-bg-image', `url("${s.bgCustomImage}")`);
    } else {
      const p = presets[s.bgPreset] || presets.ivory;
      root.style.setProperty('--app-bg', p.bg);
      root.style.setProperty('--app-bg-image', p.img);
    }
  },

  renderShell() {
    const s = this.state.data.settings;
    const u = this.state.currentUser;

    // Header Business Identity
    const nameEl = document.getElementById('header-biz-name');
    const subEl = document.getElementById('header-biz-sub');
    const logoWrap = document.getElementById('header-logo-wrap');
    if (nameEl) nameEl.textContent = s.bizName || 'Arefa Mebel';
    if (subEl) subEl.textContent = s.bizTagline || 'Mebel Berkualitas & Kayu Galam';
    if (logoWrap) {
      if (s.bizLogo) {
        logoWrap.innerHTML = `<img src="${s.bizLogo}" alt="Logo" class="w-full h-full object-cover" />`;
      } else {
        const initials = (s.bizName || 'AM').split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
        logoWrap.textContent = initials || 'AM';
      }
    }

    // Cart badge
    const cartCount = this.state.cart.reduce((sum, item) => sum + item.qty, 0);
    const cartBadge = document.getElementById('cart-badge');
    if (cartBadge) {
      cartBadge.textContent = cartCount;
      cartBadge.classList.toggle('hidden', cartCount === 0);
    }

    // Top Nav Active Highlight
    document.querySelectorAll('.top-nav-pill').forEach((btn) => {
      const isAct = btn.dataset.nav === this.state.activeTab;
      btn.classList.toggle('bg-amber-800', isAct);
      btn.classList.toggle('text-white', isAct);
      btn.classList.toggle('text-stone-700', !isAct);
    });

    // Compact Login Portal Pill
    const authArea = document.getElementById('header-auth-area');
    if (authArea) {
      if (!u) {
        authArea.innerHTML = `
          <button onclick="App.openLoginModal()" class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 shadow-xs transition">
            <svg class="w-3.5 h-3.5 text-amber-400" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"/></svg>
            <span>Login</span>
          </button>`;
      } else {
        const avatarHtml = u.avatar
          ? `<img src="${u.avatar}" class="w-6 h-6 rounded-full object-cover border border-amber-300" />`
          : `<span class="w-6 h-6 rounded-full bg-amber-700 text-white text-[11px] font-bold flex items-center justify-center">${Utils.esc(u.name[0])}</span>`;
        authArea.innerHTML = `
          <div class="flex items-center gap-1.5">
            <button onclick="App.navigate('dashboard')" class="inline-flex items-center gap-1.5 pl-1.5 pr-2.5 py-1 rounded-full bg-amber-100/90 border border-amber-300 text-amber-950 text-xs font-semibold hover:bg-amber-200 transition">
              ${avatarHtml}
              <span class="max-w-[80px] truncate hidden sm:inline">${Utils.esc(u.name)}</span>
              <span class="px-1.5 py-0.2 rounded bg-amber-800 text-white text-[9px] uppercase">${Utils.esc(u.role)}</span>
            </button>
            <button onclick="App.logout()" class="p-1.5 rounded-lg text-stone-500 hover:text-rose-600 hover:bg-rose-50" title="Keluar">
              <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"/></svg>
            </button>
          </div>`;
      }
    }

    // Desktop Sidebar & Mobile Bottom Nav
    const sidebar = document.getElementById('desktop-sidebar');
    const mainArea = document.getElementById('main-content-area');
    const bottomNav = document.getElementById('mobile-bottom-nav');

    const unreadCount = u
      ? this.state.data.messages.filter((m) => !m.read && m.senderId !== u.id && (m.receiverId === u.id || m.receiverId === 'ALL')).length
      : 0;

    if (u) {
      if (sidebar) sidebar.classList.remove('lg:hidden');
      if (mainArea && this.state.viewportMode !== 'mobile') mainArea.classList.add('lg:ml-64');

      // Profile Banner Card inside Sidebar
      const pCard = document.getElementById('sidebar-profile-card');
      if (pCard) {
        const bannerStyle = u.banner
          ? `background-image: url('${u.banner}'); background-size: cover; background-position: center;`
          : `background: linear-gradient(135deg, #78350f, #b45309);`;
        const av = u.avatar
          ? `<img src="${u.avatar}" class="w-11 h-11 rounded-xl object-cover border-2 border-white shadow-sm" />`
          : `<div class="w-11 h-11 rounded-xl bg-stone-900 text-amber-300 font-extrabold flex items-center justify-center border-2 border-white shadow-sm">${Utils.esc(u.name[0])}</div>`;
        pCard.innerHTML = `
          <div class="rounded-xl overflow-hidden border border-stone-200 bg-white">
            <div class="h-14 w-full" style="${bannerStyle}"></div>
            <div class="px-3 pb-2.5 -mt-5 flex items-end justify-between">
              <div class="flex items-end gap-2 min-w-0">
                ${av}
                <div class="min-w-0 pb-0.5">
                  <p class="font-bold text-xs text-stone-900 truncate">${Utils.esc(u.name)}</p>
                  <p class="text-[10px] font-semibold text-amber-800">${Utils.esc(u.role)}</p>
                </div>
              </div>
              <button onclick="App.openProfileCustomizeModal()" class="text-[10px] font-semibold px-2 py-1 rounded bg-stone-100 hover:bg-stone-200 text-stone-700">Edit</button>
            </div>
          </div>`;
      }

      const allowedModules = MODULE_DEFS.filter((m) => this.canAccess(m.id));
      const navList = document.getElementById('desktop-nav-list');
      if (navList) {
        navList.innerHTML = allowedModules.map((m) => {
          const active = m.id === this.state.activeTab;
          const badge = m.id === 'pesan' && unreadCount > 0
            ? `<span class="ml-auto px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-600 text-white">${unreadCount}</span>`
            : '';
          return `
            <button onclick="App.navigate('${m.id}')" class="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold transition ${active ? 'bg-amber-800 text-white shadow-xs' : 'text-stone-700 hover:bg-stone-100'}">
              ${this.getIcon(m.icon)}
              <span class="truncate">${m.label}</span>
              ${badge}
            </button>`;
        }).join('');
      }

      if (bottomNav) {
        const quickTabs = ['shop', 'dashboard', 'pos_kasir', 'stok'].filter((id) => this.canAccess(id));
        bottomNav.innerHTML = quickTabs.map((id) => {
          const m = MODULE_DEFS.find((x) => x.id === id);
          const active = id === this.state.activeTab;
          return `
            <button onclick="App.navigate('${id}')" class="flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl text-[10px] font-semibold ${active ? 'text-amber-800' : 'text-stone-500'}">
              ${this.getIcon(m.icon)}
              <span>${m.label.split(' ')[0]}</span>
            </button>`;
        }).join('') + `
          <button onclick="App.openMobileDrawer()" class="relative flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl text-[10px] font-semibold text-stone-600">
            <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M4 6h16M4 12h16M4 18h16"/></svg>
            <span>Menu</span>
            ${unreadCount > 0 ? `<span class="absolute top-0.5 right-1 w-2 h-2 rounded-full bg-rose-600"></span>` : ''}
          </button>`;
      }
    } else {
      if (sidebar) sidebar.classList.add('lg:hidden');
      if (mainArea) mainArea.classList.remove('lg:ml-64');
      if (bottomNav) {
        bottomNav.innerHTML = `
          <button onclick="App.navigate('shop')" class="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-semibold ${this.state.activeTab === 'shop' ? 'text-amber-800' : 'text-stone-500'}">
            ${this.getIcon('store')}<span>Katalog Toko</span>
          </button>
          <button onclick="App.navigate('livescore')" class="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-semibold ${this.state.activeTab === 'livescore' ? 'text-amber-800' : 'text-stone-500'}">
            ${this.getIcon('trophy')}<span>Live Score</span>
          </button>
          <button onclick="App.openCartModal()" class="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-semibold text-stone-600">
            ${this.getIcon('receipt')}<span>Pesanan (${cartCount})</span>
          </button>
          <button onclick="App.openLoginModal()" class="flex flex-col items-center gap-0.5 px-3 py-1 text-[11px] font-semibold text-stone-600">
            ${this.getIcon('settings')}<span>Portal Staf</span>
          </button>`;
      }
    }
    this.updateNetBadge();
  },

  openMobileDrawer() {
    const u = this.state.currentUser;
    if (!u) return;
    const allowed = MODULE_DEFS.filter((m) => this.canAccess(m.id));
    const drawer = document.getElementById('drawer-content');
    drawer.innerHTML = `
      <div class="flex items-center justify-between mb-3 pb-2 border-b border-stone-200">
        <div>
          <p class="font-bold text-sm text-stone-900">${Utils.esc(u.name)}</p>
          <p class="text-xs text-amber-800 font-semibold">${Utils.esc(u.role)}</p>
        </div>
        <div class="flex items-center gap-2">
          <button onclick="App.cycleViewportMode()" class="px-2.5 py-1 rounded-lg bg-stone-100 text-xs font-semibold text-stone-700">Mode: ${this.state.viewportMode.toUpperCase()}</button>
          <button onclick="App.syncNow(true)" class="px-2.5 py-1 rounded-lg bg-amber-100 text-xs font-semibold text-amber-900">Sync</button>
        </div>
      </div>
      <div class="grid grid-cols-3 gap-2">
        ${allowed.map((m) => `
          <button onclick="App.navigate('${m.id}')" class="flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl border ${m.id === this.state.activeTab ? 'bg-amber-800 text-white border-amber-800' : 'bg-stone-50 text-stone-700 border-stone-200'} text-center">
            ${this.getIcon(m.icon)}
            <span class="text-[11px] font-semibold leading-tight">${m.label}</span>
          </button>`).join('')}
      </div>`;
    document.getElementById('drawer-root').classList.remove('hidden');
  },

  closeDrawer() {
    document.getElementById('drawer-root').classList.add('hidden');
  },

  getIcon(name) {
    const icons = {
      store: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>',
      trophy: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 21h8m-4-4v4m-5-9a5 5 0 01-4-4V5h4m10 7a5 5 0 004-4V5h-4M7 5h10v6a5 5 0 01-10 0V5z"/></svg>',
      chart: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 3v18h18M7 16l4-4 4 4 6-6"/></svg>',
      receipt: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z"/></svg>',
      bank: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M3 10h18M5 10v8m4-8v8m6-8v8m4-8v8M2 18h20M12 3l10 5H2l10-5z"/></svg>',
      box: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M21 16V8a2 2 0 00-1-1.73l-7-4a2 2 0 00-2 0l-7 4A2 2 0 003 8v8a2 2 0 001 1.73l7 4a2 2 0 002 0l7-4A2 2 0 0021 16z"/></svg>',
      wallet: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z"/></svg>',
      alert: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"/></svg>',
      users: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z"/></svg>',
      contact: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10 6H5a2 2 0 00-2 2v9a2 2 0 002 2h14a2 2 0 002-2V8a2 2 0 00-2-2h-5m-4 0V5a2 2 0 114 0v1m-4 0a2 2 0 104 0"/></svg>',
      qr: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M12 4v1m6 11h2m-6 0h-2v4m0-11v3m0 0h.01M12 12h4.01M16 20h4M4 12h4m12 0h.01M5 8h2a1 1 0 001-1V5a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1zm12 0h2a1 1 0 001-1V5a1 1 0 00-1-1h-2a1 1 0 00-1 1v2a1 1 0 001 1zM5 20h2a1 1 0 001-1v-2a1 1 0 00-1-1H5a1 1 0 00-1 1v2a1 1 0 001 1z"/></svg>',
      file: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M9 17v-2m3 2v-4m3 4v-6m2 10H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z"/></svg>',
      chat: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z"/></svg>',
      settings: '<svg class="w-4 h-4 shrink-0" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><circle cx="12" cy="12" r="3"/></svg>'
    };
    return icons[name] || icons.store;
  },

  // Kop Surat Resmi Otomatis untuk Semua Dokumen Cetak
  renderLetterheadHTML(docTitle = '') {
    const s = this.state.data.settings;
    const logo = s.bizLogo
      ? `<img src="${s.bizLogo}" style="width:64px;height:64px;object-fit:cover;border-radius:10px;border:1px solid #d6d3d1;" />`
      : `<div style="width:64px;height:64px;border-radius:10px;background:#78350f;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:22px;">AM</div>`;
    return `
      <div style="display:flex;align-items:center;gap:14px;border-bottom:3px double #1c1917;padding-bottom:10px;margin-bottom:14px;">
        ${logo}
        <div style="flex:1;">
          <div style="font-size:20px;font-weight:800;letter-spacing:-0.02em;color:#1c1917;">${Utils.esc(s.bizName || 'AREFA MEBEL')}</div>
          <div style="font-size:12px;color:#44403c;">${Utils.esc(s.bizAddress || '-')}</div>
          <div style="font-size:11px;color:#57534e;margin-top:2px;">Telp/WA: ${Utils.esc(s.bizPhone || '-')} &bull; Email: ${Utils.esc(s.bizEmail || '-')}</div>
        </div>
        ${docTitle ? `<div style="text-align:right;"><div style="font-size:13px;font-weight:800;text-transform:uppercase;color:#78350f;border:1.5px solid #78350f;padding:4px 10px;border-radius:6px;">${Utils.esc(docTitle)}</div><div style="font-size:10px;color:#57534e;margin-top:4px;">Dicetak: ${Utils.formatDateTime(Utils.nowIso())}</div></div>` : ''}
      </div>`;
  },

  triggerPrint(htmlContent) {
    const area = document.getElementById('print-area');
    area.innerHTML = htmlContent;
    area.classList.remove('hidden');
    setTimeout(() => {
      window.print();
      area.classList.add('hidden');
    }, 150);
  },

  toast(msg, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const colors = {
      success: 'bg-emerald-900 text-white border-emerald-700',
      error: 'bg-rose-900 text-white border-rose-700',
      warning: 'bg-amber-900 text-white border-amber-700',
      info: 'bg-stone-900 text-white border-stone-700'
    };
    const el = document.createElement('div');
    el.className = `pointer-events-auto px-4 py-2.5 rounded-xl border shadow-lg text-xs font-semibold flex items-center gap-2 transition-all ${colors[type] || colors.info}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 250);
    }, 3200);
  },

  openModal(html, maxWidth = 'max-w-lg') {
    const root = document.getElementById('modal-root');
    const box = document.getElementById('modal-box');
    box.className = `bg-white rounded-2xl shadow-2xl border border-stone-200 w-full ${maxWidth} max-h-[90vh] overflow-y-auto`;
    box.innerHTML = html;
    root.classList.remove('hidden');
    root.classList.add('flex');
  },

  closeModal() {
    const root = document.getElementById('modal-root');
    root.classList.add('hidden');
    root.classList.remove('flex');
  },

  // --------------------------------------------------------------------------
  // 5. AUTHENTICATION & PROFILE CUSTOMIZATION
  // --------------------------------------------------------------------------
  openLoginModal() {
    this.openModal(`
      <div class="p-6">
        <div class="flex items-center justify-between mb-4">
          <div class="flex items-center gap-2.5">
            <div class="w-9 h-9 rounded-xl bg-amber-800 text-white font-extrabold flex items-center justify-center text-sm">AM</div>
            <div>
              <h2 class="font-extrabold text-base text-stone-900">Portal Login Sistem</h2>
              <p class="text-[11px] text-stone-500">Owner &bull; Akunting &bull; Staf &bull; Suplayer</p>
            </div>
          </div>
          <button onclick="App.closeModal()" class="p-1.5 rounded-lg text-stone-400 hover:bg-stone-100">&times;</button>
        </div>
        <form onsubmit="App.handleLogin(event)" class="space-y-3.5">
          <div>
            <label class="block text-xs font-semibold text-stone-700 mb-1">Username</label>
            <input id="login-user" type="text" required autocomplete="username" placeholder="Username" class="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-amber-700" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-stone-700 mb-1">Password</label>
            <input id="login-pass" type="password" required autocomplete="current-password" placeholder="•••••" class="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:border-amber-700" />
          </div>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 hover:bg-amber-900 text-white font-bold text-sm shadow-sm transition">
            Masuk ke Sistem
          </button>
        </form>
      </div>
    `, 'max-w-sm');
  },

  handleLogin(e) {
    e.preventDefault();
    const uInput = document.getElementById('login-user').value.trim();
    const pInput = document.getElementById('login-pass').value.trim();
    const found = this.state.data.users.find(
      (u) => String(u.username).toLowerCase() === uInput.toLowerCase() && String(u.password) === pInput
    );
    if (!found) {
      this.toast('Username atau password salah.', 'error');
      return;
    }
    this.state.currentUser = found;
    localStorage.setItem('arefa_session', JSON.stringify(found));
    this.closeModal();
    this.toast(`Selamat datang, ${found.name} (${found.role})`, 'success');
    const targetTab = this.canAccess('dashboard') ? 'dashboard' : 'shop';
    this.navigate(targetTab);
  },

  logout() {
    this.state.currentUser = null;
    localStorage.removeItem('arefa_session');
    this.navigate('shop');
    this.toast('Berhasil keluar dari akun.', 'info');
  },

  openProfileCustomizeModal() {
    const u = this.state.currentUser;
    if (!u) return;
    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-4">
          <h3 class="font-extrabold text-base text-stone-900">Profil &amp; Banner Akun</h3>
          <button onclick="App.closeModal()" class="text-stone-400 hover:text-stone-700 text-lg">&times;</button>
        </div>
        <form onsubmit="App.saveProfileCustomize(event)" class="space-y-3.5">
          <div>
            <label class="block text-xs font-semibold text-stone-700 mb-1">Nama Tampilan</label>
            <input id="prof-name" type="text" value="${Utils.esc(u.name)}" required class="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
          </div>
          <div>
            <label class="block text-xs font-semibold text-stone-700 mb-1">Nomor WhatsApp</label>
            <input id="prof-phone" type="text" value="${Utils.esc(u.phone || '')}" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-sm" />
          </div>
          <div class="grid grid-cols-2 gap-3">
            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1">Foto Profil Akun</label>
              <input id="prof-avatar-file" type="file" accept="image/*" class="w-full text-xs text-stone-600" />
            </div>
            <div>
              <label class="block text-xs font-semibold text-stone-700 mb-1">Banner Akun</label>
              <input id="prof-banner-file" type="file" accept="image/*" class="w-full text-xs text-stone-600" />
            </div>
          </div>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 text-white font-bold text-sm hover:bg-amber-900">Simpan Profil</button>
        </form>
      </div>
    `);
  },

  async saveProfileCustomize(e) {
    e.preventDefault();
    const u = { ...this.state.currentUser };
    u.name = document.getElementById('prof-name').value.trim();
    u.phone = document.getElementById('prof-phone').value.trim();
    const avFile = document.getElementById('prof-avatar-file').files[0];
    const bnFile = document.getElementById('prof-banner-file').files[0];
    if (avFile) u.avatar = await Utils.compressImage(avFile, 320, 0.75);
    if (bnFile) u.banner = await Utils.compressImage(bnFile, 800, 0.72);
    await this.upsertRecord('users', u);
    this.state.currentUser = u;
    localStorage.setItem('arefa_session', JSON.stringify(u));
    this.closeModal();
    this.renderShell();
    this.toast('Profil & Banner diperbarui.', 'success');
  },


  // --------------------------------------------------------------------------
  // 6. VIEW ROUTER & PUBLIC WEBSITE SHOP + LIVE SCORE
  // --------------------------------------------------------------------------
  renderCurrentView() {
    const container = document.getElementById('view-container');
    if (!container) return;
    const tab = this.state.activeTab;

    const map = {
      shop: () => this.renderShopView(container),
      livescore: () => this.renderLiveScoreView(container),
      dashboard: () => this.renderDashboardView(container),
      pos_kasir: () => this.renderPOSView(container),
      brilink: () => this.renderBrilinkView(container),
      stok: () => this.renderStokView(container),
      keuangan_rutin: () => this.renderKeuanganRutinView(container),
      hutang: () => this.renderHutangView(container),
      absensi_gaji: () => this.renderAbsensiGajiView(container),
      nasabah: () => this.renderNasabahView(container),
      scan_validasi: () => this.renderScanValidasiView(container),
      laporan_audit: () => this.renderLaporanAuditView(container),
      pesan: () => this.renderPesanView(container),
      pengaturan: () => this.renderPengaturanView(container)
    };
    (map[tab] || map.shop)();
  },

  // --- WEBSITE SHOP & BERITA ---
  renderShopView(container) {
    const s = this.state.data.settings;
    const u = this.state.currentUser;
    const canManageShop = u && (u.role === 'Owner' || (u.permissions || []).includes('shop_admin') || (u.permissions || []).includes('stok'));

    const products = this.state.data.products.filter((p) => {
      const matchCat = this.state.shopFilterCat === 'Semua' || p.category === this.state.shopFilterCat;
      const isReady = Number(p.stock) > 0;
      const matchStock = this.state.shopFilterStock === 'Semua'
        || (this.state.shopFilterStock === 'Ready' && isReady)
        || (this.state.shopFilterStock === 'Kosong' && !isReady);
      const q = this.state.shopSearch.toLowerCase();
      const matchQ = !q || p.name.toLowerCase().includes(q) || (p.description || '').toLowerCase().includes(q);
      return matchCat && matchStock && matchQ;
    });

    const newsList = [...this.state.data.news].sort((a, b) => String(b.date).localeCompare(String(a.date)));

    container.innerHTML = `
      <div class="space-y-6">
        <!-- Storefront Hero Banner -->
        <div class="rounded-3xl bg-gradient-to-br from-stone-900 via-amber-950 to-stone-900 text-white p-5 sm:p-7 shadow-lg relative overflow-hidden">
          <div class="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div class="space-y-1.5 max-w-xl">
              <span class="inline-block px-2.5 py-0.5 rounded-full bg-amber-500/20 border border-amber-400/30 text-amber-300 text-[11px] font-bold tracking-wide uppercase">Katalog Resmi &amp; Pemesanan Online</span>
              <h2 class="text-2xl sm:text-3xl font-extrabold tracking-tight">${Utils.esc(s.bizName || 'Arefa Mebel')}</h2>
              <p class="text-xs sm:text-sm text-stone-300">${Utils.esc(s.bizAddress || '')} &bull; WA: ${Utils.esc(s.bizPhone || '')}</p>
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <a href="https://www.google.com/maps?q=${encodeURIComponent(s.mapLat || '-8.5833')},${encodeURIComponent(s.mapLng || '116.1167')}" target="_blank" rel="noopener" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-stone-900 text-xs font-bold hover:bg-amber-50 transition shadow-xs">
                <svg class="w-4 h-4 text-rose-600" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"/><circle cx="12" cy="11" r="3"/></svg>
                Petunjuk Arah
              </a>
              <button onclick="App.shareStoreLocationWA()" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition shadow-xs">
                <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"/></svg>
                Share Lokasi WA
              </button>
            </div>
          </div>
        </div>

        <!-- Berita & Informasi Terbaru -->
        <section class="glass-card rounded-2xl p-4 sm:p-5">
          <div class="flex items-center justify-between mb-3">
            <h3 class="font-extrabold text-sm sm:text-base text-stone-900 flex items-center gap-2">
              <span class="w-2 h-2 rounded-full bg-amber-600"></span> Berita &amp; Informasi Terbaru
            </h3>
            ${canManageShop ? `<button onclick="App.openNewsModal()" class="px-3 py-1.5 rounded-xl bg-amber-800 text-white text-xs font-bold hover:bg-amber-900">+ Posting Berita</button>` : ''}
          </div>
          <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            ${newsList.length === 0 ? '<p class="text-xs text-stone-500">Belum ada berita terbaru.</p>' : newsList.map((n) => `
              <div class="rounded-xl border border-stone-200/90 bg-white p-3.5 flex flex-col justify-between gap-2 hover:border-amber-400 transition">
                <div>
                  <div class="flex items-center justify-between text-[10px] text-stone-400 mb-1">
                    <span>${Utils.formatDate(n.date)}</span>
                    <span>${Utils.esc(n.author || 'Admin')}</span>
                  </div>
                  <h4 class="font-bold text-sm text-stone-900 line-clamp-1">${Utils.esc(n.title)}</h4>
                  <p class="text-xs text-stone-600 mt-1 line-clamp-2">${Utils.esc(n.content)}</p>
                </div>
                <div class="flex items-center justify-between pt-2 border-t border-stone-100">
                  <button onclick="App.openNewsDetail('${n.id}')" class="text-xs font-bold text-amber-800 hover:underline">Baca Selengkapnya</button>
                  ${canManageShop ? `<button onclick="App.deleteNews('${n.id}')" class="text-[11px] text-rose-600 hover:underline">Hapus</button>` : ''}
                </div>
              </div>`).join('')}
          </div>
        </section>

        <!-- Filter Katalog Produk -->
        <section class="space-y-4">
          <div class="glass-card rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div class="flex flex-wrap items-center gap-1.5">
              ${['Semua', 'Mebel', 'Galam', 'Bahan Baku'].map((cat) => `
                <button onclick="App.setShopFilter('cat','${cat}')" class="px-3 py-1.5 rounded-xl text-xs font-bold transition ${this.state.shopFilterCat === cat ? 'bg-amber-800 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'}">${cat}</button>
              `).join('')}
              <span class="h-4 w-px bg-stone-300 mx-1"></span>
              ${['Semua', 'Ready', 'Kosong'].map((st) => `
                <button onclick="App.setShopFilter('stock','${st}')" class="px-2.5 py-1.5 rounded-xl text-xs font-bold transition ${this.state.shopFilterStock === st ? 'bg-stone-900 text-white' : 'bg-stone-100 text-stone-600 hover:bg-stone-200'}">${st}</button>
              `).join('')}
            </div>
            <div class="relative w-full sm:w-64">
              <input type="text" value="${Utils.esc(this.state.shopSearch)}" oninput="App.setShopFilter('search', this.value)" placeholder="Cari produk mebel / galam..." class="w-full pl-3.5 pr-8 py-2 rounded-xl border border-stone-300 bg-white text-xs focus:outline-none focus:border-amber-700" />
            </div>
          </div>

          <!-- Grid Katalog Produk -->
          <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            ${products.length === 0 ? '<div class="col-span-full glass-card rounded-2xl p-8 text-center text-sm text-stone-500">Produk tidak ditemukan.</div>' : products.map((p) => {
              const isReady = Number(p.stock) > 0;
              const imgHtml = p.image
                ? `<img src="${p.image}" alt="${Utils.esc(p.name)}" class="w-full h-44 object-cover" />`
                : `<div class="w-full h-44 bg-gradient-to-br from-amber-100 via-stone-100 to-amber-50 flex flex-col items-center justify-center text-amber-900/60">
                    <svg class="w-12 h-12 mb-1" fill="none" stroke="currentColor" stroke-width="1.5" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>
                    <span class="text-[11px] font-bold uppercase tracking-wider">${Utils.esc(p.category)}</span>
                   </div>`;
              return `
                <div class="glass-card rounded-2xl overflow-hidden flex flex-col justify-between shadow-xs hover:shadow-md transition group">
                  <div>
                    <div class="relative overflow-hidden">
                      ${imgHtml}
                      <span class="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wide bg-stone-900/80 text-white backdrop-blur-xs">${Utils.esc(p.category)}</span>
                      <span class="absolute top-2.5 right-2.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold ${isReady ? 'bg-emerald-600 text-white' : 'bg-rose-600 text-white'}">
                        ${isReady ? `Ready (${p.stock} ${Utils.esc(p.unit || 'Unit')})` : 'Stok Kosong'}
                      </span>
                    </div>
                    <div class="p-4">
                      <h4 class="font-extrabold text-sm text-stone-900 line-clamp-1">${Utils.esc(p.name)}</h4>
                      <p class="text-xs text-stone-500 mt-1 line-clamp-2 min-h-[32px]">${Utils.esc(p.description || '-')}</p>
                      <div class="mt-3 font-extrabold text-base text-amber-800 tabular-nums">${Utils.rp(p.price)}</div>
                    </div>
                  </div>
                  <div class="px-4 pb-4 pt-2 border-t border-stone-100 flex items-center gap-2">
                    <button onclick="App.openShareProductModal('${p.id}')" class="p-2 rounded-xl border border-stone-200 text-stone-700 hover:bg-stone-100 transition" title="Share ke Status WA / FB / Medsos">
                      <svg class="w-4 h-4" fill="none" stroke="currentColor" stroke-width="2" viewBox="0 0 24 24"><path stroke-linecap="round" stroke-linejoin="round" d="M8.684 13.342C8.886 12.938 9 12.482 9 12c0-.482-.114-.938-.316-1.342m0 2.684a3 3 0 110-2.684m0 2.684l6.632 3.316m-6.632-6l6.632-3.316m0 0a3 3 0 105.367-2.684 3 3 0 00-5.367 2.684zm0 9.316a3 3 0 105.368 2.684 3 3 0 00-5.368-2.684z"/></svg>
                    </button>
                    <button onclick="App.addToCart('${p.id}', true)" ${!isReady ? 'disabled' : ''} class="flex-1 py-2 px-3 rounded-xl text-xs font-bold transition ${isReady ? 'bg-amber-800 hover:bg-amber-900 text-white shadow-xs' : 'bg-stone-200 text-stone-400 cursor-not-allowed'}">
                      ${isReady ? 'Pesan Sekarang' : 'Kosong'}
                    </button>
                  </div>
                </div>`;
            }).join('')}
          </div>
        </section>
      </div>`;
  },

  setShopFilter(type, val) {
    if (type === 'cat') this.state.shopFilterCat = val;
    if (type === 'stock') this.state.shopFilterStock = val;
    if (type === 'search') this.state.shopSearch = val;
    this.renderCurrentView();
  },

  shareStoreLocationWA() {
    const s = this.state.data.settings;
    const mapsUrl = `https://www.google.com/maps?q=${encodeURIComponent(s.mapLat || '-8.5833')},${encodeURIComponent(s.mapLng || '116.1167')}`;
    const msg = `*Lokasi Toko ${s.bizName || 'Arefa Mebel'}*
Alamat: ${s.bizAddress || '-'}
Google Maps: ${mapsUrl}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
  },

  openNewsDetail(id) {
    const n = this.state.data.news.find((x) => x.id === id);
    if (!n) return;
    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-2">
          <span class="text-[11px] font-semibold text-amber-800">${Utils.formatDate(n.date)} &bull; ${Utils.esc(n.author || 'Admin')}</span>
          <button onclick="App.closeModal()" class="text-stone-400 hover:text-stone-700 text-xl">&times;</button>
        </div>
        <h3 class="font-extrabold text-lg text-stone-900 mb-3">${Utils.esc(n.title)}</h3>
        <p class="text-sm text-stone-700 whitespace-pre-line leading-relaxed">${Utils.esc(n.content)}</p>
      </div>`);
  },

  openNewsModal() {
    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-3">
          <h3 class="font-extrabold text-base text-stone-900">Posting Berita / Info Terbaru</h3>
          <button onclick="App.closeModal()" class="text-stone-400 text-xl">&times;</button>
        </div>
        <form onsubmit="App.saveNews(event)" class="space-y-3">
          <input id="news-title" type="text" required placeholder="Judul Berita / Promo" class="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm" />
          <textarea id="news-content" rows="4" required placeholder="Isi informasi produk, stok baru, atau jadwal kirim..." class="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-sm"></textarea>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 text-white font-bold text-sm hover:bg-amber-900">Publikasikan</button>
        </form>
      </div>`);
  },

  async saveNews(e) {
    e.preventDefault();
    const u = this.state.currentUser;
    await this.upsertRecord('news', {
      id: Utils.uid('NWS'),
      title: document.getElementById('news-title').value.trim(),
      content: document.getElementById('news-content').value.trim(),
      date: Utils.today(),
      author: u ? u.name : 'Admin'
    });
    this.closeModal();
    this.renderCurrentView();
    this.toast('Berita dipublikasikan.', 'success');
  },

  async deleteNews(id) {
    await this.deleteRecord('news', id);
    this.renderCurrentView();
    this.toast('Berita dihapus.', 'info');
  },

  // Share Produk ke Status WA, Facebook & Medsos
  openShareProductModal(productId) {
    const p = this.state.data.products.find((x) => x.id === productId);
    const s = this.state.data.settings;
    if (!p) return;
    const shareText = `*${p.name}* (${p.category})
Harga: *${Utils.rp(p.price)}*
Stok: ${Number(p.stock) > 0 ? 'Ready' : 'Kosong'}
${p.description || ''}

Pesan di *${s.bizName || 'Arefa Mebel'}*:
${window.location.href}`;
    this.openModal(`
      <div class="p-5 space-y-4">
        <div class="flex items-center justify-between">
          <h3 class="font-extrabold text-base text-stone-900">Bagikan Produk</h3>
          <button onclick="App.closeModal()" class="text-stone-400 text-xl">&times;</button>
        </div>
        <div class="flex items-center gap-3 p-3 rounded-xl bg-stone-50 border border-stone-200">
          ${p.image ? `<img src="${p.image}" class="w-16 h-16 rounded-lg object-cover shrink-0" />` : `<div class="w-16 h-16 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-xs shrink-0">${Utils.esc(p.category)}</div>`}
          <div class="min-w-0">
            <p class="font-bold text-sm text-stone-900 truncate">${Utils.esc(p.name)}</p>
            <p class="font-extrabold text-sm text-amber-800">${Utils.rp(p.price)}</p>
            <p class="text-[11px] text-stone-500 truncate">${Utils.esc(p.description || '')}</p>
          </div>
        </div>
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <a href="https://wa.me/?text=${encodeURIComponent(shareText)}" target="_blank" rel="noopener" class="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold text-center">
            Status / Chat WA
          </a>
          <a href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(window.location.href)}&quote=${encodeURIComponent(shareText)}" target="_blank" rel="noopener" class="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold text-center">
            Facebook
          </a>
          <button onclick="App.nativeShareProduct('${p.id}')" class="py-2.5 px-3 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold text-center">
            Medsos / Gambar
          </button>
        </div>
      </div>`);
  },

  async nativeShareProduct(productId) {
    const p = this.state.data.products.find((x) => x.id === productId);
    const s = this.state.data.settings;
    if (!p) return;
    const text = `${p.name} - ${Utils.rp(p.price)}
${p.description || ''}
${s.bizName || 'Arefa Mebel'}`;
    try {
      if (navigator.share) {
        const shareData = { title: p.name, text, url: window.location.href };
        if (p.image && p.image.startsWith('data:image')) {
          const res = await fetch(p.image);
          const blob = await res.blob();
          const file = new File([blob], `${p.name.replace(/\s+/g, '_')}.jpg`, { type: blob.type });
          if (navigator.canShare && navigator.canShare({ files: [file] })) {
            shareData.files = [file];
          }
        }
        await navigator.share(shareData);
        return;
      }
    } catch {}
    await navigator.clipboard.writeText(text);
    this.toast('Deskripsi & harga produk disalin!', 'success');
  },

  // Keranjang & Pemesanan Konsumen (Memunculkan Barcode Bayar Setelah Order!)
  addToCart(productId, openModalAfter = false) {
    const p = this.state.data.products.find((x) => x.id === productId);
    if (!p || Number(p.stock) <= 0) return;
    const existing = this.state.cart.find((c) => c.productId === productId);
    if (existing) {
      if (existing.qty < Number(p.stock)) existing.qty += 1;
    } else {
      this.state.cart.push({ productId: p.id, name: p.name, price: Number(p.price), qty: 1 });
    }
    localStorage.setItem('arefa_cart', JSON.stringify(this.state.cart));
    this.renderShell();
    if (openModalAfter) this.openCartModal();
    else this.toast('Ditambahkan ke pesanan.', 'success');
  },

  updateCartQty(productId, delta) {
    const idx = this.state.cart.findIndex((c) => c.productId === productId);
    if (idx < 0) return;
    const p = this.state.data.products.find((x) => x.id === productId);
    const maxStock = p ? Number(p.stock) : 999;
    this.state.cart[idx].qty += delta;
    if (this.state.cart[idx].qty <= 0) this.state.cart.splice(idx, 1);
    else if (this.state.cart[idx].qty > maxStock) this.state.cart[idx].qty = maxStock;
    localStorage.setItem('arefa_cart', JSON.stringify(this.state.cart));
    this.renderShell();
    this.openCartModal();
  },

  openCartModal() {
    const total = this.state.cart.reduce((s, i) => s + i.price * i.qty, 0);
    this.openModal(`
      <div class="p-5 space-y-4">
        <div class="flex items-center justify-between border-b border-stone-200 pb-3">
          <h3 class="font-extrabold text-base text-stone-900">Form Pemesanan Langsung</h3>
          <button onclick="App.closeModal()" class="text-stone-400 text-xl">&times;</button>
        </div>
        ${this.state.cart.length === 0 ? '<p class="text-sm text-stone-500 py-6 text-center">Belum ada produk dipilih.</p>' : `
          <div class="space-y-2 max-h-48 overflow-y-auto pr-1">
            ${this.state.cart.map((item) => `
              <div class="flex items-center justify-between p-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs">
                <div class="min-w-0 pr-2">
                  <p class="font-bold text-stone-900 truncate">${Utils.esc(item.name)}</p>
                  <p class="text-amber-800 font-semibold">${Utils.rp(item.price)}</p>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                  <button onclick="App.updateCartQty('${item.productId}', -1)" class="w-6 h-6 rounded-lg bg-white border border-stone-300 font-bold">-</button>
                  <span class="w-6 text-center font-bold">${item.qty}</span>
                  <button onclick="App.updateCartQty('${item.productId}', 1)" class="w-6 h-6 rounded-lg bg-white border border-stone-300 font-bold">+</button>
                </div>
              </div>`).join('')}
          </div>
          <div class="flex items-center justify-between px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-200">
            <span class="text-xs font-bold text-amber-950">Total Pembayaran</span>
            <span class="text-base font-extrabold text-amber-900 tabular-nums">${Utils.rp(total)}</span>
          </div>
          <form onsubmit="App.submitConsumerOrder(event)" class="space-y-3">
            <input id="ord-name" type="text" required placeholder="Nama Lengkap Pemesan" class="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs" />
            <input id="ord-phone" type="tel" required placeholder="Nomor WhatsApp (Contoh: 0812...)" class="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs" />
            <input id="ord-address" type="text" required placeholder="Alamat Pengiriman Lengkap" class="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs" />
            <select id="ord-method" class="w-full px-3.5 py-2 rounded-xl border border-stone-300 text-xs bg-white">
              <option value="QRIS / Transfer">Bayar QRIS / Transfer (Tampilkan Barcode)</option>
              <option value="COD / Bayar di Tempat">COD / Bayar di Tempat</option>
              <option value="DP / Kredit">DP / Pembayaran Bertahap</option>
            </select>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 hover:bg-amber-900 text-white font-bold text-xs shadow-sm">
              Konfirmasi Pesanan &amp; Tampilkan Pembayaran
            </button>
          </form>
        `}
      </div>`);
  },

  async submitConsumerOrder(e) {
    e.preventDefault();
    if (this.state.cart.length === 0) return;
    const custName = document.getElementById('ord-name').value.trim();
    const custPhone = document.getElementById('ord-phone').value.trim();
    const custAddress = document.getElementById('ord-address').value.trim();
    const method = document.getElementById('ord-method').value;
    const total = this.state.cart.reduce((s, i) => s + i.price * i.qty, 0);
    const invoiceNo = `INV-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;
    const isPaid = method === 'QRIS / Transfer';

    // 1. Catat Transaksi
    const tx = await this.upsertRecord('transactions', {
      id: Utils.uid('TRX'),
      invoiceNo,
      date: Utils.today(),
      type: 'income',
      category: 'Penjualan Online Shop',
      description: `Order Web: ${this.state.cart.map((i) => `${i.name} (${i.qty}x)`).join(', ')}`,
      itemsJson: JSON.stringify(this.state.cart),
      amount: total,
      paidAmount: isPaid ? total : 0,
      paymentMethod: method,
      status: isPaid ? 'Menunggu Konfirmasi QRIS' : 'Belum Lunas',
      customerName: custName,
      customerPhone: custPhone,
      createdBy: 'Website Shop'
    });

    // 2. Jika bukan lunas langsung, catat di daftar piutang
    if (!isPaid) {
      await this.upsertRecord('debts', {
        id: Utils.uid('DBT'),
        invoiceNo,
        type: 'piutang',
        personName: custName,
        phone: custPhone,
        description: `Order Web (${method}) - ${custAddress}`,
        totalAmount: total,
        paidAmount: 0,
        remainingAmount: total,
        dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        status: 'Belum Lunas'
      });
    }

    // 3. Simpan / Update Data Nasabah
    const existingCust = this.state.data.customers.find((c) => Utils.cleanPhone(c.phone) === Utils.cleanPhone(custPhone));
    await this.upsertRecord('customers', {
      id: existingCust ? existingCust.id : Utils.uid('CST'),
      name: custName,
      phone: custPhone,
      address: custAddress,
      totalOrders: (existingCust ? Number(existingCust.totalOrders) : 0) + 1,
      totalSpent: (existingCust ? Number(existingCust.totalSpent) : 0) + total,
      lastOrderDate: Utils.today()
    });

    // 4. Potong Stok & Cek Peringatan Stok Menipis
    for (const item of this.state.cart) {
      const prod = this.state.data.products.find((p) => p.id === item.productId);
      if (prod) {
        const newStock = Math.max(0, Number(prod.stock) - item.qty);
        await this.upsertRecord('products', { ...prod, stock: newStock });
        if (newStock <= Number(prod.minStock || 2)) {
          this.triggerLowStockAlert(prod.name, newStock, prod.unit || 'Unit');
        }
      }
    }

    const orderedItemsText = this.state.cart.map((i) => `- ${i.name} (${i.qty}x) = ${Utils.rp(i.price * i.qty)}`).join('\n');
    this.state.cart = [];
    localStorage.setItem('arefa_cart', '[]');
    this.renderShell();
    this.renderCurrentView();

    // 5. Tampilkan QR Code Pembayaran Toko + Tombol Otomatis ke WA Akunting
    const s = this.state.data.settings;
    const waMsg = `*PESANAN BARU - ${s.bizName || 'AREFA MEBEL'}*
No. Kwitansi: *${invoiceNo}*
Nama: ${custName}
No. WA: ${custPhone}
Alamat: ${custAddress}
Metode: ${method}

*Rincian Pesanan:*
${orderedItemsText}

*Total: ${Utils.rp(total)}*`;
    const accPhone = s.accountingPhone || s.bizPhone || '';

    // Kirim WA API otomatis jika token tersedia
    if (CFG.WA_API_URL && CFG.WA_API_TOKEN && accPhone) {
      Utils.sendWhatsApp(accPhone, waMsg, false);
    }

    this.openModal(`
      <div class="p-5 text-center space-y-3.5">
        <div class="w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto font-extrabold text-xl">&#10003;</div>
        <div>
          <h3 class="font-extrabold text-base text-stone-900">Pesanan Berhasil Dicatat!</h3>
          <p class="text-xs text-stone-500">Kode Kwitansi: <strong class="text-stone-900">${invoiceNo}</strong></p>
        </div>

        <div class="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 space-y-2">
          <p class="text-xs font-extrabold text-amber-950 uppercase">Scan Barcode / QRIS Pembayaran</p>
          ${s.paymentBarcode
            ? `<img src="${s.paymentBarcode}" alt="QRIS Pembayaran" class="w-48 h-48 object-contain mx-auto rounded-xl border border-stone-200 bg-white p-2" />`
            : `<div class="py-4 flex flex-col items-center">${Utils.renderCodeSVG(invoiceNo, 130)}<span class="text-[11px] text-stone-600 mt-1">${Utils.esc(s.paymentBankInfo || 'QRIS / Transfer Arefa Mebel')}</span></div>`}
          <div class="text-sm font-extrabold text-amber-900">${Utils.rp(total)}</div>
          <p class="text-[11px] text-stone-600">${Utils.esc(s.paymentBankInfo || '')}</p>
        </div>

        <div class="pt-1 flex flex-col gap-2">
          <a href="https://wa.me/${Utils.cleanPhone(accPhone)}?text=${encodeURIComponent(waMsg)}" target="_blank" rel="noopener" class="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2">
            Kirim Pesanan ke WhatsApp Akunting
          </a>
          <button onclick="App.printReceiptById('${tx.id}')" class="w-full py-2 rounded-xl border border-stone-300 text-stone-700 font-bold text-xs hover:bg-stone-50">
            Cetak / Simpan Kwitansi Ber-Barcode
          </button>
        </div>
      </div>`);
  },

  triggerLowStockAlert(productName, remaining, unit) {
    const s = this.state.data.settings;
    const targetPhone = s.accountingPhone || s.bizPhone;
    const msg = `*PERINGATAN STOK MENIPIS - ${s.bizName || 'AREFA MEBEL'}*
Barang: *${productName}*
Sisa Stok: *${remaining} ${unit}*
Segera lakukan restok / produksi.`;
    this.toast(`Stok menipis: ${productName} (${remaining} ${unit})`, 'warning');
    if (targetPhone && CFG.WA_API_URL && CFG.WA_API_TOKEN) {
      Utils.sendWhatsApp(targetPhone, msg, false);
    }
  },

  // --- MENU LIVE SCORE BOLA EROPA & INDONESIA ---
  renderLiveScoreView(container) {
    const leagues = [
      { id: 'idn.1', label: 'Liga 1 Indonesia' },
      { id: 'eng.1', label: 'Premier League' },
      { id: 'esp.1', label: 'La Liga' },
      { id: 'ita.1', label: 'Serie A' },
      { id: 'ger.1', label: 'Bundesliga' },
      { id: 'uefa.champions', label: 'Champions League' }
    ];

    container.innerHTML = `
      <div class="space-y-4">
        <div class="glass-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="font-extrabold text-base sm:text-lg text-stone-900 flex items-center gap-2">
              <span class="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse"></span> Live Score Sepak Bola
            </h2>
            <p class="text-xs text-stone-500">Liga Indonesia &amp; Kompetisi Utama Eropa</p>
          </div>
          <button onclick="App.fetchLiveScores('${this.state.liveLeague}', true)" class="px-3.5 py-2 rounded-xl bg-amber-800 text-white text-xs font-bold hover:bg-amber-900 self-start sm:self-auto">
            Refresh Skor
          </button>
        </div>

        <div class="flex items-center gap-1.5 overflow-x-auto pb-1">
          ${leagues.map((lg) => `
            <button onclick="App.fetchLiveScores('${lg.id}')" class="px-3.5 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition ${this.state.liveLeague === lg.id ? 'bg-stone-900 text-white shadow-xs' : 'glass-card text-stone-700 hover:bg-stone-100'}">
              ${lg.label}
            </button>`).join('')}
        </div>

        <div id="livescore-grid" class="grid grid-cols-1 md:grid-cols-2 gap-3">
          ${this.state.liveLoading
            ? '<div class="col-span-full glass-card rounded-2xl p-8 text-center text-xs font-semibold text-stone-500">Memuat jadwal &amp; skor pertandingan...</div>'
            : this.renderLiveMatchesCards()}
        </div>
      </div>`;
  },

  renderLiveMatchesCards() {
    const matches = this.state.liveMatches;
    if (!matches || matches.length === 0) {
      return '<div class="col-span-full glass-card rounded-2xl p-8 text-center text-xs text-stone-500">Tidak ada jadwal pertandingan aktif hari ini untuk liga terpilih.</div>';
    }
    return matches.map((m) => `
      <div class="glass-card rounded-2xl p-4 flex items-center justify-between gap-3 border border-stone-200/80">
        <div class="flex-1 min-w-0 space-y-2">
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2 min-w-0">
              ${m.homeLogo ? `<img src="${m.homeLogo}" class="w-5 h-5 object-contain" />` : ''}
              <span class="font-bold text-xs sm:text-sm text-stone-900 truncate">${Utils.esc(m.homeName)}</span>
            </div>
            <span class="font-extrabold text-sm sm:text-base tabular-nums text-stone-900">${Utils.esc(m.homeScore)}</span>
          </div>
          <div class="flex items-center justify-between">
            <div class="flex items-center gap-2 min-w-0">
              ${m.awayLogo ? `<img src="${m.awayLogo}" class="w-5 h-5 object-contain" />` : ''}
              <span class="font-bold text-xs sm:text-sm text-stone-900 truncate">${Utils.esc(m.awayName)}</span>
            </div>
            <span class="font-extrabold text-sm sm:text-base tabular-nums text-stone-900">${Utils.esc(m.awayScore)}</span>
          </div>
        </div>
        <div class="pl-3 border-l border-stone-200 text-right shrink-0">
          <span class="inline-block px-2 py-0.5 rounded-full text-[10px] font-extrabold ${m.isLive ? 'bg-rose-100 text-rose-700 animate-pulse' : 'bg-stone-100 text-stone-600'}">
            ${Utils.esc(m.statusText)}
          </span>
          <p class="text-[10px] text-stone-400 mt-1">${Utils.esc(m.dateText)}</p>
        </div>
      </div>`).join('');
  },

  async fetchLiveScores(leagueCode, notify = false) {
    this.state.liveLeague = leagueCode;
    this.state.liveLoading = true;
    this.renderCurrentView();
    try {
      const res = await fetch(`https://site.api.espn.com/apis/site/v2/sports/soccer/${leagueCode}/scoreboard`);
      const data = await res.json();
      const events = data.events || [];
      this.state.liveMatches = events.map((ev) => {
        const comp = ev.competitions && ev.competitions[0];
        const home = comp?.competitors?.find((c) => c.homeAway === 'home') || {};
        const away = comp?.competitors?.find((c) => c.homeAway === 'away') || {};
        const state = ev.status?.type?.state || 'pre';
        return {
          homeName: home.team?.shortDisplayName || home.team?.name || 'Home',
          awayName: away.team?.shortDisplayName || away.team?.name || 'Away',
          homeLogo: home.team?.logo || '',
          awayLogo: away.team?.logo || '',
          homeScore: state === 'pre' ? '-' : (home.score ?? '0'),
          awayScore: state === 'pre' ? '-' : (away.score ?? '0'),
          isLive: state === 'in',
          statusText: ev.status?.type?.shortDetail || 'Terjadwal',
          dateText: Utils.formatDate(ev.date)
        };
      });
      localStorage.setItem(`arefa_score_${leagueCode}`, JSON.stringify(this.state.liveMatches));
      if (notify) this.toast('Skor pertandingan diperbarui.', 'success');
    } catch {
      try {
        this.state.liveMatches = JSON.parse(localStorage.getItem(`arefa_score_${leagueCode}`) || '[]');
      } catch {
        this.state.liveMatches = [];
      }
      if (this.state.liveMatches.length === 0) {
        this.state.liveMatches = [
          { homeName: 'Persib Bandung', awayName: 'Persija Jakarta', homeScore: '2', awayScore: '1', isLive: false, statusText: 'FT', dateText: Utils.today() },
          { homeName: 'Bali United', awayName: 'Persebaya', homeScore: '1', awayScore: '1', isLive: false, statusText: 'FT', dateText: Utils.today() }
        ];
      }
    } finally {
      this.state.liveLoading = false;
      this.renderCurrentView();
    }
  },


  // --------------------------------------------------------------------------
  // 7. REAL-TIME FINANCIAL DASHBOARD, POS/KASIR, BRILINK & STOK
  // --------------------------------------------------------------------------
  computeFinancialSummary() {
    const txs = this.state.data.transactions || [];
    const debts = this.state.data.debts || [];
    const brilinks = this.state.data.brilink || [];

    const totalIncome = txs
      .filter((t) => t.type === 'income')
      .reduce((sum, t) => sum + (Number(t.paidAmount !== undefined && t.paidAmount !== '' ? t.paidAmount : t.amount) || 0), 0);

    const brilinkProfit = brilinks.reduce((sum, b) => sum + (Number(b.adminFee) || 0), 0);
    const grandIncome = totalIncome + brilinkProfit;

    const totalExpense = txs
      .filter((t) => t.type === 'expense')
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);

    const balance = grandIncome - totalExpense;

    const totalReceivable = debts
      .filter((d) => d.type === 'piutang' && d.status !== 'Lunas')
      .reduce((sum, d) => sum + (Number(d.remainingAmount) || 0), 0);

    const totalPayable = debts
      .filter((d) => d.type === 'hutang' && d.status !== 'Lunas')
      .reduce((sum, d) => sum + (Number(d.remainingAmount) || 0), 0);

    return { grandIncome, totalExpense, balance, totalReceivable, totalPayable, brilinkProfit };
  },

  renderDashboardView(container) {
    const fin = this.computeFinancialSummary();
    const s = this.state.data.settings;
    const lowStockItems = this.state.data.products.filter((p) => Number(p.stock) <= Number(p.minStock || 2));
    const recentTxs = [...this.state.data.transactions].slice(0, 6);
    const currentMonth = Utils.today().slice(0, 7);
    const monthBudgets = this.state.data.budgets.filter((b) => b.month === currentMonth);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 class="font-extrabold text-lg sm:text-xl text-stone-900">Ringkasan Keuangan Real-Time</h2>
            <p class="text-xs text-stone-500">${Utils.esc(s.bizName || 'Arefa Mebel')} &bull; ${Utils.formatDate(Utils.today())}</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <button onclick="App.openPaymentBarcodeModal()" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-800 hover:bg-amber-900 text-white text-xs font-bold shadow-xs">
              ${this.getIcon('qr')}
              <span>Barcode Bayar</span>
            </button>
            <button onclick="App.navigate('pos_kasir')" class="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold shadow-xs">
              + Transaksi Kasir
            </button>
          </div>
        </div>

        <!-- 4 KPI Cards -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          <div class="glass-card rounded-2xl p-4 border-l-4 border-l-emerald-600">
            <span class="text-[11px] font-bold uppercase tracking-wider text-stone-500">Total Pemasukan</span>
            <div class="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">${Utils.rp(fin.grandIncome)}</div>
            <p class="text-[11px] text-stone-400 mt-1">Termasuk Admin BRILink ${Utils.rp(fin.brilinkProfit)}</p>
          </div>
          <div class="glass-card rounded-2xl p-4 border-l-4 border-l-rose-600">
            <span class="text-[11px] font-bold uppercase tracking-wider text-stone-500">Total Pengeluaran</span>
            <div class="mt-1 text-xl font-extrabold text-rose-700 tabular-nums">${Utils.rp(fin.totalExpense)}</div>
            <p class="text-[11px] text-stone-400 mt-1">Operasional, Gaji &amp; Bahan</p>
          </div>
          <div class="glass-card rounded-2xl p-4 border-l-4 border-l-amber-600">
            <span class="text-[11px] font-bold uppercase tracking-wider text-stone-500">Sisa Saldo Kas/Usaha</span>
            <div class="mt-1 text-xl font-extrabold text-stone-900 tabular-nums">${Utils.rp(fin.balance)}</div>
            <p class="text-[11px] text-stone-400 mt-1">Arus kas bersih berjalan</p>
          </div>
          <div class="glass-card rounded-2xl p-4 border-l-4 border-l-purple-600">
            <span class="text-[11px] font-bold uppercase tracking-wider text-stone-500">Piutang / Hutang Aktif</span>
            <div class="mt-1 text-xl font-extrabold text-purple-800 tabular-nums">${Utils.rp(fin.totalReceivable)}</div>
            <p class="text-[11px] text-stone-400 mt-1">Hutang Usaha: ${Utils.rp(fin.totalPayable)}</p>
          </div>
        </div>

        ${lowStockItems.length > 0 ? `
          <div class="rounded-2xl bg-amber-50 border border-amber-300 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div class="flex items-center gap-2.5">
              <span class="px-2 py-1 rounded-lg bg-amber-600 text-white text-xs font-extrabold">STOK MENIPIS</span>
              <span class="text-xs font-semibold text-amber-950">${lowStockItems.map((i) => `${i.name} (${i.stock} ${i.unit || 'Unit'})`).join(', ')}</span>
            </div>
            <button onclick="App.navigate('stok')" class="text-xs font-bold text-amber-900 underline self-start sm:self-auto">Kelola Stok &rarr;</button>
          </div>` : ''}

        <!-- Anggaran & Transaksi Terbaru -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="glass-card rounded-2xl p-4 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="font-extrabold text-sm text-stone-900">Penyaluran Dana &amp; Anggaran (${currentMonth})</h3>
              <button onclick="App.navigate('keuangan_rutin')" class="text-xs font-bold text-amber-800 hover:underline">Atur Anggaran</button>
            </div>
            ${monthBudgets.length === 0 ? '<p class="text-xs text-stone-500 py-4">Belum ada alokasi anggaran bulan ini.</p>' : `
              <div class="space-y-3">
                ${monthBudgets.map((b) => {
                  const spent = this.state.data.transactions
                    .filter((t) => t.type === 'expense' && t.category === b.category && String(t.date).startsWith(currentMonth))
                    .reduce((s, t) => s + (Number(t.amount) || 0), 0);
                  const alloc = Number(b.allocated) || 1;
                  const pct = Math.min(100, Math.round((spent / alloc) * 100));
                  return `
                    <div>
                      <div class="flex justify-between text-xs font-semibold mb-1">
                        <span>${Utils.esc(b.category)}</span>
                        <span class="tabular-nums">${Utils.rp(spent)} / ${Utils.rp(alloc)} (${pct}%)</span>
                      </div>
                      <div class="w-full h-2 rounded-full bg-stone-200 overflow-hidden">
                        <div class="h-full rounded-full ${pct >= 90 ? 'bg-rose-600' : 'bg-amber-700'}" style="width:${pct}%"></div>
                      </div>
                    </div>`;
                }).join('')}
              </div>`}
          </div>

          <div class="glass-card rounded-2xl p-4 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="font-extrabold text-sm text-stone-900">Transaksi Terakhir</h3>
              <button onclick="App.navigate('pos_kasir')" class="text-xs font-bold text-amber-800 hover:underline">Semua Kwitansi</button>
            </div>
            <div class="divide-y divide-stone-100">
              ${recentTxs.length === 0 ? '<p class="text-xs text-stone-500 py-4">Belum ada transaksi.</p>' : recentTxs.map((t) => `
                <div class="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div class="min-w-0">
                    <p class="font-bold text-stone-900 truncate">${Utils.esc(t.description || t.category)}</p>
                    <p class="text-[11px] text-stone-400">${Utils.esc(t.invoiceNo || '-')} &bull; ${Utils.formatDate(t.date)}</p>
                  </div>
                  <div class="text-right shrink-0">
                    <p class="font-extrabold tabular-nums ${t.type === 'income' ? 'text-emerald-700' : 'text-rose-700'}">
                      ${t.type === 'income' ? '+' : '-'}${Utils.rp(t.amount)}
                    </p>
                    <button onclick="App.printReceiptById('${t.id}')" class="text-[10px] font-bold text-amber-800 hover:underline">Kwitansi</button>
                  </div>
                </div>`).join('')}
            </div>
          </div>
        </div>
      </div>`;
  },

  openPaymentBarcodeModal() {
    const s = this.state.data.settings;
    this.openModal(`
      <div class="p-5 text-center space-y-3">
        <div class="flex items-center justify-between">
          <h3 class="font-extrabold text-base text-stone-900">Barcode Pembayaran Toko</h3>
          <button onclick="App.closeModal()" class="text-stone-400 text-xl">&times;</button>
        </div>
        <div class="p-4 rounded-2xl bg-amber-50 border border-amber-200">
          ${s.paymentBarcode
            ? `<img src="${s.paymentBarcode}" class="w-56 h-56 object-contain mx-auto rounded-xl bg-white p-2 border border-stone-200" />`
            : `<div class="py-6">${Utils.renderCodeSVG(s.bizName || 'AREFA MEBEL', 150)}</div>`}
          <p class="font-extrabold text-sm text-stone-900 mt-3">${Utils.esc(s.bizName || 'Arefa Mebel')}</p>
          <p class="text-xs text-stone-600">${Utils.esc(s.paymentBankInfo || 'QRIS / Transfer Rekening Usaha')}</p>
        </div>
      </div>`, 'max-w-sm');
  },

  // --- KASIR / POS & KWITANSI BER-BARCODE + PRINTER THERMAL ---
  posCart: [],

  renderPOSView(container) {
    const products = this.state.data.products;
    const txs = this.state.data.transactions.filter((t) => t.type === 'income').slice(0, 15);
    const total = this.posCart.reduce((s, i) => s + i.price * i.qty, 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="font-extrabold text-lg text-stone-900">Kasir POS &amp; Kwitansi Ber-Barcode</h2>
          <div class="flex items-center gap-2">
            <button onclick="App.openPaymentBarcodeModal()" class="px-3 py-1.5 rounded-xl bg-amber-100 text-amber-900 text-xs font-bold">Tampilkan QR Bayar</button>
            <button onclick="App.navigate('scan_validasi')" class="px-3 py-1.5 rounded-xl bg-stone-900 text-white text-xs font-bold">Scan Validasi Kwitansi</button>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <!-- Pilihan Produk -->
          <div class="lg:col-span-7 glass-card rounded-2xl p-4 space-y-3">
            <div class="flex items-center justify-between">
              <h3 class="font-bold text-sm text-stone-900">Pilih Barang / Mebel / Galam</h3>
              <button onclick="App.openCustomPOSItemModal()" class="text-xs font-bold text-amber-800 hover:underline">+ Item Custom</button>
            </div>
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[380px] overflow-y-auto pr-1">
              ${products.map((p) => `
                <button onclick="App.addPosItem('${p.id}')" ${Number(p.stock) <= 0 ? 'disabled' : ''} class="text-left p-3 rounded-xl border border-stone-200 bg-white hover:border-amber-600 transition flex items-center justify-between gap-2 ${Number(p.stock) <= 0 ? 'opacity-50 cursor-not-allowed' : ''}">
                  <div class="min-w-0">
                    <p class="font-bold text-xs text-stone-900 truncate">${Utils.esc(p.name)}</p>
                    <p class="text-[11px] text-amber-800 font-bold">${Utils.rp(p.price)}</p>
                  </div>
                  <span class="px-2 py-0.5 rounded-lg text-[10px] font-bold ${Number(p.stock) > 0 ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'} shrink-0">
                    Stok: ${p.stock}
                  </span>
                </button>`).join('')}
            </div>
          </div>

          <!-- Keranjang Kasir -->
          <div class="lg:col-span-5 glass-card rounded-2xl p-4 space-y-3">
            <h3 class="font-bold text-sm text-stone-900">Rincian Transaksi Kasir</h3>
            <div class="space-y-2 max-h-44 overflow-y-auto">
              ${this.posCart.length === 0 ? '<p class="text-xs text-stone-400 py-4 text-center">Klik barang untuk menambahkan.</p>' : this.posCart.map((item, idx) => `
                <div class="flex items-center justify-between p-2 rounded-xl bg-stone-50 border border-stone-200 text-xs">
                  <div class="min-w-0 pr-2">
                    <p class="font-bold truncate">${Utils.esc(item.name)}</p>
                    <p class="text-stone-500">${Utils.rp(item.price)} x ${item.qty}</p>
                  </div>
                  <div class="flex items-center gap-1 shrink-0">
                    <button onclick="App.changePosQty(${idx}, -1)" class="w-6 h-6 rounded bg-white border font-bold">-</button>
                    <button onclick="App.changePosQty(${idx}, 1)" class="w-6 h-6 rounded bg-white border font-bold">+</button>
                  </div>
                </div>`).join('')}
            </div>
            <div class="p-3 rounded-xl bg-amber-50 border border-amber-200 flex justify-between items-center">
              <span class="text-xs font-bold text-amber-950">Total Tagihan</span>
              <span class="text-base font-extrabold text-amber-900 tabular-nums">${Utils.rp(total)}</span>
            </div>
            <form onsubmit="App.submitPOSTransaction(event)" class="space-y-2.5">
              <input id="pos-cust-name" type="text" required placeholder="Nama Pelanggan / Nasabah" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs" />
              <input id="pos-cust-phone" type="tel" required placeholder="No. WhatsApp Pelanggan (untuk kirim kwitansi)" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs" />
              <div class="grid grid-cols-2 gap-2">
                <select id="pos-method" class="px-3 py-2 rounded-xl border border-stone-300 text-xs bg-white">
                  <option value="Tunai">Tunai</option>
                  <option value="QRIS / Transfer">QRIS / Transfer</option>
                  <option value="BRILink">BRILink</option>
                </select>
                <select id="pos-status" onchange="document.getElementById('pos-dp-wrap').classList.toggle('hidden', this.value==='Lunas')" class="px-3 py-2 rounded-xl border border-stone-300 text-xs bg-white">
                  <option value="Lunas">Lunas</option>
                  <option value="Hutang / DP">Hutang / DP</option>
                </select>
              </div>
              <div id="pos-dp-wrap" class="hidden grid grid-cols-2 gap-2">
                <input id="pos-dp-amount" type="number" min="0" placeholder="Nominal DP Dibayar" class="px-3 py-2 rounded-xl border border-stone-300 text-xs" />
                <input id="pos-due-date" type="date" value="${new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)}" class="px-3 py-2 rounded-xl border border-stone-300 text-xs" />
              </div>
              <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 hover:bg-amber-900 text-white font-bold text-xs shadow-sm">
                Simpan &amp; Terbitkan Kwitansi
              </button>
            </form>
          </div>
        </div>

        <!-- Riwayat Kwitansi -->
        <div class="glass-card rounded-2xl p-4">
          <h3 class="font-extrabold text-sm text-stone-900 mb-3">Riwayat Kwitansi Penjualan</h3>
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="border-b border-stone-200 text-stone-500">
                <tr>
                  <th class="py-2 pr-3">No. Kwitansi</th>
                  <th class="py-2 pr-3">Pelanggan &amp; WA</th>
                  <th class="py-2 pr-3">Total</th>
                  <th class="py-2 pr-3">Status</th>
                  <th class="py-2 text-right">Aksi Cetak / WA</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-stone-100">
                ${txs.map((t) => `
                  <tr>
                    <td class="py-2.5 pr-3 font-mono font-bold text-stone-900">${Utils.esc(t.invoiceNo || t.id)}</td>
                    <td class="py-2.5 pr-3">
                      <div class="font-bold text-stone-800">${Utils.esc(t.customerName || '-')}</div>
                      <div class="text-[11px] text-stone-400">${Utils.esc(t.customerPhone || '-')}</div>
                    </td>
                    <td class="py-2.5 pr-3 font-extrabold tabular-nums">${Utils.rp(t.amount)}</td>
                    <td class="py-2.5 pr-3">
                      <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${t.status === 'Lunas' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${Utils.esc(t.status)}</span>
                    </td>
                    <td class="py-2.5 text-right space-x-1 whitespace-nowrap">
                      <button onclick="App.printReceiptById('${t.id}')" class="px-2 py-1 rounded-lg bg-stone-900 text-white text-[11px] font-bold">Cetak</button>
                      <button onclick="App.printReceiptThermalById('${t.id}')" class="px-2 py-1 rounded-lg bg-amber-800 text-white text-[11px] font-bold">Thermal</button>
                      <button onclick="App.sendReceiptToCustomerWA('${t.id}')" class="px-2 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold">Kirim WA</button>
                    </td>
                  </tr>`).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;
  },

  addPosItem(prodId) {
    const p = this.state.data.products.find((x) => x.id === prodId);
    if (!p || Number(p.stock) <= 0) return;
    const found = this.posCart.find((c) => c.productId === prodId);
    if (found) {
      if (found.qty < Number(p.stock)) found.qty += 1;
    } else {
      this.posCart.push({ productId: p.id, name: p.name, price: Number(p.price), qty: 1 });
    }
    this.renderCurrentView();
  },

  openCustomPOSItemModal() {
    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-3">
          <h3 class="font-extrabold text-sm">Tambah Item Custom Kasir</h3>
          <button onclick="App.closeModal()" class="text-xl text-stone-400">&times;</button>
        </div>
        <form onsubmit="App.addCustomPOSItem(event)" class="space-y-3">
          <input id="cust-item-name" type="text" required placeholder="Nama Barang / Jasa" class="w-full px-3 py-2 rounded-xl border text-xs" />
          <div class="grid grid-cols-2 gap-2">
            <input id="cust-item-price" type="number" required min="1" placeholder="Harga Satuan" class="px-3 py-2 rounded-xl border text-xs" />
            <input id="cust-item-qty" type="number" required min="1" value="1" placeholder="Qty" class="px-3 py-2 rounded-xl border text-xs" />
          </div>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 text-white font-bold text-xs">Tambahkan</button>
        </form>
      </div>`);
  },

  addCustomPOSItem(e) {
    e.preventDefault();
    this.posCart.push({
      productId: null,
      name: document.getElementById('cust-item-name').value.trim(),
      price: Number(document.getElementById('cust-item-price').value),
      qty: Number(document.getElementById('cust-item-qty').value)
    });
    this.closeModal();
    this.renderCurrentView();
  },

  changePosQty(idx, delta) {
    if (!this.posCart[idx]) return;
    this.posCart[idx].qty += delta;
    if (this.posCart[idx].qty <= 0) this.posCart.splice(idx, 1);
    this.renderCurrentView();
  },

  async submitPOSTransaction(e) {
    e.preventDefault();
    if (this.posCart.length === 0) {
      this.toast('Pilih minimal 1 item transaksi.', 'warning');
      return;
    }
    const custName = document.getElementById('pos-cust-name').value.trim();
    const custPhone = document.getElementById('pos-cust-phone').value.trim();
    const method = document.getElementById('pos-method').value;
    const statusChoice = document.getElementById('pos-status').value;
    const total = this.posCart.reduce((s, i) => s + i.price * i.qty, 0);
    const isLunas = statusChoice === 'Lunas';
    const paidAmount = isLunas ? total : Math.min(total, Number(document.getElementById('pos-dp-amount').value || 0));
    const remaining = total - paidAmount;
    const dueDate = document.getElementById('pos-due-date').value || Utils.today();
    const invoiceNo = `INV-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    const tx = await this.upsertRecord('transactions', {
      id: Utils.uid('TRX'),
      invoiceNo,
      date: Utils.today(),
      type: 'income',
      category: 'Penjualan Toko',
      description: this.posCart.map((i) => `${i.name} (${i.qty}x)`).join(', '),
      itemsJson: JSON.stringify(this.posCart),
      amount: total,
      paidAmount,
      paymentMethod: method,
      status: remaining <= 0 ? 'Lunas' : 'Belum Lunas',
      customerName: custName,
      customerPhone: custPhone,
      createdBy: this.state.currentUser ? this.state.currentUser.name : 'Kasir'
    });

    if (remaining > 0) {
      await this.upsertRecord('debts', {
        id: Utils.uid('DBT'),
        invoiceNo,
        type: 'piutang',
        personName: custName,
        phone: custPhone,
        description: `Sisa tagihan ${invoiceNo}`,
        totalAmount: total,
        paidAmount,
        remainingAmount: remaining,
        dueDate,
        status: 'Belum Lunas'
      });
    }

    // Update customer directory
    const existingCust = this.state.data.customers.find((c) => Utils.cleanPhone(c.phone) === Utils.cleanPhone(custPhone));
    await this.upsertRecord('customers', {
      id: existingCust ? existingCust.id : Utils.uid('CST'),
      name: custName,
      phone: custPhone,
      address: existingCust ? existingCust.address : '-',
      totalOrders: (existingCust ? Number(existingCust.totalOrders) : 0) + 1,
      totalSpent: (existingCust ? Number(existingCust.totalSpent) : 0) + total,
      lastOrderDate: Utils.today()
    });

    // Deduct stock
    for (const item of this.posCart) {
      if (!item.productId) continue;
      const prod = this.state.data.products.find((p) => p.id === item.productId);
      if (prod) {
        const newStock = Math.max(0, Number(prod.stock) - item.qty);
        await this.upsertRecord('products', { ...prod, stock: newStock });
        if (newStock <= Number(prod.minStock || 2)) {
          this.triggerLowStockAlert(prod.name, newStock, prod.unit || 'Unit');
        }
      }
    }

    this.posCart = [];
    this.renderCurrentView();
    this.toast(`Kwitansi ${invoiceNo} berhasil dibuat.`, 'success');
    this.printReceiptById(tx.id);
  },

  printReceiptById(txId) {
    const tx = this.state.data.transactions.find((t) => t.id === txId);
    if (!tx) return;
    let items = [];
    try { items = JSON.parse(tx.itemsJson || '[]'); } catch {}
    const inv = tx.invoiceNo || tx.id;
    const html = `
      <div style="max-width:680px;margin:0 auto;font-family:sans-serif;">
        ${this.renderLetterheadHTML('KWITANSI PEMBAYARAN')}
        <div style="display:flex;justify-content:space-between;margin-bottom:14px;font-size:12px;">
          <div>
            <div><strong>No. Kwitansi:</strong> ${Utils.esc(inv)}</div>
            <div><strong>Tanggal:</strong> ${Utils.formatDate(tx.date)}</div>
            <div><strong>Metode Bayar:</strong> ${Utils.esc(tx.paymentMethod || 'Tunai')}</div>
          </div>
          <div style="text-align:right;">
            <div><strong>Pelanggan:</strong> ${Utils.esc(tx.customerName || 'Umum')}</div>
            <div><strong>No. WA:</strong> ${Utils.esc(tx.customerPhone || '-')}</div>
            <div><strong>Status:</strong> <span style="font-weight:800;">${Utils.esc(tx.status || 'Lunas')}</span></div>
          </div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:14px;">
          <thead>
            <tr style="background:#f5f5f4;border-top:1px solid #1c1917;border-bottom:1px solid #1c1917;">
              <th style="padding:8px;text-align:left;">Deskripsi Item</th>
              <th style="padding:8px;text-align:center;">Qty</th>
              <th style="padding:8px;text-align:right;">Harga</th>
              <th style="padding:8px;text-align:right;">Subtotal</th>
            </tr>
          </thead>
          <tbody>
            ${items.length > 0 ? items.map((i) => `
              <tr style="border-bottom:1px solid #e7e5e4;">
                <td style="padding:8px;">${Utils.esc(i.name)}</td>
                <td style="padding:8px;text-align:center;">${i.qty}</td>
                <td style="padding:8px;text-align:right;">${Utils.rp(i.price)}</td>
                <td style="padding:8px;text-align:right;font-weight:700;">${Utils.rp(i.price * i.qty)}</td>
              </tr>`).join('') : `
              <tr style="border-bottom:1px solid #e7e5e4;">
                <td style="padding:8px;">${Utils.esc(tx.description)}</td>
                <td style="padding:8px;text-align:center;">1</td>
                <td style="padding:8px;text-align:right;">${Utils.rp(tx.amount)}</td>
                <td style="padding:8px;text-align:right;font-weight:700;">${Utils.rp(tx.amount)}</td>
              </tr>`}
          </tbody>
        </table>
        <div style="display:flex;justify-content:space-between;align-items:center;margin-top:16px;">
          <div style="display:flex;align-items:center;gap:12px;">
            ${Utils.renderCodeSVG(inv, 86)}
            <div>
              ${Utils.renderLinearBarcodeSVG(inv, 175, 38)}
              <div style="font-size:10px;color:#57534e;margin-top:2px;">Scan QR/Barcode untuk validasi keaslian kwitansi</div>
            </div>
          </div>
          <div style="text-align:right;font-size:13px;">
            <div>Total Tagihan: <strong>${Utils.rp(tx.amount)}</strong></div>
            <div>Dibayar: <strong>${Utils.rp(tx.paidAmount ?? tx.amount)}</strong></div>
            <div style="font-size:15px;font-weight:800;color:#78350f;margin-top:4px;">Sisa: ${Utils.rp(Math.max(0, Number(tx.amount) - Number(tx.paidAmount ?? tx.amount)))}</div>
          </div>
        </div>
      </div>`;
    this.triggerPrint(html);
  },

  printReceiptThermalById(txId) {
    const tx = this.state.data.transactions.find((t) => t.id === txId);
    const s = this.state.data.settings;
    if (!tx) return;
    let items = [];
    try { items = JSON.parse(tx.itemsJson || '[]'); } catch {}
    const lines = [
      (s.bizName || 'AREFA MEBEL').toUpperCase(),
      s.bizAddress || '',
      `Telp: ${s.bizPhone || '-'}`,
      '--------------------------------',
      `No: ${tx.invoiceNo || tx.id}`,
      `Tgl: ${tx.date} | ${tx.customerName || 'Umum'}`,
      '--------------------------------',
      ...(items.length > 0
        ? items.map((i) => `${i.name}
  ${i.qty} x ${Utils.rp(i.price)} = ${Utils.rp(i.price * i.qty)}`)
        : [`${tx.description}: ${Utils.rp(tx.amount)}`]),
      '--------------------------------',
      `TOTAL   : ${Utils.rp(tx.amount)}`,
      `DIBAYAR : ${Utils.rp(tx.paidAmount ?? tx.amount)}`,
      `STATUS  : ${tx.status || 'Lunas'}`,
      '--------------------------------',
      `Kode Validasi: ${tx.invoiceNo || tx.id}`,
      'Terima Kasih Atas Kepercayaan Anda'
    ];
    Utils.printThermalESC(lines);
  },

  sendReceiptToCustomerWA(txId) {
    const tx = this.state.data.transactions.find((t) => t.id === txId);
    const s = this.state.data.settings;
    if (!tx) return;
    const inv = tx.invoiceNo || tx.id;
    const msg = `*KWITANSI RESMI - ${s.bizName || 'AREFA MEBEL'}*
No. Kwitansi: *${inv}*
Tanggal: ${Utils.formatDate(tx.date)}
Pelanggan: ${tx.customerName || 'Pelanggan'}
Rincian: ${tx.description}
Total: *${Utils.rp(tx.amount)}*
Dibayar: ${Utils.rp(tx.paidAmount ?? tx.amount)}
Status: *${tx.status}*

Kode Validasi Barcode: *${inv}*
Terima kasih telah berbelanja di ${s.bizName || 'Arefa Mebel'}.`;
    Utils.sendWhatsApp(tx.customerPhone || '', msg, true);
  },

  // --- BRILINK (TRANSFER & TARIK TUNAI) ---
  renderBrilinkView(container) {
    const s = this.state.data.settings;
    const list = this.state.data.brilink || [];
    const bankBal = Number(s.brilinkBankBalance || 0);
    const cashBal = Number(s.brilinkCashBalance || 0);
    const totalProfit = list.reduce((sum, b) => sum + (Number(b.adminFee) || 0), 0);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-extrabold text-lg text-stone-900">Agen BRILink — Transfer &amp; Tarik Tunai</h2>
            <p class="text-xs text-stone-500">Kontrol saldo rekening BRILink, kas laci &amp; profit biaya admin</p>
          </div>
          <button onclick="App.openBrilinkModalModal()" class="px-3.5 py-2 rounded-xl bg-blue-900 text-white text-xs font-bold hover:bg-blue-950">Atur Modal Awal</button>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div class="glass-card rounded-2xl p-4 border-l-4 border-l-blue-700">
            <span class="text-[11px] font-bold uppercase text-stone-500">Saldo Rekening BRILink</span>
            <div class="mt-1 text-xl font-extrabold text-blue-900 tabular-nums">${Utils.rp(bankBal)}</div>
          </div>
          <div class="glass-card rounded-2xl p-4 border-l-4 border-l-amber-600">
            <span class="text-[11px] font-bold uppercase text-stone-500">Kas Tunai Laci BRILink</span>
            <div class="mt-1 text-xl font-extrabold text-stone-900 tabular-nums">${Utils.rp(cashBal)}</div>
          </div>
          <div class="glass-card rounded-2xl p-4 border-l-4 border-l-emerald-600">
            <span class="text-[11px] font-bold uppercase text-stone-500">Total Keuntungan Admin</span>
            <div class="mt-1 text-xl font-extrabold text-emerald-700 tabular-nums">${Utils.rp(totalProfit)}</div>
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onsubmit="App.saveBrilinkTx(event)" class="lg:col-span-5 glass-card rounded-2xl p-4 space-y-3">
            <h3 class="font-extrabold text-sm text-stone-900">Input Transaksi BRILink</h3>
            <select id="bri-type" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-bold bg-white">
              <option value="Transfer">Transfer Sesama / Antar Bank</option>
              <option value="Tarik Tunai">Tarik Tunai (ATM / Kartu)</option>
            </select>
            <input id="bri-cust" type="text" required placeholder="Nama Nasabah" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs" />
            <input id="bri-target" type="text" placeholder="Bank &amp; No. Rekening Tujuan / Kartu" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs" />
            <div class="grid grid-cols-2 gap-2">
              <input id="bri-amount" type="number" required min="1000" placeholder="Nominal Transaksi" class="px-3 py-2 rounded-xl border border-stone-300 text-xs" />
              <input id="bri-admin" type="number" required min="0" value="5000" placeholder="Biaya Admin" class="px-3 py-2 rounded-xl border border-stone-300 text-xs" />
            </div>
            <input id="bri-notes" type="text" placeholder="Catatan (opsional)" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs" />
            <button type="submit" class="w-full py-2.5 rounded-xl bg-blue-900 hover:bg-blue-950 text-white font-bold text-xs">Simpan Transaksi BRILink</button>
          </form>

          <div class="lg:col-span-7 glass-card rounded-2xl p-4">
            <h3 class="font-extrabold text-sm text-stone-900 mb-3">Riwayat Transaksi BRILink</h3>
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="border-b border-stone-200 text-stone-500">
                  <tr>
                    <th class="py-2">Tanggal &amp; Jenis</th>
                    <th class="py-2">Nasabah</th>
                    <th class="py-2">Nominal</th>
                    <th class="py-2">Admin</th>
                    <th class="py-2 text-right">Struk</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-stone-100">
                  ${list.length === 0 ? '<tr><td colspan="5" class="py-6 text-center text-stone-400">Belum ada transaksi BRILink.</td></tr>' : list.slice(0, 20).map((b) => `
                    <tr>
                      <td class="py-2.5">
                        <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${b.txType === 'Transfer' ? 'bg-blue-100 text-blue-800' : 'bg-amber-100 text-amber-800'}">${Utils.esc(b.txType)}</span>
                        <div class="text-[10px] text-stone-400 mt-0.5">${Utils.formatDate(b.date)}</div>
                      </td>
                      <td class="py-2.5">
                        <div class="font-bold text-stone-900">${Utils.esc(b.customerName)}</div>
                        <div class="text-[10px] text-stone-400">${Utils.esc(b.targetAccount || '-')}</div>
                      </td>
                      <td class="py-2.5 font-bold tabular-nums">${Utils.rp(b.amount)}</td>
                      <td class="py-2.5 font-extrabold text-emerald-700 tabular-nums">+${Utils.rp(b.adminFee)}</td>
                      <td class="py-2.5 text-right">
                        <button onclick="App.printBrilinkSlip('${b.id}')" class="px-2 py-1 rounded-lg bg-stone-900 text-white text-[10px] font-bold">Cetak</button>
                      </td>
                    </tr>`).join('')}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>`;
  },

  openBrilinkModalModal() {
    const s = this.state.data.settings;
    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-3">
          <h3 class="font-extrabold text-sm">Atur Saldo Rekening &amp; Kas Laci BRILink</h3>
          <button onclick="App.closeModal()" class="text-xl text-stone-400">&times;</button>
        </div>
        <form onsubmit="App.saveBrilinkBalances(event)" class="space-y-3">
          <div>
            <label class="block text-xs font-semibold mb-1">Saldo Rekening BRILink</label>
            <input id="set-bri-bank" type="number" value="${Number(s.brilinkBankBalance || 0)}" required class="w-full px-3 py-2 rounded-xl border text-xs" />
          </div>
          <div>
            <label class="block text-xs font-semibold mb-1">Kas Tunai Laci BRILink</label>
            <input id="set-bri-cash" type="number" value="${Number(s.brilinkCashBalance || 0)}" required class="w-full px-3 py-2 rounded-xl border text-xs" />
          </div>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-blue-900 text-white font-bold text-xs">Simpan Saldo</button>
        </form>
      </div>`);
  },

  async saveBrilinkBalances(e) {
    e.preventDefault();
    await this.saveSetting('brilinkBankBalance', Number(document.getElementById('set-bri-bank').value));
    await this.saveSetting('brilinkCashBalance', Number(document.getElementById('set-bri-cash').value));
    this.closeModal();
    this.renderCurrentView();
    this.toast('Saldo BRILink diperbarui.', 'success');
  },

  async saveBrilinkTx(e) {
    e.preventDefault();
    const txType = document.getElementById('bri-type').value;
    const customerName = document.getElementById('bri-cust').value.trim();
    const targetAccount = document.getElementById('bri-target').value.trim();
    const amount = Number(document.getElementById('bri-amount').value);
    const adminFee = Number(document.getElementById('bri-admin').value);
    const notes = document.getElementById('bri-notes').value.trim();
    const s = this.state.data.settings;
    let bankBal = Number(s.brilinkBankBalance || 0);
    let cashBal = Number(s.brilinkCashBalance || 0);

    if (txType === 'Transfer') {
      // Nasabah serahkan tunai + admin; saldo rekening berkurang sebesar nominal transfer
      bankBal -= amount;
      cashBal += amount + adminFee;
    } else {
      // Tarik Tunai: saldo rekening bertambah sebesar nominal tarik; kas laci berkurang nominal tarik + dapat tunai admin
      bankBal += amount;
      cashBal = cashBal - amount + adminFee;
    }

    await this.saveSetting('brilinkBankBalance', bankBal);
    await this.saveSetting('brilinkCashBalance', cashBal);

    const rec = await this.upsertRecord('brilink', {
      id: Utils.uid('BRI'),
      date: Utils.today(),
      txType,
      customerName,
      targetAccount,
      amount,
      adminFee,
      sourceWallet: 'BRILink',
      notes,
      createdBy: this.state.currentUser ? this.state.currentUser.name : 'Agen'
    });

    this.renderCurrentView();
    this.toast(`Transaksi BRILink ${txType} tersimpan.`, 'success');
    this.printBrilinkSlip(rec.id);
  },

  printBrilinkSlip(id) {
    const b = this.state.data.brilink.find((x) => x.id === id);
    if (!b) return;
    const html = `
      <div style="max-width:480px;margin:0 auto;font-family:sans-serif;">
        ${this.renderLetterheadHTML('STRUK BRILINK')}
        <div style="font-size:12px;line-height:1.7;">
          <div><strong>ID Transaksi:</strong> ${Utils.esc(b.id)}</div>
          <div><strong>Tanggal:</strong> ${Utils.formatDate(b.date)}</div>
          <div><strong>Jenis Layanan:</strong> ${Utils.esc(b.txType)}</div>
          <div><strong>Nasabah:</strong> ${Utils.esc(b.customerName)}</div>
          <div><strong>Rekening / Tujuan:</strong> ${Utils.esc(b.targetAccount || '-')}</div>
          <hr style="margin:10px 0;" />
          <div><strong>Nominal:</strong> ${Utils.rp(b.amount)}</div>
          <div><strong>Biaya Admin:</strong> ${Utils.rp(b.adminFee)}</div>
          <div style="font-size:15px;font-weight:800;margin-top:6px;">Total Bayar: ${Utils.rp(Number(b.amount) + Number(b.adminFee))}</div>
        </div>
      </div>`;
    this.triggerPrint(html);
  },

  // --- STOK BARANG & SUPLAI ---
  renderStokView(container) {
    const products = this.state.data.products;
    container.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-extrabold text-lg text-stone-900">Manajemen Stok Mebel, Galam &amp; Bahan</h2>
            <p class="text-xs text-stone-500">Otomatis kirim peringatan WhatsApp saat stok mencapai batas minimum</p>
          </div>
          <button onclick="App.openProductModal()" class="px-4 py-2 rounded-xl bg-amber-800 hover:bg-amber-900 text-white text-xs font-bold shadow-xs">
            + Tambah Barang Baru
          </button>
        </div>

        <div class="glass-card rounded-2xl p-4 overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-stone-200 text-stone-500">
              <tr>
                <th class="py-2 pr-3">Produk</th>
                <th class="py-2 pr-3">Kategori</th>
                <th class="py-2 pr-3">Harga Modal / Jual</th>
                <th class="py-2 pr-3">Stok</th>
                <th class="py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-stone-100">
              ${products.map((p) => {
                const isLow = Number(p.stock) <= Number(p.minStock || 2);
                return `
                  <tr>
                    <td class="py-2.5 pr-3">
                      <div class="flex items-center gap-2.5">
                        ${p.image ? `<img src="${p.image}" class="w-10 h-10 rounded-lg object-cover shrink-0" />` : `<div class="w-10 h-10 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center font-bold text-[10px] shrink-0">${Utils.esc(p.category)}</div>`}
                        <div>
                          <div class="font-bold text-stone-900">${Utils.esc(p.name)}</div>
                          <div class="text-[10px] text-stone-400">Min. Stok: ${p.minStock || 2} ${Utils.esc(p.unit || 'Unit')}</div>
                        </div>
                      </div>
                    </td>
                    <td class="py-2.5 pr-3 font-semibold">${Utils.esc(p.category)}</td>
                    <td class="py-2.5 pr-3 tabular-nums">
                      <div class="text-stone-400 text-[11px]">Modal: ${Utils.rp(p.costPrice || 0)}</div>
                      <div class="font-extrabold text-stone-900">Jual: ${Utils.rp(p.price)}</div>
                    </td>
                    <td class="py-2.5 pr-3">
                      <div class="inline-flex items-center gap-1.5">
                        <button onclick="App.adjustStock('${p.id}', -1)" class="w-6 h-6 rounded bg-stone-100 hover:bg-stone-200 font-bold">-</button>
                        <span class="px-2 py-0.5 rounded-full font-extrabold ${isLow ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-800'}">
                          ${p.stock} ${Utils.esc(p.unit || 'Unit')}
                        </span>
                        <button onclick="App.adjustStock('${p.id}', 1)" class="w-6 h-6 rounded bg-stone-100 hover:bg-stone-200 font-bold">+</button>
                      </div>
                    </td>
                    <td class="py-2.5 text-right space-x-1 whitespace-nowrap">
                      <button onclick="App.openProductModal('${p.id}')" class="px-2.5 py-1 rounded-lg bg-stone-100 hover:bg-stone-200 font-bold text-stone-700">Edit</button>
                      <button onclick="App.deleteProduct('${p.id}')" class="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 font-bold text-rose-700">Hapus</button>
                    </td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  },

  openProductModal(id = null) {
    const p = id ? this.state.data.products.find((x) => x.id === id) : null;
    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-3">
          <h3 class="font-extrabold text-base text-stone-900">${p ? 'Edit Barang' : 'Tambah Barang Baru'}</h3>
          <button onclick="App.closeModal()" class="text-xl text-stone-400">&times;</button>
        </div>
        <form onsubmit="App.saveProduct(event, '${p ? p.id : ''}')" class="space-y-3">
          <input id="prd-name" type="text" required value="${Utils.esc(p?.name || '')}" placeholder="Nama Barang (Misal: Kursi Jati / Kayu Galam 4m)" class="w-full px-3 py-2 rounded-xl border text-xs" />
          <div class="grid grid-cols-2 gap-2">
            <select id="prd-cat" class="px-3 py-2 rounded-xl border text-xs bg-white">
              <option value="Mebel" ${p?.category === 'Mebel' ? 'selected' : ''}>Mebel</option>
              <option value="Galam" ${p?.category === 'Galam' ? 'selected' : ''}>Galam</option>
              <option value="Bahan Baku" ${p?.category === 'Bahan Baku' ? 'selected' : ''}>Bahan Baku</option>
            </select>
            <input id="prd-unit" type="text" value="${Utils.esc(p?.unit || 'Unit')}" placeholder="Satuan (Unit/Set/Batang)" class="px-3 py-2 rounded-xl border text-xs" />
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-[10px] font-semibold text-stone-500 mb-0.5">Harga Modal</label>
              <input id="prd-cost" type="number" min="0" value="${Number(p?.costPrice || 0)}" required class="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-stone-500 mb-0.5">Harga Jual</label>
              <input id="prd-price" type="number" min="0" value="${Number(p?.price || 0)}" required class="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <div>
              <label class="block text-[10px] font-semibold text-stone-500 mb-0.5">Jumlah Stok Saat Ini</label>
              <input id="prd-stock" type="number" min="0" value="${Number(p?.stock ?? 1)}" required class="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label class="block text-[10px] font-semibold text-stone-500 mb-0.5">Batas Alert Stok Menipis</label>
              <input id="prd-min" type="number" min="0" value="${Number(p?.minStock ?? 2)}" required class="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
          </div>
          <textarea id="prd-desc" rows="2" placeholder="Deskripsi spesifikasi barang..." class="w-full px-3 py-2 rounded-xl border text-xs">${Utils.esc(p?.description || '')}</textarea>
          <div>
            <label class="block text-[11px] font-semibold text-stone-600 mb-1">Foto Produk</label>
            <input id="prd-img-file" type="file" accept="image/*" class="w-full text-xs" />
          </div>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 hover:bg-amber-900 text-white font-bold text-xs">Simpan Data Barang</button>
        </form>
      </div>`);
  },

  async saveProduct(e, existingId) {
    e.preventDefault();
    const old = existingId ? this.state.data.products.find((x) => x.id === existingId) : null;
    const imgFile = document.getElementById('prd-img-file').files[0];
    let imgData = old ? old.image : '';
    if (imgFile) imgData = await Utils.compressImage(imgFile, 640, 0.75);

    const stockVal = Number(document.getElementById('prd-stock').value);
    const minVal = Number(document.getElementById('prd-min').value);
    const nameVal = document.getElementById('prd-name').value.trim();
    const unitVal = document.getElementById('prd-unit').value.trim() || 'Unit';

    await this.upsertRecord('products', {
      id: existingId || Utils.uid('PRD'),
      name: nameVal,
      category: document.getElementById('prd-cat').value,
      unit: unitVal,
      costPrice: Number(document.getElementById('prd-cost').value),
      price: Number(document.getElementById('prd-price').value),
      stock: stockVal,
      minStock: minVal,
      description: document.getElementById('prd-desc').value.trim(),
      image: imgData
    });

    if (stockVal <= minVal) {
      this.triggerLowStockAlert(nameVal, stockVal, unitVal);
    }
    this.closeModal();
    this.renderCurrentView();
    this.toast('Barang berhasil disimpan.', 'success');
  },

  async adjustStock(id, delta) {
    const p = this.state.data.products.find((x) => x.id === id);
    if (!p) return;
    const newStock = Math.max(0, Number(p.stock) + delta);
    await this.upsertRecord('products', { ...p, stock: newStock });
    if (newStock <= Number(p.minStock || 2)) {
      this.triggerLowStockAlert(p.name, newStock, p.unit || 'Unit');
    }
    this.renderCurrentView();
  },

  async deleteProduct(id) {
    await this.deleteRecord('products', id);
    this.renderCurrentView();
    this.toast('Barang dihapus.', 'info');
  },


  // --------------------------------------------------------------------------
  // 8. KEUANGAN RUTIN DINAMIS & ANGGARAN, HUTANG (TAGIH WA), ABSENSI/GAJI/ID CARD
  // --------------------------------------------------------------------------
  renderKeuanganRutinView(container) {
    const cats = this.state.data.routine_categories || [];
    const txs = this.state.data.transactions.filter((t) => t.category !== 'Penjualan Toko' && t.category !== 'Penjualan Online Shop').slice(0, 20);
    const currentMonth = Utils.today().slice(0, 7);
    const budgets = this.state.data.budgets.filter((b) => b.month === currentMonth);
    const isOwner = this.state.currentUser && this.state.currentUser.role === 'Owner';

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-extrabold text-lg text-stone-900">Pemasukan &amp; Pengeluaran Rutin + Anggaran</h2>
            <p class="text-xs text-stone-500">Tambah kategori item rutin secara dinamis sesuai kebutuhan lapangan</p>
          </div>
          <div class="flex gap-2">
            <button onclick="App.openRoutineCategoryModal()" class="px-3.5 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold">+ Tambah Item Kategori</button>
            ${isOwner ? `<button onclick="App.openBudgetModal()" class="px-3.5 py-2 rounded-xl bg-amber-800 text-white text-xs font-bold">+ Alokasi Anggaran</button>` : ''}
          </div>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <form onsubmit="App.saveRoutineTransaction(event)" class="lg:col-span-5 glass-card rounded-2xl p-4 space-y-3">
            <h3 class="font-extrabold text-sm text-stone-900">Input Transaksi Rutin Harian</h3>
            <select id="rutin-type" onchange="App.filterRoutineCategories(this.value)" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs font-bold bg-white">
              <option value="expense">Pengeluaran Rutin</option>
              <option value="income">Pemasukan Rutin</option>
            </select>
            <select id="rutin-cat" onchange="App.onRoutineCatChange(this.value)" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs bg-white">
              ${cats.filter((c) => c.type === 'expense').map((c) => `<option value="${Utils.esc(c.name)}" data-def="${c.defaultAmount || 0}">${Utils.esc(c.name)}</option>`).join('')}
            </select>
            <input id="rutin-amount" type="number" required min="1" placeholder="Nominal (Rp)" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs" />
            <input id="rutin-date" type="date" value="${Utils.today()}" required class="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs" />
            <input id="rutin-desc" type="text" placeholder="Keterangan tambahan (misal: beli paku, bensin pick-up)" class="w-full px-3 py-2 rounded-xl border border-stone-300 text-xs" />
            <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 hover:bg-amber-900 text-white font-bold text-xs">Simpan Transaksi Rutin</button>
          </form>

          <div class="lg:col-span-7 space-y-4">
            <!-- Master Kategori Dinamis -->
            <div class="glass-card rounded-2xl p-4">
              <h3 class="font-extrabold text-sm text-stone-900 mb-2">Master Item Kategori Rutin</h3>
              <div class="flex flex-wrap gap-1.5">
                ${cats.map((c) => `
                  <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold ${c.type === 'income' ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'}">
                    ${Utils.esc(c.name)}
                    <button onclick="App.deleteRoutineCategory('${c.id}')" class="hover:font-extrabold">&times;</button>
                  </span>`).join('')}
              </div>
            </div>

            <!-- Anggaran Bulanan -->
            <div class="glass-card rounded-2xl p-4">
              <h3 class="font-extrabold text-sm text-stone-900 mb-2">Kontrol Anggaran Bulan ${currentMonth}</h3>
              ${budgets.length === 0 ? '<p class="text-xs text-stone-400">Belum ada anggaran ditetapkan Owner.</p>' : `
                <div class="space-y-2.5">
                  ${budgets.map((b) => {
                    const spent = this.state.data.transactions
                      .filter((t) => t.type === 'expense' && t.category === b.category && String(t.date).startsWith(currentMonth))
                      .reduce((s, t) => s + (Number(t.amount) || 0), 0);
                    const rem = Number(b.allocated) - spent;
                    return `
                      <div class="p-2.5 rounded-xl bg-stone-50 border border-stone-200 flex items-center justify-between text-xs">
                        <div>
                          <p class="font-bold text-stone-900">${Utils.esc(b.category)}</p>
                          <p class="text-[11px] text-stone-500">Terpakai: ${Utils.rp(spent)} dari ${Utils.rp(b.allocated)}</p>
                        </div>
                        <span class="font-extrabold tabular-nums ${rem < 0 ? 'text-rose-700' : 'text-emerald-700'}">Sisa: ${Utils.rp(rem)}</span>
                      </div>`;
                  }).join('')}
                </div>`}
            </div>
          </div>
        </div>

        <!-- Tabel Riwayat Rutin -->
        <div class="glass-card rounded-2xl p-4 overflow-x-auto">
          <h3 class="font-extrabold text-sm text-stone-900 mb-3">Catatan Pemasukan &amp; Pengeluaran Rutin</h3>
          <table class="w-full text-left text-xs">
            <thead class="border-b border-stone-200 text-stone-500">
              <tr>
                <th class="py-2">Tanggal</th>
                <th class="py-2">Kategori</th>
                <th class="py-2">Keterangan</th>
                <th class="py-2 text-right">Nominal</th>
                <th class="py-2 text-right">Hapus</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-stone-100">
              ${txs.map((t) => `
                <tr>
                  <td class="py-2">${Utils.formatDate(t.date)}</td>
                  <td class="py-2 font-bold">${Utils.esc(t.category)}</td>
                  <td class="py-2 text-stone-600">${Utils.esc(t.description || '-')}</td>
                  <td class="py-2 text-right font-extrabold tabular-nums ${t.type === 'income' ? 'text-emerald-700' : 'text-rose-700'}">
                    ${t.type === 'income' ? '+' : '-'}${Utils.rp(t.amount)}
                  </td>
                  <td class="py-2 text-right">
                    <button onclick="App.deleteTransaction('${t.id}')" class="text-rose-600 hover:underline font-bold">Hapus</button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  },

  filterRoutineCategories(typeVal) {
    const sel = document.getElementById('rutin-cat');
    if (!sel) return;
    const list = this.state.data.routine_categories.filter((c) => c.type === typeVal);
    sel.innerHTML = list.map((c) => `<option value="${Utils.esc(c.name)}" data-def="${c.defaultAmount || 0}">${Utils.esc(c.name)}</option>`).join('');
  },

  onRoutineCatChange(catName) {
    const cat = this.state.data.routine_categories.find((c) => c.name === catName);
    const amtInput = document.getElementById('rutin-amount');
    if (cat && Number(cat.defaultAmount) > 0 && amtInput && !amtInput.value) {
      amtInput.value = cat.defaultAmount;
    }
  },

  openRoutineCategoryModal() {
    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-3">
          <h3 class="font-extrabold text-sm">Tambah Item Kategori Rutin</h3>
          <button onclick="App.closeModal()" class="text-xl text-stone-400">&times;</button>
        </div>
        <form onsubmit="App.saveRoutineCategory(event)" class="space-y-3">
          <select id="new-cat-type" class="w-full px-3 py-2 rounded-xl border text-xs bg-white">
            <option value="expense">Pengeluaran Rutin</option>
            <option value="income">Pemasukan Rutin</option>
          </select>
          <input id="new-cat-name" type="text" required placeholder="Nama Item (Misal: Solar Genset / Ongkir / Jasa Service)" class="w-full px-3 py-2 rounded-xl border text-xs" />
          <input id="new-cat-def" type="number" min="0" value="0" placeholder="Nominal Default (Opsional)" class="w-full px-3 py-2 rounded-xl border text-xs" />
          <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 text-white font-bold text-xs">Simpan Item Kategori</button>
        </form>
      </div>`);
  },

  async saveRoutineCategory(e) {
    e.preventDefault();
    await this.upsertRecord('routine_categories', {
      id: Utils.uid('CAT'),
      type: document.getElementById('new-cat-type').value,
      name: document.getElementById('new-cat-name').value.trim(),
      defaultAmount: Number(document.getElementById('new-cat-def').value || 0)
    });
    this.closeModal();
    this.renderCurrentView();
    this.toast('Kategori rutin ditambahkan.', 'success');
  },

  async deleteRoutineCategory(id) {
    await this.deleteRecord('routine_categories', id);
    this.renderCurrentView();
  },

  openBudgetModal() {
    const expCats = this.state.data.routine_categories.filter((c) => c.type === 'expense');
    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-3">
          <h3 class="font-extrabold text-sm">Atur Alokasi Anggaran Bulanan</h3>
          <button onclick="App.closeModal()" class="text-xl text-stone-400">&times;</button>
        </div>
        <form onsubmit="App.saveBudget(event)" class="space-y-3">
          <input id="bdg-month" type="month" value="${Utils.today().slice(0, 7)}" required class="w-full px-3 py-2 rounded-xl border text-xs" />
          <select id="bdg-cat" class="w-full px-3 py-2 rounded-xl border text-xs bg-white">
            ${expCats.map((c) => `<option value="${Utils.esc(c.name)}">${Utils.esc(c.name)}</option>`).join('')}
          </select>
          <input id="bdg-alloc" type="number" required min="1000" placeholder="Batas Anggaran Dana (Rp)" class="w-full px-3 py-2 rounded-xl border text-xs" />
          <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 text-white font-bold text-xs">Simpan Anggaran</button>
        </form>
      </div>`);
  },

  async saveBudget(e) {
    e.preventDefault();
    const month = document.getElementById('bdg-month').value;
    const category = document.getElementById('bdg-cat').value;
    const allocated = Number(document.getElementById('bdg-alloc').value);
    const existing = this.state.data.budgets.find((b) => b.month === month && b.category === category);
    await this.upsertRecord('budgets', {
      id: existing ? existing.id : Utils.uid('BDG'),
      month,
      category,
      allocated,
      notes: ''
    });
    this.closeModal();
    this.renderCurrentView();
    this.toast('Anggaran bulanan disimpan.', 'success');
  },

  async saveRoutineTransaction(e) {
    e.preventDefault();
    const type = document.getElementById('rutin-type').value;
    const category = document.getElementById('rutin-cat').value;
    const amount = Number(document.getElementById('rutin-amount').value);
    const date = document.getElementById('rutin-date').value;
    const description = document.getElementById('rutin-desc').value.trim() || category;

    await this.upsertRecord('transactions', {
      id: Utils.uid('TRX'),
      invoiceNo: `RUT-${Date.now().toString().slice(-6)}`,
      date,
      type,
      category,
      description,
      itemsJson: '[]',
      amount,
      paidAmount: amount,
      paymentMethod: 'Kas Usaha',
      status: 'Lunas',
      customerName: '-',
      customerPhone: '',
      createdBy: this.state.currentUser ? this.state.currentUser.name : 'Akunting'
    });
    this.renderCurrentView();
    this.toast('Transaksi rutin tercatat.', 'success');
  },

  async deleteTransaction(id) {
    await this.deleteRecord('transactions', id);
    this.renderCurrentView();
    this.toast('Transaksi dihapus.', 'info');
  },

  // --- HUTANG / PIUTANG & TAGIH HUTANG OTOMATIS (WA) ---
  renderHutangView(container) {
    const debts = this.state.data.debts || [];
    container.innerHTML = `
      <div class="space-y-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-extrabold text-lg text-stone-900">Pencatatan Hutang &amp; Tagih Hutang (WA)</h2>
            <p class="text-xs text-stone-500">Pantau piutang pelanggan &amp; kirim pengingat tagihan otomatis via WhatsApp</p>
          </div>
          <button onclick="App.openAddDebtModal()" class="px-4 py-2 rounded-xl bg-amber-800 text-white text-xs font-bold">+ Catat Hutang / Piutang</button>
        </div>

        <div class="glass-card rounded-2xl p-4 overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-stone-200 text-stone-500">
              <tr>
                <th class="py-2 pr-3">Nama &amp; WA</th>
                <th class="py-2 pr-3">Keterangan / Jatuh Tempo</th>
                <th class="py-2 pr-3">Sisa Tagihan</th>
                <th class="py-2 pr-3">Status</th>
                <th class="py-2 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-stone-100">
              ${debts.length === 0 ? '<tr><td colspan="5" class="py-6 text-center text-stone-400">Tidak ada catatan hutang/piutang.</td></tr>' : debts.map((d) => `
                <tr>
                  <td class="py-2.5 pr-3">
                    <span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase ${d.type === 'piutang' ? 'bg-purple-100 text-purple-800' : 'bg-orange-100 text-orange-800'}">${Utils.esc(d.type)}</span>
                    <div class="font-bold text-stone-900 mt-0.5">${Utils.esc(d.personName)}</div>
                    <div class="text-[11px] text-stone-400">${Utils.esc(d.phone || '-')}</div>
                  </td>
                  <td class="py-2.5 pr-3">
                    <div class="text-stone-700">${Utils.esc(d.description || d.invoiceNo)}</div>
                    <div class="text-[10px] text-rose-600 font-semibold">Jatuh Tempo: ${Utils.formatDate(d.dueDate)}</div>
                  </td>
                  <td class="py-2.5 pr-3 font-extrabold text-rose-700 tabular-nums">
                    ${Utils.rp(d.remainingAmount)}
                    <div class="text-[10px] text-stone-400 font-normal">Total: ${Utils.rp(d.totalAmount)}</div>
                  </td>
                  <td class="py-2.5 pr-3">
                    <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${d.status === 'Lunas' ? 'bg-emerald-100 text-emerald-800' : 'bg-amber-100 text-amber-800'}">${Utils.esc(d.status)}</span>
                  </td>
                  <td class="py-2.5 text-right space-x-1 whitespace-nowrap">
                    ${d.status !== 'Lunas' ? `
                      <button onclick="App.remindDebtWA('${d.id}')" class="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold">Tagih WA</button>
                      <button onclick="App.openPayDebtModal('${d.id}')" class="px-2.5 py-1 rounded-lg bg-stone-900 text-white text-[11px] font-bold">Bayar</button>
                    ` : ''}
                    <button onclick="App.deleteDebt('${d.id}')" class="px-2 py-1 rounded-lg text-rose-600 hover:bg-rose-50 text-[11px] font-bold">Hapus</button>
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  },

  openAddDebtModal() {
    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-3">
          <h3 class="font-extrabold text-sm">Catat Hutang / Piutang Baru</h3>
          <button onclick="App.closeModal()" class="text-xl text-stone-400">&times;</button>
        </div>
        <form onsubmit="App.saveNewDebt(event)" class="space-y-3">
          <select id="dbt-type" class="w-full px-3 py-2 rounded-xl border text-xs bg-white">
            <option value="piutang">Piutang Pelanggan (Pelanggan Hutang ke Kita)</option>
            <option value="hutang">Hutang Usaha (Kita Hutang ke Suplayer)</option>
          </select>
          <input id="dbt-name" type="text" required placeholder="Nama Pelanggan / Suplayer" class="w-full px-3 py-2 rounded-xl border text-xs" />
          <input id="dbt-phone" type="tel" required placeholder="No. WhatsApp" class="w-full px-3 py-2 rounded-xl border text-xs" />
          <input id="dbt-desc" type="text" required placeholder="Rincian Barang / Tagihan" class="w-full px-3 py-2 rounded-xl border text-xs" />
          <div class="grid grid-cols-2 gap-2">
            <input id="dbt-total" type="number" required min="1" placeholder="Nominal Tagihan" class="px-3 py-2 rounded-xl border text-xs" />
            <input id="dbt-due" type="date" value="${new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10)}" required class="px-3 py-2 rounded-xl border text-xs" />
          </div>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 text-white font-bold text-xs">Simpan Catatan</button>
        </form>
      </div>`);
  },

  async saveNewDebt(e) {
    e.preventDefault();
    const total = Number(document.getElementById('dbt-total').value);
    await this.upsertRecord('debts', {
      id: Utils.uid('DBT'),
      invoiceNo: `DBT-${Date.now().toString().slice(-6)}`,
      type: document.getElementById('dbt-type').value,
      personName: document.getElementById('dbt-name').value.trim(),
      phone: document.getElementById('dbt-phone').value.trim(),
      description: document.getElementById('dbt-desc').value.trim(),
      totalAmount: total,
      paidAmount: 0,
      remainingAmount: total,
      dueDate: document.getElementById('dbt-due').value,
      status: 'Belum Lunas'
    });
    this.closeModal();
    this.renderCurrentView();
    this.toast('Catatan hutang/piutang disimpan.', 'success');
  },

  openPayDebtModal(id) {
    const d = this.state.data.debts.find((x) => x.id === id);
    if (!d) return;
    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-3">
          <h3 class="font-extrabold text-sm">Pembayaran Cicilan / Pelunasan</h3>
          <button onclick="App.closeModal()" class="text-xl text-stone-400">&times;</button>
        </div>
        <p class="text-xs text-stone-600 mb-3">${Utils.esc(d.personName)} &bull; Sisa: <strong>${Utils.rp(d.remainingAmount)}</strong></p>
        <form onsubmit="App.submitPayDebt(event, '${d.id}')" class="space-y-3">
          <input id="pay-dbt-amt" type="number" required min="1" max="${Number(d.remainingAmount)}" value="${Number(d.remainingAmount)}" class="w-full px-3 py-2 rounded-xl border text-xs font-bold" />
          <button type="submit" class="w-full py-2.5 rounded-xl bg-emerald-700 text-white font-bold text-xs">Konfirmasi Pembayaran</button>
        </form>
      </div>`, 'max-w-sm');
  },

  async submitPayDebt(e, id) {
    e.preventDefault();
    const d = this.state.data.debts.find((x) => x.id === id);
    if (!d) return;
    const pay = Number(document.getElementById('pay-dbt-amt').value);
    const newPaid = Number(d.paidAmount || 0) + pay;
    const newRem = Math.max(0, Number(d.totalAmount) - newPaid);
    const status = newRem <= 0 ? 'Lunas' : 'Belum Lunas';

    await this.upsertRecord('debts', { ...d, paidAmount: newPaid, remainingAmount: newRem, status });
    await this.upsertRecord('transactions', {
      id: Utils.uid('TRX'),
      invoiceNo: d.invoiceNo,
      date: Utils.today(),
      type: d.type === 'piutang' ? 'income' : 'expense',
      category: d.type === 'piutang' ? 'Pelunasan Piutang' : 'Pembayaran Hutang',
      description: `Cicilan/Lunas ${d.personName} (${d.description})`,
      itemsJson: '[]',
      amount: pay,
      paidAmount: pay,
      paymentMethod: 'Tunai / Transfer',
      status: 'Lunas',
      customerName: d.personName,
      customerPhone: d.phone,
      createdBy: this.state.currentUser ? this.state.currentUser.name : 'Akunting'
    });

    this.closeModal();
    this.renderCurrentView();
    this.toast('Pembayaran berhasil dicatat.', 'success');
  },

  remindDebtWA(id) {
    const d = this.state.data.debts.find((x) => x.id === id);
    const s = this.state.data.settings;
    if (!d) return;
    const msg = `*PENGINGAT TAGIHAN - ${s.bizName || 'AREFA MEBEL'}*
Yth. Bapak/Ibu *${d.personName}*,

Berikut rincian tagihan transaksi Anda:
No. Referensi: *${d.invoiceNo}*
Keterangan: ${d.description}
Total Tagihan: ${Utils.rp(d.totalAmount)}
Sudah Dibayar: ${Utils.rp(d.paidAmount)}
*Sisa Tagihan: ${Utils.rp(d.remainingAmount)}*
Jatuh Tempo: *${Utils.formatDate(d.dueDate)}*

Pembayaran dapat dilakukan langsung di toko atau transfer ke:
${s.paymentBankInfo || 'Rekening / QRIS Arefa Mebel'}

Terima kasih.`;
    Utils.sendWhatsApp(d.phone, msg, true);
  },

  async deleteDebt(id) {
    await this.deleteRecord('debts', id);
    this.renderCurrentView();
  },

  // --- ABSENSI HARIAN, SLIP GAJI & ID CARD PEGAWAI ---
  attDate: Utils.today(),

  renderAbsensiGajiView(container) {
    const emps = this.state.data.employees || [];
    const dayAtt = this.state.data.attendance.filter((a) => a.date === this.attDate);

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-extrabold text-lg text-stone-900">Absensi Tukang/Laden, Slip Gaji &amp; ID Card</h2>
            <p class="text-xs text-stone-500">Catat kehadiran harian, pencairan gaji &amp; cetak ID Card resmi pegawai</p>
          </div>
          <div class="flex items-center gap-2">
            <input type="date" value="${this.attDate}" onchange="App.attDate=this.value; App.renderCurrentView()" class="px-3 py-1.5 rounded-xl border border-stone-300 text-xs bg-white font-semibold" />
            <button onclick="App.openEmployeeModal()" class="px-3.5 py-2 rounded-xl bg-amber-800 text-white text-xs font-bold">+ Tambah Pegawai</button>
          </div>
        </div>

        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          ${emps.length === 0 ? '<div class="col-span-full glass-card rounded-2xl p-8 text-center text-xs text-stone-500">Belum ada data pegawai (Tukang / Laden / Akunting). Tambahkan pegawai terlebih dahulu.</div>' : emps.map((emp) => {
            const att = dayAtt.find((a) => a.employeeId === emp.id);
            const status = att ? att.status : 'Belum Absen';
            return `
              <div class="glass-card rounded-2xl p-4 space-y-3 border border-stone-200">
                <div class="flex items-center gap-3">
                  ${emp.photo ? `<img src="${emp.photo}" class="w-12 h-12 rounded-xl object-cover border border-stone-200" />` : `<div class="w-12 h-12 rounded-xl bg-amber-100 text-amber-900 font-extrabold flex items-center justify-center text-sm">${Utils.esc(emp.name[0])}</div>`}
                  <div class="min-w-0 flex-1">
                    <h4 class="font-extrabold text-sm text-stone-900 truncate">${Utils.esc(emp.name)}</h4>
                    <p class="text-xs font-semibold text-amber-800">${Utils.esc(emp.role)} &bull; ${Utils.rp(emp.dailyWage)}/hari</p>
                  </div>
                </div>

                <div class="grid grid-cols-3 gap-1.5">
                  <button onclick="App.markAttendance('${emp.id}', 'Hadir')" class="py-1.5 rounded-lg text-[11px] font-bold border ${status === 'Hadir' ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-stone-700 border-stone-200'}">Hadir</button>
                  <button onclick="App.markAttendance('${emp.id}', 'Setengah Hari')" class="py-1.5 rounded-lg text-[11px] font-bold border ${status === 'Setengah Hari' ? 'bg-amber-600 text-white border-amber-600' : 'bg-white text-stone-700 border-stone-200'}">1/2 Hari</button>
                  <button onclick="App.markAttendance('${emp.id}', 'Izin')" class="py-1.5 rounded-lg text-[11px] font-bold border ${status === 'Izin' ? 'bg-rose-600 text-white border-rose-600' : 'bg-white text-stone-700 border-stone-200'}">Izin</button>
                </div>

                <div class="pt-2 border-t border-stone-100 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                  <button onclick="App.printPayslip('${emp.id}')" class="px-2.5 py-1 rounded-lg bg-stone-900 text-white font-bold">Slip Gaji</button>
                  <button onclick="App.printEmployeeIDCard('${emp.id}')" class="px-2.5 py-1 rounded-lg bg-amber-100 text-amber-950 font-bold">ID Card</button>
                  <button onclick="App.openEmployeeModal('${emp.id}')" class="px-2 py-1 rounded-lg bg-stone-100 text-stone-700 font-semibold">Edit</button>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>`;
  },

  openEmployeeModal(id = null) {
    const emp = id ? this.state.data.employees.find((x) => x.id === id) : null;
    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-3">
          <h3 class="font-extrabold text-sm">${emp ? 'Edit Data Pegawai' : 'Tambah Pegawai Baru'}</h3>
          <button onclick="App.closeModal()" class="text-xl text-stone-400">&times;</button>
        </div>
        <form onsubmit="App.saveEmployee(event, '${emp ? emp.id : ''}')" class="space-y-3">
          <input id="emp-name" type="text" required value="${Utils.esc(emp?.name || '')}" placeholder="Nama Lengkap Pegawai" class="w-full px-3 py-2 rounded-xl border text-xs" />
          <div class="grid grid-cols-2 gap-2">
            <select id="emp-role" class="px-3 py-2 rounded-xl border text-xs bg-white">
              <option value="Tukang" ${emp?.role === 'Tukang' ? 'selected' : ''}>Tukang Kayu / Mebel</option>
              <option value="Laden" ${emp?.role === 'Laden' ? 'selected' : ''}>Laden / Pembantu Tukang</option>
              <option value="Akunting" ${emp?.role === 'Akunting' ? 'selected' : ''}>Akunting / Kasir</option>
              <option value="Staf" ${emp?.role === 'Staf' ? 'selected' : ''}>Staf / Kurir</option>
            </select>
            <input id="emp-wage" type="number" required min="0" value="${Number(emp?.dailyWage || 120000)}" placeholder="Upah Harian (Rp)" class="px-3 py-2 rounded-xl border text-xs" />
          </div>
          <input id="emp-phone" type="tel" value="${Utils.esc(emp?.phone || '')}" placeholder="No. WhatsApp Pegawai" class="w-full px-3 py-2 rounded-xl border text-xs" />
          <div>
            <label class="block text-[11px] font-semibold text-stone-600 mb-1">Foto Pegawai (untuk ID Card)</label>
            <input id="emp-photo" type="file" accept="image/*" class="w-full text-xs" />
          </div>
          <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 text-white font-bold text-xs">Simpan Pegawai</button>
        </form>
      </div>`);
  },

  async saveEmployee(e, existingId) {
    e.preventDefault();
    const old = existingId ? this.state.data.employees.find((x) => x.id === existingId) : null;
    const f = document.getElementById('emp-photo').files[0];
    let photo = old ? old.photo : '';
    if (f) photo = await Utils.compressImage(f, 360, 0.75);

    await this.upsertRecord('employees', {
      id: existingId || Utils.uid('EMP'),
      name: document.getElementById('emp-name').value.trim(),
      role: document.getElementById('emp-role').value,
      phone: document.getElementById('emp-phone').value.trim(),
      dailyWage: Number(document.getElementById('emp-wage').value),
      joinDate: old ? old.joinDate : Utils.today(),
      photo,
      status: 'Aktif'
    });
    this.closeModal();
    this.renderCurrentView();
    this.toast('Data pegawai disimpan.', 'success');
  },

  async markAttendance(empId, status) {
    const emp = this.state.data.employees.find((x) => x.id === empId);
    if (!emp) return;
    const factor = status === 'Hadir' ? 1 : status === 'Setengah Hari' ? 0.5 : 0;
    const earned = Math.round(Number(emp.dailyWage || 0) * factor);
    const existing = this.state.data.attendance.find((a) => a.employeeId === empId && a.date === this.attDate);
    await this.upsertRecord('attendance', {
      id: existing ? existing.id : Utils.uid('ATT'),
      date: this.attDate,
      employeeId: emp.id,
      employeeName: emp.name,
      role: emp.role,
      status,
      dailyWage: emp.dailyWage,
      earnedWage: earned,
      paid: false
    });
    this.renderCurrentView();
    this.toast(`Absensi ${emp.name}: ${status}`, 'success');
  },

  printPayslip(empId) {
    const emp = this.state.data.employees.find((x) => x.id === empId);
    if (!emp) return;
    const monthPrefix = this.attDate.slice(0, 7);
    const records = this.state.data.attendance.filter((a) => a.employeeId === empId && String(a.date).startsWith(monthPrefix));
    const hadirCount = records.filter((r) => r.status === 'Hadir').length;
    const halfCount = records.filter((r) => r.status === 'Setengah Hari').length;
    const totalPay = records.reduce((s, r) => s + (Number(r.earnedWage) || 0), 0);

    const html = `
      <div style="max-width:620px;margin:0 auto;font-family:sans-serif;">
        ${this.renderLetterheadHTML('SLIP GAJI KARYAWAN')}
        <div style="font-size:12px;margin-bottom:12px;line-height:1.7;">
          <div><strong>Nama Pegawai:</strong> ${Utils.esc(emp.name)}</div>
          <div><strong>Jabatan:</strong> ${Utils.esc(emp.role)}</div>
          <div><strong>Periode Bulan:</strong> ${monthPrefix}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:16px;">
          <tr style="background:#f5f5f4;border-top:1px solid #111;border-bottom:1px solid #111;">
            <th style="padding:8px;text-align:left;">Rincian Kehadiran</th>
            <th style="padding:8px;text-align:right;">Jumlah</th>
          </tr>
          <tr style="border-bottom:1px solid #e7e5e4;">
            <td style="padding:8px;">Upah Harian Pokok</td>
            <td style="padding:8px;text-align:right;">${Utils.rp(emp.dailyWage)}</td>
          </tr>
          <tr style="border-bottom:1px solid #e7e5e4;">
            <td style="padding:8px;">Hadir Penuh (${hadirCount} hari) &amp; Setengah Hari (${halfCount} hari)</td>
            <td style="padding:8px;text-align:right;">${hadirCount + halfCount * 0.5} Hari Kerja</td>
          </tr>
          <tr style="background:#fffbeb;">
            <td style="padding:10px;font-weight:800;">TOTAL GAJI DITERIMA</td>
            <td style="padding:10px;text-align:right;font-weight:800;font-size:15px;color:#78350f;">${Utils.rp(totalPay)}</td>
          </tr>
        </table>
        <div style="display:flex;justify-content:space-between;margin-top:28px;font-size:12px;text-align:center;">
          <div>Penerima,<br/><br/><br/><strong>(${Utils.esc(emp.name)})</strong></div>
          <div>Mengetahui, Pimpinan/Akunting<br/><br/><br/><strong>(${Utils.esc(this.state.data.settings.bizName || 'Arefa Mebel')})</strong></div>
        </div>
      </div>`;
    this.triggerPrint(html);
  },

  printEmployeeIDCard(empId) {
    const emp = this.state.data.employees.find((x) => x.id === empId);
    const s = this.state.data.settings;
    if (!emp) return;
    const photo = emp.photo
      ? `<img src="${emp.photo}" style="width:92px;height:92px;border-radius:14px;object-fit:cover;border:3px solid #b45309;margin:0 auto;" />`
      : `<div style="width:92px;height:92px;border-radius:14px;background:#78350f;color:#fff;font-size:32px;font-weight:800;display:flex;align-items:center;justify-content:center;margin:0 auto;">${Utils.esc(emp.name[0])}</div>`;

    const html = `
      <div style="display:flex;justify-content:center;gap:24px;flex-wrap:wrap;font-family:sans-serif;padding:12px;">
        <!-- Depan ID Card -->
        <div style="width:240px;height:370px;border:2px solid #78350f;border-radius:16px;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between;background:#fff;">
          <div style="background:#78350f;color:#fff;padding:12px;text-align:center;">
            <div style="font-size:15px;font-weight:800;letter-spacing:0.03em;">${Utils.esc((s.bizName || 'AREFA MEBEL').toUpperCase())}</div>
            <div style="font-size:9px;opacity:0.9;">KARTU IDENTITAS PEGAWAI</div>
          </div>
          <div style="padding:14px;text-align:center;">
            ${photo}
            <div style="font-size:16px;font-weight:800;color:#1c1917;margin-top:10px;">${Utils.esc(emp.name)}</div>
            <div style="display:inline-block;margin-top:4px;padding:3px 12px;border-radius:999px;background:#fef3c7;color:#92400e;font-size:11px;font-weight:800;text-transform:uppercase;">${Utils.esc(emp.role)}</div>
            <div style="font-size:10px;color:#57534e;margin-top:8px;">ID: ${Utils.esc(emp.id)}</div>
          </div>
          <div style="background:#fafaf9;border-top:1px solid #e7e5e4;padding:8px;text-align:center;">
            ${Utils.renderLinearBarcodeSVG(emp.id, 180, 32)}
          </div>
        </div>
        <!-- Belakang ID Card -->
        <div style="width:240px;height:370px;border:2px solid #78350f;border-radius:16px;padding:16px;display:flex;flex-direction:column;justify-content:space-between;background:#fafaf9;text-align:center;">
          <div>
            <div style="font-size:13px;font-weight:800;color:#78350f;">${Utils.esc(s.bizName || 'AREFA MEBEL')}</div>
            <div style="font-size:10px;color:#44403c;margin-top:4px;">${Utils.esc(s.bizAddress || '')}</div>
            <div style="font-size:10px;color:#44403c;">Telp: ${Utils.esc(s.bizPhone || '')}</div>
          </div>
          <div>
            ${Utils.renderCodeSVG(emp.id, 110)}
            <p style="font-size:9px;color:#57534e;margin-top:8px;">Kartu ini adalah identitas resmi pegawai ${Utils.esc(s.bizName || 'Arefa Mebel')}.</p>
          </div>
          <div style="font-size:9px;color:#78716c;border-top:1px solid #d6d3d1;padding-top:6px;">Valid &amp; Terdaftar di Sistem</div>
        </div>
      </div>`;
    this.triggerPrint(html);
  },

  // --- DATA NASABAH & SCAN VALIDASI KWITANSI BER-BARCODE ---
  renderNasabahView(container) {
    const customers = this.state.data.customers || [];
    container.innerHTML = `
      <div class="space-y-4">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="font-extrabold text-lg text-stone-900">Data Nasabah / Pelanggan</h2>
            <p class="text-xs text-stone-500">Info WhatsApp pelanggan untuk pengiriman kwitansi ber-barcode &amp; promo</p>
          </div>
        </div>
        <div class="glass-card rounded-2xl p-4 overflow-x-auto">
          <table class="w-full text-left text-xs">
            <thead class="border-b border-stone-200 text-stone-500">
              <tr>
                <th class="py-2 pr-3">Nama Nasabah</th>
                <th class="py-2 pr-3">No. WhatsApp</th>
                <th class="py-2 pr-3">Alamat</th>
                <th class="py-2 pr-3">Total Belanja</th>
                <th class="py-2 text-right">Aksi WA</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-stone-100">
              ${customers.length === 0 ? '<tr><td colspan="5" class="py-6 text-center text-stone-400">Belum ada data nasabah tercatat.</td></tr>' : customers.map((c) => {
                const lastTx = this.state.data.transactions.find((t) => Utils.cleanPhone(t.customerPhone) === Utils.cleanPhone(c.phone));
                return `
                  <tr>
                    <td class="py-2.5 pr-3 font-bold text-stone-900">${Utils.esc(c.name)}</td>
                    <td class="py-2.5 pr-3 font-mono">${Utils.esc(c.phone)}</td>
                    <td class="py-2.5 pr-3 text-stone-600">${Utils.esc(c.address || '-')}</td>
                    <td class="py-2.5 pr-3 font-extrabold text-amber-800 tabular-nums">${Utils.rp(c.totalSpent || 0)} (${c.totalOrders || 1}x)</td>
                    <td class="py-2.5 text-right whitespace-nowrap space-x-1">
                      ${lastTx ? `<button onclick="App.sendReceiptToCustomerWA('${lastTx.id}')" class="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold">Kirim Kwitansi WA</button>` : ''}
                      <a href="https://wa.me/${Utils.cleanPhone(c.phone)}" target="_blank" rel="noopener" class="px-2.5 py-1 rounded-lg bg-stone-900 text-white text-[11px] font-bold inline-block">Chat WA</a>
                    </td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`;
  },

  scanResultHtml: '',
  scannerStream: null,

  renderScanValidasiView(container) {
    container.innerHTML = `
      <div class="max-w-xl mx-auto space-y-4">
        <div class="glass-card rounded-2xl p-5 space-y-4">
          <div class="flex items-center justify-between">
            <div>
              <h2 class="font-extrabold text-lg text-stone-900">Scan Validasi Kwitansi Ber-Barcode</h2>
              <p class="text-xs text-stone-500">Verifikasi keaslian &amp; status pembayaran kwitansi pelanggan</p>
            </div>
            <button onclick="App.startCameraScanner()" class="px-3.5 py-2 rounded-xl bg-amber-800 text-white text-xs font-bold">Buka Kamera Scan</button>
          </div>

          <div id="scanner-video-wrap" class="hidden rounded-2xl overflow-hidden bg-black relative">
            <video id="scanner-video" class="w-full h-56 object-cover" autoplay playsinline></video>
            <button onclick="App.stopCameraScanner()" class="absolute top-2 right-2 px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-bold">Tutup Kamera</button>
          </div>

          <form onsubmit="App.handleManualVerify(event)" class="flex gap-2">
            <input id="verify-code-input" type="text" required placeholder="Scan atau ketik No. Kwitansi (contoh: INV-261211-XXXX)" class="flex-1 px-3.5 py-2.5 rounded-xl border border-stone-300 text-xs font-mono" />
            <button type="submit" class="px-4 py-2.5 rounded-xl bg-stone-900 text-white text-xs font-bold">Validasi</button>
          </form>

          <div id="verify-result-box">${this.scanResultHtml}</div>
        </div>
      </div>`;
  },

  async startCameraScanner() {
    const wrap = document.getElementById('scanner-video-wrap');
    const video = document.getElementById('scanner-video');
    if (!wrap || !video) return;
    try {
      this.scannerStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      video.srcObject = this.scannerStream;
      wrap.classList.remove('hidden');

      if ('BarcodeDetector' in window) {
        const detector = new BarcodeDetector({ formats: ['qr_code', 'code_128', 'ean_13'] });
        const scanLoop = async () => {
          if (!this.scannerStream) return;
          try {
            const codes = await detector.detect(video);
            if (codes && codes.length > 0 && codes[0].rawValue) {
              this.stopCameraScanner();
              this.verifyInvoiceCode(codes[0].rawValue);
              return;
            }
          } catch {}
          requestAnimationFrame(scanLoop);
        };
        requestAnimationFrame(scanLoop);
      } else {
        this.toast('Kamera aktif. Jika auto-detect tidak tersedia di browser ini, masukkan kode kwitansi.', 'info');
      }
    } catch {
      this.toast('Izin kamera ditolak atau perangkat tidak memiliki kamera.', 'error');
    }
  },

  stopCameraScanner() {
    if (this.scannerStream) {
      this.scannerStream.getTracks().forEach((t) => t.stop());
      this.scannerStream = null;
    }
    const wrap = document.getElementById('scanner-video-wrap');
    if (wrap) wrap.classList.add('hidden');
  },

  handleManualVerify(e) {
    e.preventDefault();
    const code = document.getElementById('verify-code-input').value.trim();
    this.verifyInvoiceCode(code);
  },

  verifyInvoiceCode(code) {
    const clean = String(code || '').trim().toUpperCase();
    const tx = this.state.data.transactions.find(
      (t) => String(t.invoiceNo || '').toUpperCase() === clean || String(t.id || '').toUpperCase() === clean
    );
    if (tx) {
      this.scanResultHtml = `
        <div class="p-4 rounded-2xl bg-emerald-50 border-2 border-emerald-500 space-y-2 text-xs">
          <div class="flex items-center justify-between">
            <span class="px-2.5 py-0.5 rounded-full bg-emerald-700 text-white font-extrabold">KWITANSI VALID &amp; TERDAFTAR</span>
            <span class="font-mono font-bold text-emerald-950">${Utils.esc(tx.invoiceNo || tx.id)}</span>
          </div>
          <div class="grid grid-cols-2 gap-2 pt-1 text-stone-800">
            <div><strong>Pelanggan:</strong> ${Utils.esc(tx.customerName || '-')}</div>
            <div><strong>Tanggal:</strong> ${Utils.formatDate(tx.date)}</div>
            <div><strong>Total:</strong> ${Utils.rp(tx.amount)}</div>
            <div><strong>Status:</strong> <span class="font-extrabold text-emerald-800">${Utils.esc(tx.status)}</span></div>
          </div>
          <div class="text-stone-600"><strong>Item:</strong> ${Utils.esc(tx.description)}</div>
        </div>`;
      this.toast('Kwitansi Valid!', 'success');
    } else {
      this.scanResultHtml = `
        <div class="p-4 rounded-2xl bg-rose-50 border-2 border-rose-500 text-xs text-rose-900 font-bold">
          KWITANSI TIDAK DITEMUKAN / TIDAK VALID (${Utils.esc(clean)})
        </div>`;
      this.toast('Kode kwitansi tidak ditemukan.', 'error');
    }
    const box = document.getElementById('verify-result-box');
    if (box) box.innerHTML = this.scanResultHtml;
  },


  // --------------------------------------------------------------------------
  // 9. LAPORAN BULANAN, PORTOFOLIO BISNIS & AUDIT PRODUK, PESAN INTERNAL, PENGATURAN
  // --------------------------------------------------------------------------
  reportMonth: Utils.today().slice(0, 7),

  computeProductAudit() {
    const products = this.state.data.products || [];
    const txs = this.state.data.transactions.filter((t) => t.type === 'income');
    const soldMap = {};
    products.forEach((p) => { soldMap[p.id] = { product: p, qtySold: 0, revenue: 0 }; });

    txs.forEach((t) => {
      try {
        const items = JSON.parse(t.itemsJson || '[]');
        items.forEach((it) => {
          if (it.productId && soldMap[it.productId]) {
            soldMap[it.productId].qtySold += Number(it.qty || 0);
            soldMap[it.productId].revenue += Number(it.price || 0) * Number(it.qty || 0);
          }
        });
      } catch {}
    });

    const ranked = Object.values(soldMap).sort((a, b) => b.qtySold - a.qtySold || b.revenue - a.revenue);
    const bestSellers = ranked.filter((r) => r.qtySold > 0).slice(0, 5);
    const slowMovers = [...ranked].reverse().filter((r) => r.qtySold === 0 || r.qtySold <= 1).slice(0, 5);

    const recommendations = [];
    if (bestSellers.length > 0) {
      recommendations.push(`Prioritaskan stok dan produksi untuk produk terlaris "${bestSellers[0].product.name}" (terjual ${bestSellers[0].qtySold} ${bestSellers[0].product.unit || 'unit'}) agar tidak kehilangan momentum penjualan.`);
    }
    if (slowMovers.length > 0) {
      recommendations.push(`Buat paket bundling diskon atau posting promo berkala ke Status WA & Facebook untuk produk pergerakan lambat seperti "${slowMovers[0].product.name}" guna mempercepat perputaran modal.`);
    }
    const lowStockCount = products.filter((p) => Number(p.stock) <= Number(p.minStock || 2)).length;
    if (lowStockCount > 0) {
      recommendations.push(`Segera lakukan pengadaan ulang untuk ${lowStockCount} item yang berada di batas stok minimum untuk mencegah kekosongan katalog.`);
    }
    recommendations.push('Optimalkan layanan BRILink dan pembayaran QRIS di setiap pengiriman mebel/galam untuk meningkatkan margin pendapatan non-produk serta mempercepat pelunasan piutang.');

    return { ranked, bestSellers, slowMovers, recommendations };
  },

  renderLaporanAuditView(container) {
    const m = this.reportMonth;
    const mTxs = this.state.data.transactions.filter((t) => String(t.date).startsWith(m));
    const mBri = this.state.data.brilink.filter((b) => String(b.date).startsWith(m));
    const inc = mTxs.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.paidAmount ?? t.amount ?? 0), 0)
      + mBri.reduce((s, b) => s + Number(b.adminFee || 0), 0);
    const exp = mTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);
    const audit = this.computeProductAudit();

    container.innerHTML = `
      <div class="space-y-5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 class="font-extrabold text-lg text-stone-900">Laporan Bulanan, Portofolio &amp; Audit Bisnis</h2>
            <p class="text-xs text-stone-500">Rekapan keuangan bulanan &amp; analisis barang paling laku / tidak laku</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <input type="month" value="${m}" onchange="App.reportMonth=this.value; App.renderCurrentView()" class="px-3 py-1.5 rounded-xl border border-stone-300 text-xs bg-white font-bold" />
            <button onclick="App.printMonthlyReport()" class="px-3.5 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold">Cetak Laporan Bulanan</button>
            <button onclick="App.printBusinessPortfolioAudit()" class="px-3.5 py-2 rounded-xl bg-amber-800 text-white text-xs font-bold">Cetak Portofolio &amp; Audit</button>
          </div>
        </div>

        <!-- Ringkasan Bulan Terpilih -->
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div class="glass-card rounded-2xl p-4">
            <span class="text-[11px] font-bold text-stone-500 uppercase">Pemasukan (${m})</span>
            <div class="text-xl font-extrabold text-emerald-700 mt-1 tabular-nums">${Utils.rp(inc)}</div>
          </div>
          <div class="glass-card rounded-2xl p-4">
            <span class="text-[11px] font-bold text-stone-500 uppercase">Pengeluaran (${m})</span>
            <div class="text-xl font-extrabold text-rose-700 mt-1 tabular-nums">${Utils.rp(exp)}</div>
          </div>
          <div class="glass-card rounded-2xl p-4">
            <span class="text-[11px] font-bold text-stone-500 uppercase">Laba / Selisih Bersih (${m})</span>
            <div class="text-xl font-extrabold text-amber-900 mt-1 tabular-nums">${Utils.rp(inc - exp)}</div>
          </div>
        </div>

        <!-- Audit Barang Laku & Tidak Laku -->
        <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div class="glass-card rounded-2xl p-4 space-y-2.5">
            <h3 class="font-extrabold text-sm text-emerald-800">Audit Barang Paling Laku (Fast-Moving)</h3>
            ${audit.bestSellers.length === 0 ? '<p class="text-xs text-stone-400">Belum ada data penjualan produk.</p>' : audit.bestSellers.map((item, idx) => `
              <div class="flex items-center justify-between p-2.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs">
                <div>
                  <span class="font-extrabold text-emerald-900">#${idx + 1} ${Utils.esc(item.product.name)}</span>
                  <div class="text-[11px] text-stone-500">Kategori: ${Utils.esc(item.product.category)} &bull; Sisa Stok: ${item.product.stock}</div>
                </div>
                <div class="text-right">
                  <div class="font-extrabold text-emerald-800">${item.qtySold} ${Utils.esc(item.product.unit || 'Unit')}</div>
                  <div class="text-[10px] text-stone-500">${Utils.rp(item.revenue)}</div>
                </div>
              </div>`).join('')}
          </div>

          <div class="glass-card rounded-2xl p-4 space-y-2.5">
            <h3 class="font-extrabold text-sm text-rose-800">Audit Barang Kurang / Tidak Laku (Slow-Moving)</h3>
            ${audit.slowMovers.length === 0 ? '<p class="text-xs text-stone-400">Semua produk bergerak aktif.</p>' : audit.slowMovers.map((item) => `
              <div class="flex items-center justify-between p-2.5 rounded-xl bg-rose-50/70 border border-rose-200 text-xs">
                <div>
                  <span class="font-extrabold text-rose-950">${Utils.esc(item.product.name)}</span>
                  <div class="text-[11px] text-stone-500">Stok Mengendap: ${item.product.stock} ${Utils.esc(item.product.unit || 'Unit')}</div>
                </div>
                <div class="text-right">
                  <span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-[10px]">Terjual: ${item.qtySold}</span>
                </div>
              </div>`).join('')}
          </div>
        </div>

        <!-- Saran Pengembangan Bisnis -->
        <div class="glass-card rounded-2xl p-4 space-y-2">
          <h3 class="font-extrabold text-sm text-stone-900">Saran Pengembangan Bisnis Otomatis</h3>
          <ul class="space-y-1.5 text-xs text-stone-700 list-disc pl-5">
            ${audit.recommendations.map((r) => `<li>${Utils.esc(r)}</li>`).join('')}
          </ul>
        </div>
      </div>`;
  },

  printMonthlyReport() {
    const m = this.reportMonth;
    const mTxs = this.state.data.transactions.filter((t) => String(t.date).startsWith(m));
    const mBri = this.state.data.brilink.filter((b) => String(b.date).startsWith(m));
    const briProfit = mBri.reduce((s, b) => s + Number(b.adminFee || 0), 0);
    const inc = mTxs.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.paidAmount ?? t.amount ?? 0), 0) + briProfit;
    const exp = mTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount || 0), 0);
    const unpaidDebts = this.state.data.debts.filter((d) => d.status !== 'Lunas');

    const html = `
      <div style="font-family:sans-serif;font-size:12px;">
        ${this.renderLetterheadHTML(`LAPORAN BULANAN (${m})`)}
        <div style="display:flex;gap:12px;margin-bottom:16px;">
          <div style="flex:1;padding:10px;border:1px solid #d6d3d1;border-radius:8px;">
            <div style="font-size:10px;color:#57534e;">TOTAL PEMASUKAN</div>
            <div style="font-size:16px;font-weight:800;color:#047857;">${Utils.rp(inc)}</div>
          </div>
          <div style="flex:1;padding:10px;border:1px solid #d6d3d1;border-radius:8px;">
            <div style="font-size:10px;color:#57534e;">TOTAL PENGELUARAN</div>
            <div style="font-size:16px;font-weight:800;color:#be123c;">${Utils.rp(exp)}</div>
          </div>
          <div style="flex:1;padding:10px;border:1px solid #d6d3d1;border-radius:8px;">
            <div style="font-size:10px;color:#57534e;">SISA SALDO BERSIH</div>
            <div style="font-size:16px;font-weight:800;color:#78350f;">${Utils.rp(inc - exp)}</div>
          </div>
        </div>
        <h4 style="margin:10px 0 6px;font-weight:800;">Rincian Transaksi Bulan ${m}</h4>
        <table style="width:100%;border-collapse:collapse;font-size:11px;margin-bottom:16px;">
          <thead>
            <tr style="background:#f5f5f4;border-top:1px solid #111;border-bottom:1px solid #111;">
              <th style="padding:6px;text-align:left;">Tanggal</th>
              <th style="padding:6px;text-align:left;">Kategori</th>
              <th style="padding:6px;text-align:left;">Keterangan</th>
              <th style="padding:6px;text-align:right;">Masuk</th>
              <th style="padding:6px;text-align:right;">Keluar</th>
            </tr>
          </thead>
          <tbody>
            ${mTxs.map((t) => `
              <tr style="border-bottom:1px solid #e7e5e4;">
                <td style="padding:6px;">${Utils.formatDate(t.date)}</td>
                <td style="padding:6px;">${Utils.esc(t.category)}</td>
                <td style="padding:6px;">${Utils.esc(t.description)}</td>
                <td style="padding:6px;text-align:right;">${t.type === 'income' ? Utils.rp(t.paidAmount ?? t.amount) : '-'}</td>
                <td style="padding:6px;text-align:right;">${t.type === 'expense' ? Utils.rp(t.amount) : '-'}</td>
              </tr>`).join('')}
            ${briProfit > 0 ? `
              <tr style="border-bottom:1px solid #e7e5e4;">
                <td style="padding:6px;">${m}</td>
                <td style="padding:6px;">Profit Admin BRILink</td>
                <td style="padding:6px;">Total ${mBri.length} transaksi BRILink</td>
                <td style="padding:6px;text-align:right;">${Utils.rp(briProfit)}</td>
                <td style="padding:6px;text-align:right;">-</td>
              </tr>` : ''}
          </tbody>
        </table>
        <h4 style="margin:10px 0 6px;font-weight:800;">Rekap Hutang / Piutang Belum Lunas (${unpaidDebts.length})</h4>
        <table style="width:100%;border-collapse:collapse;font-size:11px;">
          <thead>
            <tr style="background:#f5f5f4;border-top:1px solid #111;border-bottom:1px solid #111;">
              <th style="padding:6px;text-align:left;">Nama</th>
              <th style="padding:6px;text-align:left;">Jenis</th>
              <th style="padding:6px;text-align:left;">Jatuh Tempo</th>
              <th style="padding:6px;text-align:right;">Sisa</th>
            </tr>
          </thead>
          <tbody>
            ${unpaidDebts.map((d) => `
              <tr style="border-bottom:1px solid #e7e5e4;">
                <td style="padding:6px;">${Utils.esc(d.personName)}</td>
                <td style="padding:6px;text-transform:uppercase;">${Utils.esc(d.type)}</td>
                <td style="padding:6px;">${Utils.formatDate(d.dueDate)}</td>
                <td style="padding:6px;text-align:right;font-weight:700;">${Utils.rp(d.remainingAmount)}</td>
              </tr>`).join('')}
          </tbody>
        </table>
      </div>`;
    this.triggerPrint(html);
  },

  printBusinessPortfolioAudit() {
    const s = this.state.data.settings;
    const fin = this.computeFinancialSummary();
    const audit = this.computeProductAudit();
    const products = this.state.data.products || [];

    const html = `
      <div style="font-family:sans-serif;font-size:12px;line-height:1.5;">
        ${this.renderLetterheadHTML('PORTOFOLIO & AUDIT BISNIS')}
        <div style="margin-bottom:14px;">
          <h3 style="font-size:14px;font-weight:800;color:#78350f;margin-bottom:4px;">1. Profil &amp; Kinerja Usaha</h3>
          <p>${Utils.esc(s.bizName || 'Arefa Mebel')} bergerak di bidang produksi &amp; penjualan mebel, kayu galam konstruksi, serta layanan transaksi keuangan BRILink. Total pendapatan tercatat sebesar <strong>${Utils.rp(fin.grandIncome)}</strong> dengan saldo kas berjalan <strong>${Utils.rp(fin.balance)}</strong> dan katalog aktif sebanyak <strong>${products.length} item</strong>.</p>
        </div>

        <div style="margin-bottom:14px;">
          <h3 style="font-size:14px;font-weight:800;color:#047857;margin-bottom:6px;">2. Audit Barang Paling Laku (Fast-Moving)</h3>
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead><tr style="background:#ecfdf5;border-bottom:1px solid #047857;"><th style="padding:6px;text-align:left;">Produk</th><th style="padding:6px;">Kategori</th><th style="padding:6px;text-align:right;">Terjual</th><th style="padding:6px;text-align:right;">Omzet</th></tr></thead>
            <tbody>
              ${audit.bestSellers.map((b) => `<tr style="border-bottom:1px solid #e7e5e4;"><td style="padding:6px;font-weight:700;">${Utils.esc(b.product.name)}</td><td style="padding:6px;text-align:center;">${Utils.esc(b.product.category)}</td><td style="padding:6px;text-align:right;">${b.qtySold} ${Utils.esc(b.product.unit || 'Unit')}</td><td style="padding:6px;text-align:right;">${Utils.rp(b.revenue)}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>

        <div style="margin-bottom:14px;">
          <h3 style="font-size:14px;font-weight:800;color:#be123c;margin-bottom:6px;">3. Audit Barang Kurang / Tidak Laku (Slow-Moving)</h3>
          <table style="width:100%;border-collapse:collapse;font-size:11px;">
            <thead><tr style="background:#fff1f2;border-bottom:1px solid #be123c;"><th style="padding:6px;text-align:left;">Produk</th><th style="padding:6px;">Stok Mengendap</th><th style="padding:6px;text-align:right;">Terjual</th></tr></thead>
            <tbody>
              ${audit.slowMovers.map((sm) => `<tr style="border-bottom:1px solid #e7e5e4;"><td style="padding:6px;font-weight:700;">${Utils.esc(sm.product.name)}</td><td style="padding:6px;text-align:center;">${sm.product.stock} ${Utils.esc(sm.product.unit || 'Unit')}</td><td style="padding:6px;text-align:right;">${sm.qtySold}</td></tr>`).join('')}
            </tbody>
          </table>
        </div>

        <div>
          <h3 style="font-size:14px;font-weight:800;color:#1c1917;margin-bottom:6px;">4. Rekomendasi Strategis Pengembangan Bisnis</h3>
          <ul style="padding-left:18px;">
            ${audit.recommendations.map((r) => `<li style="margin-bottom:4px;">${Utils.esc(r)}</li>`).join('')}
          </ul>
        </div>
      </div>`;
    this.triggerPrint(html);
  },

  // --- KOMUNIKASI INTERNAL (PESAN ANTAR AKUN) ---
  async renderPesanView(container) {
    const u = this.state.currentUser;
    const users = this.state.data.users.filter((x) => x.id !== u.id);
    const msgs = [...this.state.data.messages].sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)));

    // Tandai pesan masuk sebagai terbaca
    for (const m of msgs) {
      if (!m.read && m.senderId !== u.id && (m.receiverId === u.id || m.receiverId === 'ALL')) {
        await this.upsertRecord('messages', { ...m, read: true });
      }
    }
    this.renderShell();

    container.innerHTML = `
      <div class="max-w-3xl mx-auto space-y-4">
        <div class="glass-card rounded-2xl p-4">
          <h2 class="font-extrabold text-lg text-stone-900">Komunikasi Internal Antar Akun</h2>
          <p class="text-xs text-stone-500">Koordinasi langsung Owner, Akunting, Staf &amp; Suplayer</p>
        </div>

        <div class="glass-card rounded-2xl p-4 space-y-3 max-h-[420px] overflow-y-auto">
          ${msgs.length === 0 ? '<p class="text-xs text-stone-400 text-center py-8">Belum ada pesan internal.</p>' : msgs.map((m) => {
            const isMine = m.senderId === u.id;
            return `
              <div class="flex flex-col ${isMine ? 'items-end' : 'items-start'}">
                <div class="max-w-[82%] rounded-2xl px-3.5 py-2.5 text-xs ${isMine ? 'bg-amber-800 text-white' : 'bg-white border border-stone-200 text-stone-800'}">
                  <div class="flex items-center justify-between gap-3 text-[10px] opacity-80 mb-1">
                    <strong>${Utils.esc(m.senderName)} (${Utils.esc(m.senderRole)})</strong>
                    <span>&rarr; ${Utils.esc(m.receiverName || 'Semua')}</span>
                  </div>
                  <p class="whitespace-pre-line">${Utils.esc(m.text)}</p>
                  <div class="text-[9px] opacity-70 mt-1 text-right">${Utils.formatDateTime(m.timestamp)}</div>
                </div>
              </div>`;
          }).join('')}
        </div>

        <form onsubmit="App.sendInternalMessage(event)" class="glass-card rounded-2xl p-3 flex flex-col sm:flex-row gap-2">
          <select id="msg-to" class="px-3 py-2 rounded-xl border border-stone-300 text-xs bg-white font-semibold">
            <option value="ALL">Kirim ke Semua Akun</option>
            ${users.map((usr) => `<option value="${usr.id}">${Utils.esc(usr.name)} (${Utils.esc(usr.role)})</option>`).join('')}
          </select>
          <input id="msg-text" type="text" required placeholder="Tulis pesan koordinasi..." class="flex-1 px-3.5 py-2 rounded-xl border border-stone-300 text-xs" />
          <button type="submit" class="px-4 py-2 rounded-xl bg-amber-800 hover:bg-amber-900 text-white font-bold text-xs">Kirim</button>
        </form>
      </div>`;
  },

  async sendInternalMessage(e) {
    e.preventDefault();
    const u = this.state.currentUser;
    const toId = document.getElementById('msg-to').value;
    const targetUser = this.state.data.users.find((x) => x.id === toId);
    await this.upsertRecord('messages', {
      id: Utils.uid('MSG'),
      senderId: u.id,
      senderName: u.name,
      senderRole: u.role,
      receiverId: toId,
      receiverName: toId === 'ALL' ? 'Semua Staf' : (targetUser ? targetUser.name : 'Staf'),
      text: document.getElementById('msg-text').value.trim(),
      timestamp: Utils.nowIso(),
      read: false
    });
    this.renderCurrentView();
  },

  // --- PENGATURAN LENGKAP (IDENTITAS USAHA, MAPS, BARCODE BAYAR, AKUN & RBAC, BACKGROUND, RESET) ---
  renderPengaturanView(container) {
    const s = this.state.data.settings;
    const u = this.state.currentUser;
    const isOwner = u && u.role === 'Owner';
    const users = this.state.data.users || [];

    container.innerHTML = `
      <div class="space-y-6">
        <div class="flex items-center justify-between">
          <div>
            <h2 class="font-extrabold text-lg text-stone-900">Pengaturan Sistem, Identitas &amp; Hak Akses</h2>
            <p class="text-xs text-stone-500">Kop Dokumen, Google Maps, Barcode Pembayaran, Background &amp; Manajemen Akun</p>
          </div>
          <button onclick="App.openProfileCustomizeModal()" class="px-3.5 py-2 rounded-xl bg-stone-900 text-white text-xs font-bold">Edit Profil &amp; Banner Saya</button>
        </div>

        <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <!-- Identitas Usaha, Google Maps & Barcode Pembayaran -->
          <form onsubmit="App.saveBusinessSettings(event)" class="glass-card rounded-2xl p-4 sm:p-5 space-y-3.5">
            <h3 class="font-extrabold text-sm text-stone-900 border-b border-stone-200 pb-2">Identitas Usaha, Kop &amp; Barcode Pembayaran</h3>
            <div>
              <label class="block text-xs font-semibold mb-1">Nama Usaha</label>
              <input id="set-biz-name" type="text" required value="${Utils.esc(s.bizName || 'Arefa Mebel')}" class="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">Slogan / Deskripsi Singkat</label>
              <input id="set-biz-tag" type="text" value="${Utils.esc(s.bizTagline || '')}" class="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">Alamat Lengkap (Otomatis di Kop Dokumen)</label>
              <input id="set-biz-addr" type="text" required value="${Utils.esc(s.bizAddress || '')}" class="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="block text-xs font-semibold mb-1">No. HP / WA Usaha</label>
                <input id="set-biz-phone" type="text" value="${Utils.esc(s.bizPhone || '')}" class="w-full px-3 py-2 rounded-xl border text-xs" />
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Email Usaha</label>
                <input id="set-biz-email" type="email" value="${Utils.esc(s.bizEmail || '')}" class="w-full px-3 py-2 rounded-xl border text-xs" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">No. WhatsApp Akunting (Tujuan Notifikasi Order &amp; Stok)</label>
              <input id="set-acc-phone" type="text" required value="${Utils.esc(s.accountingPhone || '')}" class="w-full px-3 py-2 rounded-xl border border-amber-300 bg-amber-50/50 text-xs font-semibold" />
            </div>

            <!-- Koordinat Google Maps -->
            <div class="p-3 rounded-xl bg-stone-50 border border-stone-200 space-y-2">
              <div class="flex items-center justify-between">
                <span class="text-xs font-bold text-stone-800">Titik Koordinat Google Maps Toko</span>
                <button type="button" onclick="App.detectCurrentGPS()" class="px-2.5 py-1 rounded-lg bg-blue-600 text-white text-[11px] font-bold">Ambil GPS Saat Ini</button>
              </div>
              <div class="grid grid-cols-2 gap-2">
                <input id="set-map-lat" type="text" value="${Utils.esc(s.mapLat || '')}" placeholder="Latitude (-8.5833)" class="px-3 py-1.5 rounded-lg border text-xs bg-white" />
                <input id="set-map-lng" type="text" value="${Utils.esc(s.mapLng || '')}" placeholder="Longitude (116.1167)" class="px-3 py-1.5 rounded-lg border text-xs bg-white" />
              </div>
            </div>

            <!-- Upload Logo & Barcode Pembayaran -->
            <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label class="block text-xs font-semibold mb-1">Upload Logo Usaha</label>
                <input id="set-logo-file" type="file" accept="image/*" class="w-full text-xs" />
              </div>
              <div>
                <label class="block text-xs font-semibold mb-1">Upload Barcode Pembayaran (QRIS)</label>
                <input id="set-qr-file" type="file" accept="image/*" class="w-full text-xs" />
              </div>
            </div>
            <div>
              <label class="block text-xs font-semibold mb-1">Info Rekening / Keterangan Pembayaran</label>
              <input id="set-bank-info" type="text" value="${Utils.esc(s.paymentBankInfo || '')}" placeholder="Contoh: BRI 1234-5678-90 a.n. Arefa Mebel" class="w-full px-3 py-2 rounded-xl border text-xs" />
            </div>
            <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 hover:bg-amber-900 text-white font-bold text-xs">Simpan Identitas &amp; Konfigurasi</button>
          </form>

          <!-- Background Aplikasi & Manajemen Akun / Reset -->
          <div class="space-y-5">
            <!-- Ubah Background Aplikasi -->
            <div class="glass-card rounded-2xl p-4 space-y-3">
              <h3 class="font-extrabold text-sm text-stone-900 border-b border-stone-200 pb-2">Tampilan &amp; Background Aplikasi</h3>
              <div class="grid grid-cols-4 gap-2">
                ${[
                  { id: 'ivory', label: 'Ivory', color: '#f6f5f2' },
                  { id: 'warm_wood', label: 'Kayu Jati', color: '#fde68a' },
                  { id: 'emerald', label: 'Emerald', color: '#d1fae5' },
                  { id: 'slate', label: 'Modern', color: '#e2e8f0' }
                ].map((bg) => `
                  <button type="button" onclick="App.setAppBgPreset('${bg.id}')" class="p-2 rounded-xl border text-center text-[11px] font-bold ${s.bgPreset === bg.id && !s.bgCustomImage ? 'border-amber-800 ring-2 ring-amber-300' : 'border-stone-200'}" style="background:${bg.color}">
                    ${bg.label}
                  </button>`).join('')}
              </div>
              <div class="flex items-center gap-2 pt-1">
                <input id="custom-bg-file" type="file" accept="image/*" onchange="App.uploadCustomAppBg(this)" class="flex-1 text-xs" />
                ${s.bgCustomImage ? `<button type="button" onclick="App.clearCustomAppBg()" class="px-2.5 py-1 rounded-lg bg-rose-100 text-rose-700 text-xs font-bold">Hapus Wallpaper</button>` : ''}
              </div>
            </div>

            <!-- Manajemen Akun & Hak Akses (Khusus Owner) -->
            ${isOwner ? `
              <div class="glass-card rounded-2xl p-4 space-y-3">
                <div class="flex items-center justify-between border-b border-stone-200 pb-2">
                  <h3 class="font-extrabold text-sm text-stone-900">Manajemen Akun &amp; Hak Akses (Owner)</h3>
                  <button onclick="App.openUserAccountModal()" class="px-3 py-1.5 rounded-xl bg-amber-800 text-white text-xs font-bold">+ Buat Akun Baru</button>
                </div>
                <div class="space-y-2 max-h-60 overflow-y-auto">
                  ${users.map((usr) => `
                    <div class="flex items-center justify-between p-2.5 rounded-xl bg-stone-50 border border-stone-200 text-xs">
                      <div>
                        <p class="font-bold text-stone-900">${Utils.esc(usr.name)} <span class="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px]">${Utils.esc(usr.role)}</span></p>
                        <p class="text-[11px] text-stone-500">User: <strong>${Utils.esc(usr.username)}</strong> &bull; Akses: ${usr.role === 'Owner' ? 'Semua Modul' : (usr.permissions || []).length + ' Modul'}</p>
                      </div>
                      <div class="flex gap-1">
                        <button onclick="App.openUserAccountModal('${usr.id}')" class="px-2 py-1 rounded bg-white border text-[11px] font-bold">Edit</button>
                        ${usr.id !== 'USR-OWNER' ? `<button onclick="App.deleteUserAccount('${usr.id}')" class="px-2 py-1 rounded bg-rose-100 text-rose-700 text-[11px] font-bold">Hapus</button>` : ''}
                      </div>
                    </div>`).join('')}
                </div>
              </div>

              <!-- Menu Reset & Hapus Data -->
              <div class="glass-card rounded-2xl p-4 border-2 border-rose-200 space-y-2.5">
                <h3 class="font-extrabold text-sm text-rose-800">Reset &amp; Hapus Data Aplikasi</h3>
                <div class="flex flex-wrap gap-2">
                  <button onclick="App.confirmResetData('transactions')" class="px-3 py-2 rounded-xl bg-amber-100 hover:bg-amber-200 text-amber-950 text-xs font-bold">Reset Transaksi &amp; Hutang</button>
                  <button onclick="App.confirmResetData('all')" class="px-3 py-2 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold">Hapus Seluruh Data (Reset Total)</button>
                </div>
              </div>
            ` : ''}
          </div>
        </div>
      </div>`;
  },

  detectCurrentGPS() {
    if (!navigator.geolocation) {
      this.toast('GPS tidak didukung di browser ini.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        document.getElementById('set-map-lat').value = pos.coords.latitude.toFixed(6);
        document.getElementById('set-map-lng').value = pos.coords.longitude.toFixed(6);
        this.toast('Koordinat GPS berhasil diambil.', 'success');
      },
      () => this.toast('Gagal mengambil lokasi GPS. Pastikan izin lokasi aktif.', 'error')
    );
  },

  async saveBusinessSettings(e) {
    e.preventDefault();
    await this.saveSetting('bizName', document.getElementById('set-biz-name').value.trim(), false);
    await this.saveSetting('bizTagline', document.getElementById('set-biz-tag').value.trim(), false);
    await this.saveSetting('bizAddress', document.getElementById('set-biz-addr').value.trim(), false);
    await this.saveSetting('bizPhone', document.getElementById('set-biz-phone').value.trim(), false);
    await this.saveSetting('bizEmail', document.getElementById('set-biz-email').value.trim(), false);
    await this.saveSetting('accountingPhone', document.getElementById('set-acc-phone').value.trim(), false);
    await this.saveSetting('mapLat', document.getElementById('set-map-lat').value.trim(), false);
    await this.saveSetting('mapLng', document.getElementById('set-map-lng').value.trim(), false);
    await this.saveSetting('paymentBankInfo', document.getElementById('set-bank-info').value.trim(), false);

    const logoFile = document.getElementById('set-logo-file').files[0];
    const qrFile = document.getElementById('set-qr-file').files[0];
    if (logoFile) {
      const logoB64 = await Utils.compressImage(logoFile, 300, 0.8);
      await this.saveSetting('bizLogo', logoB64, false);
    }
    if (qrFile) {
      const qrB64 = await Utils.compressImage(qrFile, 500, 0.85);
      await this.saveSetting('paymentBarcode', qrB64, false);
    }

    await this.pushFullSnapshotToCloud();
    this.renderShell();
    this.renderCurrentView();
    this.toast('Identitas usaha & konfigurasi tersimpan.', 'success');
  },

  async setAppBgPreset(presetId) {
    await this.saveSetting('bgCustomImage', '', false);
    await this.saveSetting('bgPreset', presetId, true);
    this.applyThemeBackground();
    this.renderCurrentView();
  },

  async uploadCustomAppBg(input) {
    const file = input.files[0];
    if (!file) return;
    const b64 = await Utils.compressImage(file, 1280, 0.72);
    await this.saveSetting('bgCustomImage', b64, false);
    this.applyThemeBackground();
    this.renderCurrentView();
    this.toast('Wallpaper aplikasi diterapkan.', 'success');
  },

  async clearCustomAppBg() {
    await this.saveSetting('bgCustomImage', '', false);
    this.applyThemeBackground();
    this.renderCurrentView();
  },

  openUserAccountModal(userId = null) {
    const usr = userId ? this.state.data.users.find((x) => x.id === userId) : null;
    const privateModules = MODULE_DEFS.filter((m) => !m.public);
    const currentPerms = usr ? (usr.permissions || []) : ['dashboard', 'pos_kasir', 'stok', 'keuangan_rutin', 'hutang', 'absensi_gaji', 'nasabah', 'scan_validasi', 'pesan'];

    this.openModal(`
      <div class="p-5">
        <div class="flex items-center justify-between mb-3">
          <h3 class="font-extrabold text-sm">${usr ? 'Edit Akun & Hak Akses' : 'Buat Akun Staf / Akunting / Suplayer'}</h3>
          <button onclick="App.closeModal()" class="text-xl text-stone-400">&times;</button>
        </div>
        <form onsubmit="App.saveUserAccount(event, '${usr ? usr.id : ''}')" class="space-y-3">
          <div class="grid grid-cols-2 gap-2">
            <input id="usr-name" type="text" required value="${Utils.esc(usr?.name || '')}" placeholder="Nama Lengkap" class="px-3 py-2 rounded-xl border text-xs" />
            <select id="usr-role" onchange="App.applyRolePresetPermissions(this.value)" class="px-3 py-2 rounded-xl border text-xs bg-white font-bold">
              <option value="Akunting" ${usr?.role === 'Akunting' ? 'selected' : ''}>Akunting</option>
              <option value="Staf" ${usr?.role === 'Staf' ? 'selected' : ''}>Staf</option>
              <option value="Suplayer" ${usr?.role === 'Suplayer' ? 'selected' : ''}>Suplayer</option>
              <option value="Owner" ${usr?.role === 'Owner' ? 'selected' : ''}>Owner</option>
            </select>
          </div>
          <div class="grid grid-cols-2 gap-2">
            <input id="usr-username" type="text" required value="${Utils.esc(usr?.username || '')}" placeholder="Username Login" class="px-3 py-2 rounded-xl border text-xs" />
            <input id="usr-password" type="text" required value="${Utils.esc(usr?.password || '')}" placeholder="Password Login" class="px-3 py-2 rounded-xl border text-xs" />
          </div>
          <input id="usr-phone" type="tel" value="${Utils.esc(usr?.phone || '')}" placeholder="No. WhatsApp Akun" class="w-full px-3 py-2 rounded-xl border text-xs" />

          <div>
            <label class="block text-xs font-bold text-stone-800 mb-1.5">Pembagian Hak Akses Modul:</label>
            <div class="grid grid-cols-2 gap-1.5 max-h-44 overflow-y-auto p-2.5 rounded-xl bg-stone-50 border border-stone-200">
              ${privateModules.map((m) => `
                <label class="flex items-center gap-2 text-[11px] font-medium text-stone-700 cursor-pointer">
                  <input type="checkbox" name="usr-perms" value="${m.id}" ${currentPerms.includes(m.id) ? 'checked' : ''} class="rounded text-amber-800" />
                  <span>${m.label}</span>
                </label>`).join('')}
            </div>
          </div>

          <button type="submit" class="w-full py-2.5 rounded-xl bg-amber-800 text-white font-bold text-xs">Simpan Akun &amp; Hak Akses</button>
        </form>
      </div>`);
  },

  applyRolePresetPermissions(role) {
    const presets = {
      Owner: MODULE_DEFS.filter((m) => !m.public).map((m) => m.id),
      Akunting: ['dashboard', 'pos_kasir', 'brilink', 'stok', 'keuangan_rutin', 'hutang', 'absensi_gaji', 'nasabah', 'scan_validasi', 'laporan_audit', 'pesan'],
      Staf: ['pos_kasir', 'brilink', 'stok', 'scan_validasi', 'pesan'],
      Suplayer: ['stok', 'pesan']
    };
    const list = presets[role] || [];
    document.querySelectorAll('input[name="usr-perms"]').forEach((cb) => {
      cb.checked = list.includes(cb.value);
    });
  },

  async saveUserAccount(e, existingId) {
    e.preventDefault();
    const old = existingId ? this.state.data.users.find((x) => x.id === existingId) : null;
    const perms = Array.from(document.querySelectorAll('input[name="usr-perms"]:checked')).map((cb) => cb.value);
    const updated = {
      id: existingId || Utils.uid('USR'),
      name: document.getElementById('usr-name').value.trim(),
      role: document.getElementById('usr-role').value,
      username: document.getElementById('usr-username').value.trim(),
      password: document.getElementById('usr-password').value.trim(),
      phone: document.getElementById('usr-phone').value.trim(),
      permissions: perms,
      avatar: old ? old.avatar : '',
      banner: old ? old.banner : ''
    };
    await this.upsertRecord('users', updated);
    if (this.state.currentUser && this.state.currentUser.id === updated.id) {
      this.state.currentUser = updated;
      localStorage.setItem('arefa_session', JSON.stringify(updated));
    }
    this.closeModal();
    this.renderShell();
    this.renderCurrentView();
    this.toast('Akun pengguna disimpan.', 'success');
  },

  async deleteUserAccount(id) {
    await this.deleteRecord('users', id);
    this.renderCurrentView();
    this.toast('Akun dihapus.', 'info');
  },

  confirmResetData(scope) {
    this.openModal(`
      <div class="p-5 space-y-3">
        <h3 class="font-extrabold text-base text-rose-800">Konfirmasi Reset Data</h3>
        <p class="text-xs text-stone-600">Masukkan password Owner untuk mengonfirmasi penghapusan data (${scope === 'all' ? 'SELURUH DATA APLIKASI' : 'TRANSAKSI & HUTANG'}).</p>
        <form onsubmit="App.executeResetData(event, '${scope}')" class="space-y-3">
          <input id="reset-pass-confirm" type="password" required placeholder="Password Owner" class="w-full px-3 py-2 rounded-xl border border-rose-300 text-xs" />
          <button type="submit" class="w-full py-2.5 rounded-xl bg-rose-700 text-white font-bold text-xs">Ya, Reset &amp; Hapus Sekarang</button>
        </form>
      </div>`, 'max-w-sm');
  },

  async executeResetData(e, scope) {
    e.preventDefault();
    const pass = document.getElementById('reset-pass-confirm').value;
    if (pass !== String(this.state.currentUser?.password)) {
      this.toast('Password Owner salah.', 'error');
      return;
    }
    if (scope === 'transactions') {
      await ArefaDB.clearStore('transactions');
      await ArefaDB.clearStore('debts');
      await ArefaDB.clearStore('brilink');
      this.state.data.transactions = [];
      this.state.data.debts = [];
      this.state.data.brilink = [];
    } else {
      for (const st of ArefaDB.stores) {
        await ArefaDB.clearStore(st);
      }
      localStorage.removeItem('arefa_session');
      localStorage.removeItem('arefa_cart');
      if (navigator.onLine && CFG.GAS_WEB_APP_URL) {
        fetch(CFG.GAS_WEB_APP_URL, {
          method: 'POST',
          mode: 'no-cors',
          body: JSON.stringify({ action: 'resetAll' })
        }).catch(() => {});
      }
      location.reload();
      return;
    }
    await this.pushFullSnapshotToCloud();
    this.closeModal();
    this.renderCurrentView();
    this.toast('Data berhasil direset.', 'success');
  }
};

window.addEventListener('DOMContentLoaded', () => {
  App.init().catch((err) => {
    console.error('Init error:', err);
    try {
      App.renderShell();
      App.renderCurrentView();
    } catch {}
  });
});

