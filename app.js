// ============================================================================
// AREFA MEBEL - CORE APPLICATION ENGINE (app.js)
// Offline-First IndexedDB + Google Apps Script Sync + Multi-Skema Ongkos Tukang
// ============================================================================

const CFG = window.AREFA_CONFIG || {};

// ----------------------------------------------------------------------------
// 1. INDEXEDDB OFFLINE-FIRST STORAGE
// ----------------------------------------------------------------------------
const ArefaDB = {
  dbName: 'ArefaMebelDB_v2',
  version: 1,
  db: null,
  stores: ['settings', 'users', 'products', 'transactions', 'sync_queue'],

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
// 2. UTILITIES (Formatters, QR/Barcode SVG, WhatsApp, Print)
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

  renderLinearBarcodeSVG(codeText, width = 190, height = 38) {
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

  sendWhatsApp(phone, message) {
    const clean = this.cleanPhone(phone);
    const url = clean
      ? `https://wa.me/${clean}?text=${encodeURIComponent(message)}`
      : `https://wa.me/?text=${encodeURIComponent(message)}`;
    window.open(url, '_blank', 'noopener');
  }
};

// ----------------------------------------------------------------------------
// 3. MAIN APPLICATION CONTROLLER
// ----------------------------------------------------------------------------
const App = {
  state: {
    currentRole: null, // 'owner' | 'accounting' | null
    activeTab: 'dashboard',
    isOnline: navigator.onLine,
    syncQueue: [],
    data: {
      settings: {},
      users: [],
      products: [],
      transactions: []
    }
  },

  async init() {
    await ArefaDB.init();
    await this.loadFromLocalDB();
    await this.seedDefaultsIfEmpty();

    // Restore session jika ada
    const savedRole = localStorage.getItem('arefa_role_session');
    if (savedRole === 'owner' || savedRole === 'accounting') {
      this.state.currentRole = savedRole;
      this.enterDashboardUI(false);
    }

    this.registerSW();
    this.bindNetworkListeners();
    this.renderLandingBranding();
    this.renderAll();

    // Background Cloud Sync ke Google Apps Script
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
  },

  async loadFromLocalDB() {
    const settingsArr = await ArefaDB.getAll('settings');
    const settingsObj = {};
    settingsArr.forEach((s) => { settingsObj[s.key] = s.value; });
    this.state.data.settings = settingsObj;

    for (const col of ['users', 'products', 'transactions']) {
      this.state.data[col] = await ArefaDB.getAll(col);
    }
    this.state.syncQueue = await ArefaDB.getAll('sync_queue');
  },

  async seedDefaultsIfEmpty() {
    const s = this.state.data.settings;
    if (!s.brandName) {
      const defaults = {
        brandName: 'Arefa Mebel',
        brandTagline: 'Produksi Custom & Penjualan Perlengkapan Rumah',
        brandAddress: 'Jl. Raya Utama No. 45, Kec. Pringgarata, Kab. Lombok Tengah, Nusa Tenggara Barat 83567',
        brandWa: '6281234567890',
        brandIg: 'https://instagram.com',
        brandFb: 'https://facebook.com',
        brandEmail: 'admin@arefamebel.id',
        modalAwal: 25000000,
        gajiBulananTukang: 3000000,
        ownerPin: '1234',
        accountingPin: '1234'
      };
      for (const [k, v] of Object.entries(defaults)) {
        await this.saveSetting(k, v, false);
      }
    }

    if (this.state.data.products.length === 0) {
      const defaultProducts = [
        {
          id: 'p1',
          name: 'Lemari Pakaian 3 Pintu',
          category: 'Lemari',
          stock: 4,
          buyPrice: 1800000,
          sellPrice: 2800000,
          laborType: 'item',
          laborRate: 400000,
          updatedAt: Utils.nowIso()
        },
        {
          id: 'p2',
          name: 'Meja Makan Kayu Jati',
          category: 'Meja & Kursi',
          stock: 6,
          buyPrice: 1200000,
          sellPrice: 2000000,
          laborType: 'persen',
          laborRate: 15,
          updatedAt: Utils.nowIso()
        },
        {
          id: 'p3',
          name: 'Kitchen Set Custom (Per Meter)',
          category: 'Kitchen Set',
          stock: 10,
          buyPrice: 1100000,
          sellPrice: 1900000,
          laborType: 'harian',
          laborRate: 150000,
          updatedAt: Utils.nowIso()
        }
      ];
      for (const p of defaultProducts) {
        await this.upsertRecord('products', p, false);
      }
    }

    if (this.state.data.transactions.length === 0) {
      await this.upsertRecord('transactions', {
        id: 't1',
        invoiceNo: 'INV-INIT-001',
        date: Utils.today(),
        txType: 'sale',
        productId: 'p1',
        productName: 'Lemari Pakaian 3 Pintu',
        category: 'Lemari',
        qty: 1,
        omzet: 2800000,
        modalTotal: 1800000,
        laborType: 'item',
        laborRate: 400000,
        laborDays: 1,
        laborLabel: 'Per Item (Rp 400.000)',
        laborTotal: 400000,
        profit: 600000,
        dp: 1000000,
        customerName: 'Pelanggan Awal',
        updatedAt: Utils.nowIso()
      }, false);
    }
  },

  // --------------------------------------------------------------------------
  // DATA MUTATION & GOOGLE APPS SCRIPT CLOUD SYNC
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
        users: 'Users',
        products: 'Products',
        transactions: 'Transactions'
      };
      // Normalisasi field agar kompatibel dengan Google Sheets Code.gs
      const cloudRecord = collection === 'transactions'
        ? {
            ...rec,
            type: rec.txType === 'sale' ? 'income' : 'expense',
            amount: rec.txType === 'sale' ? rec.omzet : rec.modalTotal,
            paidAmount: rec.txType === 'sale' ? rec.omzet : rec.modalTotal,
            description: `${rec.txType === 'sale' ? 'LAKU' : 'BELI'}: ${rec.productName} (${rec.qty}x) | ${rec.laborLabel}`,
            status: 'Tercatat'
          }
        : collection === 'products'
          ? {
              ...rec,
              price: rec.sellPrice,
              costPrice: rec.buyPrice
            }
          : rec;

      await this.enqueueSync({ action: 'upsert', sheet: sheetMap[collection], record: cloudRecord });
    }
    return rec;
  },

  async deleteRecord(collection, id, queueSync = true) {
    this.state.data[collection] = this.state.data[collection].filter((r) => r.id !== id);
    await ArefaDB.delete(collection, id);
    if (queueSync) {
      const sheetMap = { users: 'Users', products: 'Products', transactions: 'Transactions' };
      await this.enqueueSync({ action: 'delete', sheet: sheetMap[collection], id });
    }
  },

  async enqueueSync(op) {
    const item = { id: Utils.uid('SYNC'), op, createdAt: Utils.nowIso() };
    this.state.syncQueue.push(item);
    await ArefaDB.put('sync_queue', item);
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
      }

      const res = await fetch(`${url}?action=syncAll`);
      const json = await res.json();
      if (json && json.status === 'ok' && json.data) {
        const remote = json.data;
        if (Array.isArray(remote.Settings) && remote.Settings.length > 0) {
          for (const row of remote.Settings) {
            if (row.key) {
              let val = row.value;
              if (!isNaN(val) && val !== '' && ['modalAwal', 'gajiBulananTukang'].includes(row.key)) {
                val = Number(val);
              }
              this.state.data.settings[row.key] = val;
              await ArefaDB.put('settings', { key: row.key, value: val, updatedAt: row.updatedAt || Utils.nowIso() });
            }
          }
        }

        if (Array.isArray(remote.Products) && remote.Products.length > 0) {
          const validProds = remote.Products.filter((p) => p.id && p.name).map((p) => ({
            ...p,
            stock: Number(p.stock || 0),
            buyPrice: Number(p.buyPrice ?? p.costPrice ?? 0),
            sellPrice: Number(p.sellPrice ?? p.price ?? 0),
            laborType: p.laborType || 'item',
            laborRate: Number(p.laborRate || 0)
          }));
          if (validProds.length > 0) {
            this.state.data.products = validProds;
            await ArefaDB.bulkPut('products', validProds);
          }
        }

        if (Array.isArray(remote.Transactions) && remote.Transactions.length > 0) {
          const validTxs = remote.Transactions.filter((t) => t.id && (t.txType || t.productName)).map((t) => ({
            ...t,
            txType: t.txType || (t.type === 'expense' ? 'buy' : 'sale'),
            qty: Number(t.qty || 1),
            omzet: Number(t.omzet ?? t.amount ?? 0),
            modalTotal: Number(t.modalTotal || 0),
            laborTotal: Number(t.laborTotal || 0),
            profit: Number(t.profit || 0),
            dp: Number(t.dp || 0)
          }));
          if (validTxs.length > 0) {
            this.state.data.transactions = validTxs;
            await ArefaDB.bulkPut('transactions', validTxs);
          }
        }

        this.renderLandingBranding();
        this.renderAll();
        if (manual) this.toast('Sinkronisasi Google Sheets berhasil!', 'success');
      }
    } catch {
      if (manual) this.toast('Sinkronisasi cloud tertunda (mode offline aktif).', 'warning');
    }
  },

  // --------------------------------------------------------------------------
  // 4. LOGIN, LOGOUT & TAB NAVIGATION
  // --------------------------------------------------------------------------
  handleLogin(e) {
    e.preventDefault();
    const role = document.getElementById('login-role').value;
    const pin = document.getElementById('login-pin').value.trim();
    const s = this.state.data.settings;

    const validOwnerPins = [String(s.ownerPin || '1234'), String(CFG.DEFAULT_OWNER?.password || '12345')];
    const validAccPins = [String(s.accountingPin || '1234')];

    if (role === 'owner' && !validOwnerPins.includes(pin)) {
      this.toast('PIN / Kata Sandi Owner salah!', 'error');
      return;
    }
    if (role === 'accounting' && !validAccPins.includes(pin)) {
      this.toast('PIN / Kata Sandi Staf Accounting salah!', 'error');
      return;
    }

    this.state.currentRole = role;
    localStorage.setItem('arefa_role_session', role);
    document.getElementById('login-pin').value = '';
    this.enterDashboardUI(true);
  },

  enterDashboardUI(notify = true) {
    const role = this.state.currentRole;
    document.getElementById('landing-page').classList.add('hidden');
    document.getElementById('app-dashboard').classList.remove('hidden');

    const badge = document.getElementById('active-role-badge');
    badge.textContent = role === 'owner'
      ? 'Owner / Admin (Akses Penuh)'
      : 'Staf Accounting (Input Beli & Laku)';

    // Kunci konfigurasi master jika login sebagai accounting
    if (role === 'accounting') {
      document.getElementById('config-locked-banner').classList.remove('hidden');
      document.getElementById('config-content').classList.add('opacity-50', 'pointer-events-none');
      this.switchTab('accounting');
    } else {
      document.getElementById('config-locked-banner').classList.add('hidden');
      document.getElementById('config-content').classList.remove('opacity-50', 'pointer-events-none');
      this.switchTab('dashboard');
    }
    this.renderAll();
    if (notify) {
      this.toast(`Berhasil masuk sebagai ${role === 'owner' ? 'Owner / Admin' : 'Staf Accounting'}`, 'success');
    }
  },

  handleLogout() {
    this.state.currentRole = null;
    localStorage.removeItem('arefa_role_session');
    document.getElementById('app-dashboard').classList.add('hidden');
    document.getElementById('landing-page').classList.remove('hidden');
    this.renderLandingBranding();
    this.renderAll();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  },

  switchTab(tabName) {
    this.state.activeTab = tabName;
    ['dashboard', 'accounting', 'config'].forEach((t) => {
      document.getElementById('tab-' + t).classList.add('hidden');
      document.getElementById('nav-' + t).classList.remove('tab-active');
      document.getElementById('nav-' + t).classList.add('bg-slate-100', 'text-slate-700');
    });
    document.getElementById('tab-' + tabName).classList.remove('hidden');
    document.getElementById('nav-' + tabName).classList.add('tab-active');
    document.getElementById('nav-' + tabName).classList.remove('bg-slate-100', 'text-slate-700');
  },

  // --------------------------------------------------------------------------
  // 5. MULTI-SKEMA ONGKOS TUKANG & TRANSAKSI ACCOUNTING (BELI & LAKU)
  // --------------------------------------------------------------------------
  syncSaleDefaultLabor() {
    const prodId = document.getElementById('sale-product-id').value;
    const prod = this.state.data.products.find((p) => p.id === prodId);
    if (!prod) return;
    document.getElementById('sale-labor-type').value = prod.laborType || 'item';
    document.getElementById('sale-labor-rate').value = prod.laborRate || 0;
    this.toggleLaborFields();
    this.updateSalePreview();
  },

  toggleLaborFields() {
    const type = document.getElementById('sale-labor-type').value;
    const inputWrapper = document.getElementById('labor-input-wrapper');
    const daysWrapper = document.getElementById('labor-days-wrapper');
    const rateLabel = document.getElementById('labor-rate-label');
    const hint = document.getElementById('labor-scheme-hint');

    if (type === 'bulanan') {
      inputWrapper.classList.add('hidden');
      hint.textContent = 'Ongkos tidak memotong margin per item satuan, melainkan diperhitungkan dari alokasi gaji bulanan tukang.';
    } else {
      inputWrapper.classList.remove('hidden');
      if (type === 'item') {
        rateLabel.textContent = 'Ongkos per Unit (Rp)';
        daysWrapper.classList.add('hidden');
        hint.textContent = 'Rumus: Ongkos per unit × jumlah unit laku.';
      } else if (type === 'persen') {
        rateLabel.textContent = 'Persentase Ongkos (%)';
        daysWrapper.classList.add('hidden');
        hint.textContent = 'Rumus: (% × Harga Jual) × jumlah unit laku.';
      } else if (type === 'harian') {
        rateLabel.textContent = 'Upah Harian (Rp/Hari)';
        daysWrapper.classList.remove('hidden');
        hint.textContent = 'Rumus: Tarif harian tukang × jumlah hari pengerjaan.';
      }
    }
  },

  calculateLaborCost(type, rate, days, sellPrice, qty) {
    if (type === 'item') return rate * qty;
    if (type === 'persen') return Math.round((rate / 100) * sellPrice * qty);
    if (type === 'harian') return rate * days;
    return 0; // bulanan masuk komponen gaji bulanan tetap
  },

  updateSalePreview() {
    const prodId = document.getElementById('sale-product-id').value;
    const prod = this.state.data.products.find((p) => p.id === prodId);
    if (!prod) return;

    const qty = Math.max(1, Number(document.getElementById('sale-qty').value || 1));
    const laborType = document.getElementById('sale-labor-type').value;
    const laborRate = Number(document.getElementById('sale-labor-rate').value || 0);
    const laborDays = Math.max(1, Number(document.getElementById('sale-labor-days').value || 1));

    const omzet = Number(prod.sellPrice) * qty;
    const modal = Number(prod.buyPrice) * qty;
    const labor = this.calculateLaborCost(laborType, laborRate, laborDays, Number(prod.sellPrice), qty);
    const profit = omzet - modal - labor;

    document.getElementById('sale-profit-preview').textContent = Utils.rp(profit);
    document.getElementById('sale-omzet-preview').textContent = 'Omzet: ' + Utils.rp(omzet);
    document.getElementById('sale-hpp-preview').textContent = 'HPP: ' + Utils.rp(modal);
    document.getElementById('sale-labor-preview').textContent =
      laborType === 'bulanan' ? 'Tukang: Gaji Bulanan' : 'Tukang: ' + Utils.rp(labor);
  },

  async recordSale(e) {
    e.preventDefault();
    const prodId = document.getElementById('sale-product-id').value;
    const prod = this.state.data.products.find((p) => p.id === prodId);
    if (!prod) return;

    const qty = Number(document.getElementById('sale-qty').value);
    const dp = Number(document.getElementById('sale-dp').value || 0);
    const customerName = document.getElementById('sale-customer').value.trim() || 'Pelanggan';

    if (Number(prod.stock) < qty) {
      this.toast(`Stok barang tidak mencukupi! Sisa stok: ${prod.stock} unit.`, 'error');
      return;
    }

    const laborType = document.getElementById('sale-labor-type').value;
    const laborRate = Number(document.getElementById('sale-labor-rate').value || 0);
    const laborDays = Number(document.getElementById('sale-labor-days').value || 1);

    const omzet = Number(prod.sellPrice) * qty;
    const modalTotal = Number(prod.buyPrice) * qty;
    const laborTotal = this.calculateLaborCost(laborType, laborRate, laborDays, Number(prod.sellPrice), qty);
    const profit = omzet - modalTotal - laborTotal;

    let laborLabel = 'Bulanan (Gaji Tetap)';
    if (laborType === 'item') laborLabel = `Per Item (${Utils.rp(laborRate)})`;
    if (laborType === 'persen') laborLabel = `Persentase (${laborRate}%)`;
    if (laborType === 'harian') laborLabel = `Harian (${laborDays} hr × ${Utils.rp(laborRate)})`;

    const invoiceNo = `INV-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`;

    await this.upsertRecord('products', { ...prod, stock: Number(prod.stock) - qty });
    await this.upsertRecord('transactions', {
      id: Utils.uid('TRX'),
      invoiceNo,
      date: Utils.today(),
      txType: 'sale',
      productId: prod.id,
      productName: prod.name,
      category: prod.category,
      qty,
      omzet,
      modalTotal,
      laborType,
      laborRate,
      laborDays,
      laborLabel,
      laborTotal,
      profit,
      dp,
      customerName
    });

    document.getElementById('sale-qty').value = 1;
    document.getElementById('sale-dp').value = 0;
    document.getElementById('sale-customer').value = '';
    this.renderAll();
    this.toast(`Penjualan dicatat! Keuntungan: ${Utils.rp(profit)}`, 'success');
  },

  async recordPurchase(e) {
    e.preventDefault();
    const prodId = document.getElementById('buy-product-id').value;
    const prod = this.state.data.products.find((p) => p.id === prodId);
    if (!prod) return;

    const qty = Number(document.getElementById('buy-qty').value);
    const note = document.getElementById('buy-note').value.trim();

    await this.upsertRecord('products', { ...prod, stock: Number(prod.stock) + qty });
    await this.upsertRecord('transactions', {
      id: Utils.uid('TRX'),
      invoiceNo: `STK-${Date.now().toString().slice(-6)}`,
      date: Utils.today(),
      txType: 'buy',
      productId: prod.id,
      productName: prod.name,
      category: prod.category,
      qty,
      omzet: 0,
      modalTotal: Number(prod.buyPrice) * qty,
      laborType: '-',
      laborLabel: note || 'Pembelian / Restock Barang',
      laborTotal: 0,
      profit: 0,
      dp: 0,
      customerName: note || 'Supplier'
    });

    document.getElementById('buy-qty').value = 1;
    document.getElementById('buy-note').value = '';
    this.renderAll();
    this.toast(`Stok ${prod.name} bertambah +${qty} unit!`, 'success');
  },

  async deleteTransaction(txId) {
    if (this.state.currentRole !== 'owner') {
      this.toast('Hanya Owner/Admin yang dapat menghapus riwayat transaksi.', 'warning');
      return;
    }
    const tx = this.state.data.transactions.find((t) => t.id === txId);
    if (!tx) return;
    // Kembalikan stok jika produk masih ada
    const prod = this.state.data.products.find((p) => p.id === tx.productId);
    if (prod) {
      const restoredStock = tx.txType === 'sale'
        ? Number(prod.stock) + Number(tx.qty)
        : Math.max(0, Number(prod.stock) - Number(tx.qty));
      await this.upsertRecord('products', { ...prod, stock: restoredStock });
    }
    await this.deleteRecord('transactions', txId);
    this.renderAll();
    this.toast('Transaksi dihapus & stok disesuaikan.', 'info');
  },

  // --------------------------------------------------------------------------
  // 6. KONFIGURASI MASTER (KHUSUS OWNER / ADMIN)
  // --------------------------------------------------------------------------
  async saveMasterFinance(e) {
    e.preventDefault();
    if (this.state.currentRole !== 'owner') return;
    await this.saveSetting('modalAwal', Number(document.getElementById('cfg-modal-awal').value || 0));
    await this.saveSetting('gajiBulananTukang', Number(document.getElementById('cfg-gaji-bulanan').value || 0));
    await this.saveSetting('ownerPin', document.getElementById('cfg-owner-pin').value.trim() || '1234');
    await this.saveSetting('accountingPin', document.getElementById('cfg-acc-pin').value.trim() || '1234');
    this.renderAll();
    this.toast('Pengaturan modal awal, gaji bulanan & PIN disimpan!', 'success');
  },

  editMasterProduct(prodId) {
    if (this.state.currentRole !== 'owner') return;
    const p = this.state.data.products.find((x) => x.id === prodId);
    if (!p) return;

    document.getElementById('prod-edit-id').value = p.id;
    document.getElementById('prod-name').value = p.name;
    document.getElementById('prod-category').value = p.category;
    document.getElementById('prod-stock').value = p.stock;
    document.getElementById('prod-buy-price').value = p.buyPrice;
    document.getElementById('prod-sell-price').value = p.sellPrice;
    document.getElementById('prod-labor-type').value = p.laborType || 'item';
    document.getElementById('prod-labor-rate').value = p.laborRate || 0;

    document.getElementById('prod-form-title').textContent = `Edit Master Barang: ${p.name}`;
    document.getElementById('prod-submit-btn').textContent = 'Simpan Perubahan Barang';
    document.getElementById('prod-cancel-edit-btn').classList.remove('hidden');
    document.getElementById('master-product-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
  },

  cancelEditProduct() {
    document.getElementById('prod-edit-id').value = '';
    document.getElementById('master-product-form').reset();
    document.getElementById('prod-form-title').textContent = '2. Tambah Master Barang (Stok Awal, Harga Beli, Harga Jual & Default Tukang)';
    document.getElementById('prod-submit-btn').textContent = '+ Simpan Barang ke Master';
    document.getElementById('prod-cancel-edit-btn').classList.add('hidden');
  },

  async saveMasterProduct(e) {
    e.preventDefault();
    if (this.state.currentRole !== 'owner') return;
    const editId = document.getElementById('prod-edit-id').value;
    const record = {
      id: editId || 'p' + Date.now(),
      name: document.getElementById('prod-name').value.trim(),
      category: document.getElementById('prod-category').value.trim(),
      stock: Number(document.getElementById('prod-stock').value),
      buyPrice: Number(document.getElementById('prod-buy-price').value),
      sellPrice: Number(document.getElementById('prod-sell-price').value),
      laborType: document.getElementById('prod-labor-type').value,
      laborRate: Number(document.getElementById('prod-labor-rate').value)
    };
    await this.upsertRecord('products', record);
    this.cancelEditProduct();
    this.renderAll();
    this.toast(editId ? 'Master barang diperbarui!' : 'Master barang baru berhasil ditambahkan!', 'success');
  },

  async deleteMasterProduct(prodId) {
    if (this.state.currentRole !== 'owner') return;
    await this.deleteRecord('products', prodId);
    this.renderAll();
    this.toast('Barang dihapus dari master.', 'info');
  },

  async saveBrandProfile(e) {
    e.preventDefault();
    if (this.state.currentRole !== 'owner') return;
    await this.saveSetting('brandName', document.getElementById('cfg-brand-name').value.trim());
    await this.saveSetting('brandTagline', document.getElementById('cfg-brand-tagline').value.trim());
    await this.saveSetting('brandWa', document.getElementById('cfg-brand-wa').value.trim());
    await this.saveSetting('brandAddress', document.getElementById('cfg-brand-address').value.trim());
    await this.saveSetting('brandIg', document.getElementById('cfg-brand-ig').value.trim());
    await this.saveSetting('brandFb', document.getElementById('cfg-brand-fb').value.trim());
    await this.saveSetting('brandEmail', document.getElementById('cfg-brand-email').value.trim());
    this.renderLandingBranding();
    this.toast('Identitas & kontak usaha berhasil diperbarui!', 'success');
  },

  async resetAllData() {
    if (this.state.currentRole !== 'owner') return;
    for (const st of ArefaDB.stores) {
      await ArefaDB.clearStore(st);
    }
    this.state.data = { settings: {}, users: [], products: [], transactions: [] };
    this.state.syncQueue = [];
    await this.seedDefaultsIfEmpty();
    this.renderLandingBranding();
    this.renderAll();
    this.toast('Data aplikasi dikembalikan ke pengaturan awal.', 'info');
  },

  // --------------------------------------------------------------------------
  // 7. CETAK KWITANSI & KIRIM WHATSAPP
  // --------------------------------------------------------------------------
  printReceipt(txId) {
    const tx = this.state.data.transactions.find((t) => t.id === txId);
    const s = this.state.data.settings;
    if (!tx) return;
    const inv = tx.invoiceNo || tx.id;

    const html = `
      <div style="max-width:620px;margin:0 auto;font-family:sans-serif;color:#0f172a;">
        <div style="border-bottom:3px double #0f172a;padding-bottom:10px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center;">
          <div>
            <div style="font-size:20px;font-weight:800;">${Utils.esc(s.brandName || 'Arefa Mebel')}</div>
            <div style="font-size:11px;color:#475569;">${Utils.esc(s.brandAddress || '')}</div>
            <div style="font-size:11px;color:#475569;">WA: ${Utils.esc(s.brandWa || '-')} &bull; Email: ${Utils.esc(s.brandEmail || '-')}</div>
          </div>
          <div style="text-align:right;">
            <div style="font-weight:800;font-size:13px;border:1.5px solid #0f172a;padding:4px 10px;border-radius:6px;">KWITANSI PENJUALAN</div>
            <div style="font-size:10px;color:#64748b;margin-top:4px;">${Utils.formatDate(tx.date)}</div>
          </div>
        </div>
        <div style="font-size:12px;margin-bottom:12px;">
          <div><strong>No. Kwitansi:</strong> ${Utils.esc(inv)}</div>
          <div><strong>Pembeli / Catatan:</strong> ${Utils.esc(tx.customerName || 'Pelanggan')}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;font-size:12px;margin-bottom:16px;">
          <thead>
            <tr style="background:#f8fafc;border-top:1px solid #0f172a;border-bottom:1px solid #0f172a;">
              <th style="padding:8px;text-align:left;">Nama Barang</th>
              <th style="padding:8px;text-align:center;">Qty</th>
              <th style="padding:8px;text-align:right;">Total</th>
            </tr>
          </thead>
          <tbody>
            <tr style="border-bottom:1px solid #e2e8f0;">
              <td style="padding:8px;">${Utils.esc(tx.productName)} (${Utils.esc(tx.category)})</td>
              <td style="padding:8px;text-align:center;">${tx.qty} unit</td>
              <td style="padding:8px;text-align:right;font-weight:700;">${Utils.rp(tx.omzet)}</td>
            </tr>
          </tbody>
        </table>
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <div>${Utils.renderLinearBarcodeSVG(inv, 180, 38)}</div>
          <div style="text-align:right;font-size:13px;">
            <div>Total Tagihan: <strong>${Utils.rp(tx.omzet)}</strong></div>
            ${Number(tx.dp) > 0 ? `<div>DP Dibayar: <strong>${Utils.rp(tx.dp)}</strong></div>
            <div style="font-weight:800;color:#b45309;">Sisa Pembayaran: ${Utils.rp(Math.max(0, Number(tx.omzet) - Number(tx.dp)))}</div>` : ''}
          </div>
        </div>
      </div>`;

    const area = document.getElementById('print-area');
    area.innerHTML = html;
    area.classList.remove('hidden');
    setTimeout(() => {
      window.print();
      area.classList.add('hidden');
    }, 150);
  },

  shareTransactionWA(txId) {
    const tx = this.state.data.transactions.find((t) => t.id === txId);
    const s = this.state.data.settings;
    if (!tx) return;
    const msg = `*NOTA TRANSAKSI - ${s.brandName || 'Arefa Mebel'}*
No. Ref: ${tx.invoiceNo || tx.id}
Tanggal: ${Utils.formatDate(tx.date)}
Barang: *${tx.productName}* (${tx.category})
Jumlah: ${tx.qty} unit
Total: *${Utils.rp(tx.omzet)}*
${Number(tx.dp) > 0 ? `DP: ${Utils.rp(tx.dp)} | Sisa: ${Utils.rp(Math.max(0, Number(tx.omzet) - Number(tx.dp)))}
` : ''}
Terima kasih telah berbelanja di ${s.brandName || 'Arefa Mebel'}.`;
    Utils.sendWhatsApp('', msg);
  },

  orderProductPublicWA(prodId) {
    const p = this.state.data.products.find((x) => x.id === prodId);
    const s = this.state.data.settings;
    if (!p) return;
    const msg = `Halo *${s.brandName || 'Arefa Mebel'}*, saya tertarik memesan:
- Produk: *${p.name}* (${p.category})
- Harga: ${Utils.rp(p.sellPrice)}

Mohon informasi ketersediaan dan estimasi pengirimannya.`;
    Utils.sendWhatsApp(s.brandWa || '6281234567890', msg);
  },

  // --------------------------------------------------------------------------
  // 8. RENDER UI (LANDING PAGE, DASHBOARD KEUNTUNGAN, ACCOUNTING, MASTER)
  // --------------------------------------------------------------------------
  renderLandingBranding() {
    const s = this.state.data.settings;
    const bName = s.brandName || 'Arefa Mebel';
    document.getElementById('brand-name-header').textContent = bName;
    document.getElementById('brand-tagline-header').textContent = s.brandTagline || 'Produksi Custom & Penjualan Perlengkapan Rumah';
    document.getElementById('brand-name-footer').textContent = bName;
    document.getElementById('brand-name-copy').textContent = bName;
    document.getElementById('brand-address-footer').textContent = s.brandAddress || '-';

    const cleanWa = Utils.cleanPhone(s.brandWa || '6281234567890');
    document.getElementById('link-wa').href = `https://wa.me/${cleanWa}`;
    document.getElementById('link-ig').href = s.brandIg || 'https://instagram.com';
    document.getElementById('link-fb').href = s.brandFb || 'https://facebook.com';
    document.getElementById('link-email').href = `mailto:${s.brandEmail || 'admin@arefamebel.id'}`;

    // Render Katalog Publik Ringkas di Landing Page
    const pubGrid = document.getElementById('public-catalog-grid');
    if (pubGrid) {
      pubGrid.innerHTML = this.state.data.products.map((p) => {
        const isReady = Number(p.stock) > 0;
        return `
          <div class="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 flex flex-col justify-between gap-3">
            <div>
              <div class="flex items-center justify-between gap-2 mb-1.5">
                <span class="px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[11px] font-bold">${Utils.esc(p.category)}</span>
                <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${isReady ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700'}">
                  ${isReady ? `Ready (${p.stock} unit)` : 'Pre-Order / Custom'}
                </span>
              </div>
              <h4 class="font-bold text-slate-900 text-sm">${Utils.esc(p.name)}</h4>
              <p class="text-base font-extrabold text-amber-700 mt-1 tabular-nums">${Utils.rp(p.sellPrice)}</p>
            </div>
            <button onclick="App.orderProductPublicWA('${p.id}')"
              class="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center justify-center gap-1.5">
              <i class="fa-brands fa-whatsapp text-sm"></i> Pesan via WhatsApp
            </button>
          </div>`;
      }).join('');
    }
  },

  renderAll() {
    const s = this.state.data.settings;
    const products = this.state.data.products;
    const transactions = this.state.data.transactions;

    // 1. Dropdown Accounting
    const saleSelect = document.getElementById('sale-product-id');
    const buySelect = document.getElementById('buy-product-id');
    const prevSaleVal = saleSelect ? saleSelect.value : '';
    const prevBuyVal = buySelect ? buySelect.value : '';

    if (saleSelect) {
      saleSelect.innerHTML = products.map((p) =>
        `<option value="${p.id}">${Utils.esc(p.name)} [${Utils.esc(p.category)}] - Stok: ${p.stock} (${Utils.rp(p.sellPrice)})</option>`
      ).join('');
      if (prevSaleVal && products.some((p) => p.id === prevSaleVal)) saleSelect.value = prevSaleVal;
    }
    if (buySelect) {
      buySelect.innerHTML = products.map((p) =>
        `<option value="${p.id}">${Utils.esc(p.name)} [${Utils.esc(p.category)}] - Stok: ${p.stock}</option>`
      ).join('');
      if (prevBuyVal && products.some((p) => p.id === prevBuyVal)) buySelect.value = prevBuyVal;
    }

    // 2. Form Inputs Konfigurasi Master
    if (document.getElementById('cfg-modal-awal')) {
      document.getElementById('cfg-modal-awal').value = Number(s.modalAwal || 0);
      document.getElementById('cfg-gaji-bulanan').value = Number(s.gajiBulananTukang || 0);
      document.getElementById('cfg-owner-pin').value = s.ownerPin || '1234';
      document.getElementById('cfg-acc-pin').value = s.accountingPin || '1234';

      document.getElementById('cfg-brand-name').value = s.brandName || 'Arefa Mebel';
      document.getElementById('cfg-brand-tagline').value = s.brandTagline || '';
      document.getElementById('cfg-brand-wa').value = s.brandWa || '';
      document.getElementById('cfg-brand-address').value = s.brandAddress || '';
      document.getElementById('cfg-brand-ig').value = s.brandIg || '';
      document.getElementById('cfg-brand-fb').value = s.brandFb || '';
      document.getElementById('cfg-brand-email').value = s.brandEmail || '';
    }

    // 3. Kalkulasi Dashboard Keuntungan
    const sales = transactions.filter((t) => t.txType === 'sale');
    const totalOmzet = sales.reduce((sum, t) => sum + Number(t.omzet || 0), 0);
    const totalHpp = sales.reduce((sum, t) => sum + Number(t.modalTotal || 0), 0);
    const totalLaborItem = sales.reduce((sum, t) => sum + Number(t.laborTotal || 0), 0);
    const hasMonthlyWorker = sales.some((t) => t.laborType === 'bulanan');
    const monthlyDeduction = hasMonthlyWorker ? Number(s.gajiBulananTukang || 0) : 0;
    const totalBiaya = totalHpp + totalLaborItem + monthlyDeduction;
    const netProfit = totalOmzet - totalBiaya;

    document.getElementById('stat-modal-awal').textContent = Utils.rp(s.modalAwal || 0);
    document.getElementById('stat-omzet').textContent = Utils.rp(totalOmzet);
    document.getElementById('stat-biaya').textContent = Utils.rp(totalBiaya);
    document.getElementById('stat-gaji-bulanan-note').textContent = hasMonthlyWorker
      ? `Termasuk gaji bulanan ${Utils.rp(monthlyDeduction)}`
      : '';
    document.getElementById('stat-profit').textContent = Utils.rp(netProfit);

    // 4. Tabel Keuntungan per Kategori Produk
    const catMap = {};
    sales.forEach((tx) => {
      const cat = tx.category || 'Lainnya';
      if (!catMap[cat]) {
        catMap[cat] = { qty: 0, omzet: 0, modal: 0, labor: 0, profit: 0 };
      }
      catMap[cat].qty += Number(tx.qty || 0);
      catMap[cat].omzet += Number(tx.omzet || 0);
      catMap[cat].modal += Number(tx.modalTotal || 0);
      catMap[cat].labor += Number(tx.laborTotal || 0);
      catMap[cat].profit += Number(tx.profit || 0);
    });

    const catBody = document.getElementById('category-profit-body');
    const categories = Object.keys(catMap);
    catBody.innerHTML = categories.length
      ? categories.map((cat) => `
          <tr class="hover:bg-slate-50">
            <td class="py-3 px-4 font-bold text-slate-900">${Utils.esc(cat)}</td>
            <td class="py-3 px-4 text-center">${catMap[cat].qty} unit</td>
            <td class="py-3 px-4 text-right tabular-nums">${Utils.rp(catMap[cat].omzet)}</td>
            <td class="py-3 px-4 text-right text-slate-500 tabular-nums">${Utils.rp(catMap[cat].modal)}</td>
            <td class="py-3 px-4 text-right text-amber-700 tabular-nums">${Utils.rp(catMap[cat].labor)}</td>
            <td class="py-3 px-4 text-right font-extrabold text-emerald-600 tabular-nums">${Utils.rp(catMap[cat].profit)}</td>
          </tr>`).join('')
      : `<tr><td colspan="6" class="py-6 text-center text-slate-400">Belum ada data penjualan.</td></tr>`;

    // 5. Tabel Stok Barang (Dashboard)
    document.getElementById('stock-summary-body').innerHTML = products.map((p) => `
      <tr class="hover:bg-slate-50">
        <td class="py-3 px-4 font-bold text-slate-900">${Utils.esc(p.name)}</td>
        <td class="py-3 px-4"><span class="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">${Utils.esc(p.category)}</span></td>
        <td class="py-3 px-4 text-center font-bold ${Number(p.stock) <= 2 ? 'text-red-600' : 'text-slate-800'}">${p.stock}</td>
        <td class="py-3 px-4 text-right text-slate-500 tabular-nums">${Utils.rp(p.buyPrice)}</td>
        <td class="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">${Utils.rp(p.sellPrice)}</td>
      </tr>`).join('');

    // 6. Tabel Master Barang (Konfigurasi Master)
    const masterListBody = document.getElementById('master-product-list-body');
    if (masterListBody) {
      const laborNames = { item: 'Per Item', persen: 'Persentase', harian: 'Harian', bulanan: 'Bulanan' };
      masterListBody.innerHTML = products.map((p) => `
        <tr class="hover:bg-slate-50">
          <td class="py-3 px-4 font-bold text-slate-900">${Utils.esc(p.name)}</td>
          <td class="py-3 px-4">${Utils.esc(p.category)}</td>
          <td class="py-3 px-4 text-center font-bold">${p.stock}</td>
          <td class="py-3 px-4 text-right text-slate-500 tabular-nums">${Utils.rp(p.buyPrice)}</td>
          <td class="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">${Utils.rp(p.sellPrice)}</td>
          <td class="py-3 px-4 text-slate-600">${laborNames[p.laborType] || 'Per Item'} (${p.laborType === 'persen' ? p.laborRate + '%' : p.laborType === 'bulanan' ? 'Gaji Tetap' : Utils.rp(p.laborRate)})</td>
          <td class="py-3 px-4 text-right whitespace-nowrap space-x-1">
            <button onclick="App.editMasterProduct('${p.id}')" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold">Edit</button>
            <button onclick="App.deleteMasterProduct('${p.id}')" class="px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold">Hapus</button>
          </td>
        </tr>`).join('');
    }

    // 7. Tabel Riwayat Transaksi Accounting
    const isOwner = this.state.currentRole === 'owner';
    document.getElementById('transaction-history-body').innerHTML = transactions.map((t) => `
      <tr class="hover:bg-slate-50">
        <td class="py-3 px-4">
          <span class="px-2 py-0.5 rounded-md font-bold ${t.txType === 'sale' ? 'bg-emerald-100 text-emerald-700' : 'bg-blue-100 text-blue-700'}">
            ${t.txType === 'sale' ? 'LAKU' : 'BELI'}
          </span>
          <div class="text-[10px] text-slate-400 mt-0.5">${Utils.formatDate(t.date)}</div>
        </td>
        <td class="py-3 px-4">
          <p class="font-bold text-slate-900">${Utils.esc(t.productName)}</p>
          <p class="text-[11px] text-slate-400">${Utils.esc(t.category)}${t.customerName ? ' • ' + Utils.esc(t.customerName) : ''}</p>
        </td>
        <td class="py-3 px-4 text-center font-bold">${t.qty}</td>
        <td class="py-3 px-4 text-slate-600">${Utils.esc(t.laborLabel || '-')}</td>
        <td class="py-3 px-4 text-right font-semibold tabular-nums">${Utils.rp(t.txType === 'sale' ? t.omzet : t.modalTotal)}</td>
        <td class="py-3 px-4 text-right font-bold tabular-nums ${t.txType === 'sale' ? 'text-emerald-600' : 'text-slate-400'}">
          ${t.txType === 'sale' ? Utils.rp(t.profit) : '-'}
        </td>
        <td class="py-3 px-4 text-right whitespace-nowrap space-x-1">
          ${t.txType === 'sale' ? `
            <button onclick="App.printReceipt('${t.id}')" class="px-2 py-1 rounded bg-slate-900 text-white text-[10px] font-bold">Struk</button>
            <button onclick="App.shareTransactionWA('${t.id}')" class="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold">WA</button>
          ` : ''}
          ${isOwner ? `<button onclick="App.deleteTransaction('${t.id}')" class="px-2 py-1 rounded bg-rose-50 text-rose-600 text-[10px] font-bold">Hapus</button>` : ''}
        </td>
      </tr>`).join('');

    this.syncSaleDefaultLabor();
  },

  toast(msg, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const colors = {
      success: 'bg-emerald-900 text-white border-emerald-700',
      error: 'bg-rose-900 text-white border-rose-700',
      warning: 'bg-amber-900 text-white border-amber-700',
      info: 'bg-slate-900 text-white border-slate-700'
    };
    const el = document.createElement('div');
    el.className = `pointer-events-auto px-4 py-2.5 rounded-xl border shadow-lg text-xs font-semibold transition-all ${colors[type] || colors.info}`;
    el.textContent = msg;
    container.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 250);
    }, 3200);
  }
};

window.addEventListener('DOMContentLoaded', () => {
  App.init().catch((err) => console.error('Init error:', err));
});
