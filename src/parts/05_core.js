
  <script>
    'use strict';
    // ======================================================================
    //  iStore OS v7 — ядро: база, хранилище, вход, меню
    // ======================================================================
    const DB_KEY = 'istore_os_v7';
    const OLD_DB_KEYS = ['istore_architect_os_v3', 'istore_architect_os_v2'];
    const SESSION_KEY = 'istore_os_session';
    const APP_VERSION = '7.0';

    /* ---------- Хранилище (сейчас — браузер; далее — общая облачная база) ---------- */
    const Storage = {
      mode: 'local',
      load() {
        try { return JSON.parse(localStorage.getItem(DB_KEY)); } catch (e) { return null; }
      },
      save(data) {
        try {
          localStorage.setItem(DB_KEY, JSON.stringify(data));
          return true;
        } catch (e) {
          notify('Память браузера заполнена. Удалите лишние фото или сделайте резервную копию в «Студии».', true);
          return false;
        }
      },
      hasOld() {
        try { return OLD_DB_KEYS.some(k => !!localStorage.getItem(k)); } catch (e) { return false; }
      },
      loadOld() {
        for (const k of OLD_DB_KEYS) {
          try { const v = JSON.parse(localStorage.getItem(k)); if (v) return v; } catch (e) {}
        }
        return null;
      }
    };

    /* ---------- SHA-256 (пароли хранятся только в виде хеша) ---------- */
    function sha256(ascii) {
      const rightRotate = (v, a) => (v >>> a) | (v << (32 - a));
      const maxWord = Math.pow(2, 32);
      let result = '';
      const words = [];
      const asciiBitLength = ascii.length * 8;
      const hash = sha256.h = sha256.h || [];
      const k = sha256.k = sha256.k || [];
      let primeCounter = k.length;
      const isComposite = {};
      for (let candidate = 2; primeCounter < 64; candidate++) {
        if (!isComposite[candidate]) {
          for (let i = 0; i < 313; i += candidate) isComposite[i] = candidate;
          hash[primeCounter] = (Math.pow(candidate, .5) * maxWord) | 0;
          k[primeCounter++] = (Math.pow(candidate, 1 / 3) * maxWord) | 0;
        }
      }
      let h = hash.slice(0, 8);
      ascii += '\x80';
      while (ascii.length % 64 - 56) ascii += '\x00';
      for (let i = 0; i < ascii.length; i++) {
        const j = ascii.charCodeAt(i);
        if (j >> 8) return '';
        words[i >> 2] |= j << ((3 - i) % 4) * 8;
      }
      words[words.length] = ((asciiBitLength / maxWord) | 0);
      words[words.length] = (asciiBitLength);
      for (let j = 0; j < words.length;) {
        const w = words.slice(j, j += 16);
        const oldHash = h;
        h = h.slice(0, 8);
        for (let i = 0; i < 64; i++) {
          const w15 = w[i - 15], w2 = w[i - 2];
          const a = h[0], e = h[4];
          const temp1 = h[7] + (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) + ((e & h[5]) ^ ((~e) & h[6])) + k[i] +
            (w[i] = (i < 16) ? w[i] : (w[i - 16] + (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) + w[i - 7] + (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) | 0);
          const temp2 = (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) + ((a & h[1]) ^ (a & h[2]) ^ (h[1] & h[2]));
          h = [(temp1 + temp2) | 0].concat(h);
          h[4] = (h[4] + temp1) | 0;
        }
        for (let i = 0; i < 8; i++) h[i] = (h[i] + oldHash[i]) | 0;
      }
      for (let i = 0; i < 8; i++) for (let j = 3; j + 1; j--) { const b = (h[i] >> (j * 8)) & 255; result += ((b < 16) ? 0 : '') + b.toString(16); }
      return result;
    }
    function utf8(s) { return unescape(encodeURIComponent(s)); }
    function hashPassword(password, salt) {
      let x = utf8(salt + '::' + password);
      for (let i = 0; i < 1500; i++) x = sha256(x + salt);
      return x;
    }
    function newSalt() {
      const a = new Uint8Array(12);
      (window.crypto || {}).getRandomValues ? crypto.getRandomValues(a) : a.forEach((_, i) => a[i] = Math.random() * 256);
      return Array.from(a, b => b.toString(16).padStart(2, '0')).join('');
    }
    function setUserPassword(u, password) {
      u.salt = newSalt();
      u.passHash = hashPassword(password, u.salt);
      delete u.password;
    }
    function checkUserPassword(u, password) {
      if (u.passHash && u.salt) return hashPassword(password, u.salt) === u.passHash;
      return false;
    }

    /* ---------- Справочники по умолчанию ---------- */
    const DEFAULT_MODEL_PROFILES = {
      'iPhone 15': { tiers: ['Обычный', 'Plus', 'Pro', 'Pro Max'], storages: ['128GB', '256GB', '512GB', '1TB'], colors: ['Black', 'Blue', 'Green', 'Yellow', 'Pink', 'Natural Titanium', 'Blue Titanium', 'White Titanium', 'Black Titanium'], simTypes: ['SIM + eSIM', 'Dual eSIM', 'Dual Nano-SIM'] },
      'iPhone 16': { tiers: ['Обычный', 'Plus', 'Pro', 'Pro Max'], storages: ['128GB', '256GB', '512GB', '1TB'], colors: ['Ultramarine', 'Teal', 'Pink', 'White', 'Black', 'Desert Titanium', 'Natural Titanium', 'White Titanium', 'Black Titanium'], simTypes: ['SIM + eSIM', 'Dual eSIM', 'Dual Nano-SIM'] },
      'iPhone 17': { tiers: ['Обычный', 'Air', 'Pro', 'Pro Max'], storages: ['256GB', '512GB', '1TB', '2TB'], colors: ['Black', 'White', 'Mist Blue', 'Sage', 'Lavender', 'Cosmic Orange', 'Deep Blue', 'Silver', 'Space Black', 'Cloud White', 'Light Gold', 'Sky Blue'], simTypes: ['SIM + eSIM', 'Dual eSIM'] },
      'iPhone 18': { tiers: ['Обычный', 'Air', 'Pro', 'Pro Max'], storages: ['256GB', '512GB', '1TB', '2TB'], colors: ['Black', 'White', 'Silver', 'Deep Blue'], simTypes: ['SIM + eSIM', 'Dual eSIM'] }
    };
    const DEFAULT_BANK_RATES = {
      kaspi12: { label: 'Kaspi — 12 мес.', markup: 18.5, commission: 15.5 },
      kaspi24: { label: 'Kaspi — 24 мес.', markup: 24.0, commission: 19.5 },
      halyk12: { label: 'Halyk — 12 мес.', markup: 18.0, commission: 15.0 },
      halyk24: { label: 'Halyk — 24 мес.', markup: 23.5, commission: 19.0 },
      home6:   { label: 'Home Credit — 6 мес.', markup: 10.0, commission: 8.5 },
      home12:  { label: 'Home Credit — 12 мес.', markup: 17.5, commission: 14.5 },
      home24:  { label: 'Home Credit — 24 мес.', markup: 23.0, commission: 18.5 }
    };
    const DEFAULT_STOREFRONT = {
      brandName: 'iStore',
      heroTitle: 'Оригинальные iPhone и аксессуары — в наличии сегодня',
      heroDesc: 'Новые запечатанные и проверенные Б/У с гарантией. Наличие на сайте обновляется при каждой приёмке и продаже.',
      address: 'Адрес и график работы',
      phone: '',
      heroTheme: 'ocean',
      gridCols: '3',
      aiWelcome: 'Здравствуйте! Подскажу актуальное наличие iPhone и аксессуаров, помогу сравнить модели или объясню разницу между SIM и eSIM.',
      aiExtra: 'Рассрочка оформляется через Kaspi, Halyk и Home Credit прямо в магазине.',
      receiptCity: 'Қазақстан Республикасы / Республика Казахстан',
      labelBrand: ''
    };

    function freshDb() {
      return {
        version: APP_VERSION,
        createdAt: new Date().toISOString(),
        users: [],
        intakeModels: Object.keys(DEFAULT_MODEL_PROFILES),
        intakeGroupLabels: { models: 'Модель', tiers: 'Модификация', storages: 'Память', colors: 'Цвет', simTypes: 'SIM' },
        modelProfiles: JSON.parse(JSON.stringify(DEFAULT_MODEL_PROFILES)),
        customIntakeFields: [],
        stockColumns: [
          { key: 'title', label: 'Товар', visible: true },
          { key: 'imei', label: 'IMEI / Код', visible: true },
          { key: 'serial', label: 'Серийный №', visible: true },
          { key: 'added', label: 'Приёмка', visible: true },
          { key: 'qty', label: 'Остаток', visible: true },
          { key: 'cost', label: 'Закуп', visible: true, adminOnly: true },
          { key: 'retail', label: 'Цена', visible: true }
        ],
        storefrontCfg: JSON.parse(JSON.stringify(DEFAULT_STOREFRONT)),
        bankRates: JSON.parse(JSON.stringify(DEFAULT_BANK_RATES)),
        telegram: { enabled: false, botToken: '', chatId: '' },
        stock: [],
        sales: [],
        returns: [],
        shifts: {},
        suppliers: [],
        docs: [],
        supplierPayments: [],
        activeDraftId: null,
        seq: { chk: 0, doc: 0, ret: 0, pay: 0, ti: 0 },
        audit: []
      };
    }

    // Приведение любой (в т.ч. старой) базы к актуальной структуре
    function normalizeDb(raw) {
      const base = freshDb();
      const d = Object.assign({}, base, raw || {});
      ['users', 'stock', 'sales', 'returns', 'suppliers', 'docs', 'supplierPayments', 'audit', 'customIntakeFields', 'intakeModels'].forEach(k => { if (!Array.isArray(d[k])) d[k] = base[k]; });
      if (!d.intakeModels.length) d.intakeModels = base.intakeModels;
      d.intakeGroupLabels = Object.assign({}, base.intakeGroupLabels, d.intakeGroupLabels || {});
      d.modelProfiles = d.modelProfiles || base.modelProfiles;
      d.storefrontCfg = Object.assign({}, DEFAULT_STOREFRONT, d.storefrontCfg || {});
      d.telegram = Object.assign({ enabled: false, botToken: '', chatId: '' }, d.telegram || {});
      d.shifts = d.shifts || {};
      d.seq = Object.assign({ chk: 0, doc: 0, ret: 0, pay: 0, ti: 0 }, d.seq || {});
      if (!Array.isArray(d.stockColumns) || !d.stockColumns.length) d.stockColumns = base.stockColumns;
      if (!d.stockColumns.some(c => c.key === 'added')) d.stockColumns.splice(Math.min(3, d.stockColumns.length), 0, { key: 'added', label: 'Приёмка', visible: true });
      // Банковские ставки
      const br = d.bankRates || {};
      Object.keys(DEFAULT_BANK_RATES).forEach(k => {
        const cur = br[k];
        if (typeof cur === 'number') br[k] = { label: DEFAULT_BANK_RATES[k].label, markup: cur, commission: DEFAULT_BANK_RATES[k].commission };
        else if (!cur || typeof cur !== 'object') br[k] = JSON.parse(JSON.stringify(DEFAULT_BANK_RATES[k]));
        else if (!cur.label) cur.label = DEFAULT_BANK_RATES[k].label;
      });
      d.bankRates = br;
      // Состояние Б/У
      d.stock.forEach(x => {
        if (x.cat === 'iphone' && x.cond !== 'used' && /б\/у/i.test((x.meta || '') + ' ' + (x.title || ''))) x.cond = 'used';
        if (x.qty == null) x.qty = 0;
      });
      // Пароли: открытый текст из старых версий превращаем в хеш
      d.users.forEach(u => { if (u.password && !u.passHash) setUserPassword(u, String(u.password)); });
      // Нумерация чеков продолжает существующую
      d.sales.forEach(s => { const n = parseInt(String(s.num || '').replace(/\D/g, ''), 10); if (n > d.seq.chk) d.seq.chk = n; });
      d.version = APP_VERSION;
      return d;
    }

    let db = normalizeDb(Storage.load());
    let sessionUser = null;
    let clockTimer = null;

    /* ---------- Утилиты ---------- */
    const escH = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const $ = id => document.getElementById(id);
    function uid(p) { return (p || 'id') + '-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
    function isoOf(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
    function todayIso() { return isoOf(new Date()); }
    function daysAgoIso(n) { const d = new Date(); d.setDate(d.getDate() - n); return isoOf(d); }
    function monthStartIso() { const d = new Date(); d.setDate(1); return isoOf(d); }
    function nowStr() { const d = new Date(); return d.toLocaleDateString('ru-RU') + ' ' + d.toLocaleTimeString('ru-RU'); }
    function isoToRu(iso) { if (!iso) return '—'; const [y, m, dd] = iso.split('-'); return `${dd}.${m}.${y}`; }
    function fmt(n) { return Math.round(Number(n || 0)).toLocaleString('ru-RU') + ' ₸'; }
    function fmtShort(n) {
      n = Number(n || 0);
      const a = Math.abs(n);
      if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace('.', ',') + ' млн ₸';
      if (a >= 1e3) return Math.round(n / 1e3).toLocaleString('ru-RU') + ' тыс ₸';
      return fmt(n);
    }
    function nextNum(kind, prefix, pad) {
      db.seq[kind] = (db.seq[kind] || 0) + 1;
      return prefix + String(db.seq[kind]).padStart(pad || 6, '0');
    }
    function plural(n, one, few, many) {
      const m10 = n % 10, m100 = n % 100;
      if (m10 === 1 && m100 !== 11) return one;
      if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few;
      return many;
    }
    function isAdmin() { return !!sessionUser && sessionUser.role === 'admin'; }
    function luhnOk(num) {
      if (!/^\d{15}$/.test(num)) return false;
      let sum = 0;
      for (let i = 0; i < 15; i++) {
        let d = +num[14 - i];
        if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
        sum += d;
      }
      return sum % 10 === 0;
    }

    function persist() {
      Storage.save(db);
      if (!$('storefront-view').classList.contains('hidden')) renderStorefront();
    }

    let toastTimer = null;
    function notify(msg, err = false) {
      const el = $('toast');
      el.innerHTML = `<span class="w-6 h-6 rounded-full flex items-center justify-center shrink-0 ${err ? 'bg-white/20' : 'bg-white/15'}">${err ? '!' : '✓'}</span><span>${escH(msg)}</span>`;
      el.className = `fixed bottom-24 md:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm text-[13px] font-semibold px-4 py-3 rounded-2xl shadow-2xl pointer-events-none transition-all duration-300 z-[70] flex items-center gap-2.5 text-white show ${err ? 'bg-rose-600' : ''}`;
      if (!err) el.style.background = 'linear-gradient(135deg, #0b1838, #1e40af)'; else el.style.background = '';
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => { el.classList.remove('show'); el.style.opacity = '0'; }, 3200);
      el.style.opacity = '1';
    }

    function logEvent(section, action, details) {
      db.audit.unshift({
        id: uid('aud'),
        time: nowStr(),
        isoDate: todayIso(),
        actor: sessionUser ? sessionUser.name : 'Система',
        actorId: sessionUser ? sessionUser.id : '',
        role: sessionUser ? (sessionUser.role === 'admin' ? 'Начальник' : 'Сотрудник') : 'Система',
        section, action, details
      });
      if (db.audit.length > 5000) db.audit.length = 5000;
      persist();
    }

    // Сжатие фото перед сохранением (чтобы не переполнить память)
    function compressImage(file, maxSide = 900, quality = 0.78) {
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = reject;
        reader.onload = ev => {
          const img = new Image();
          img.onerror = reject;
          img.onload = () => {
            const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
            const c = document.createElement('canvas');
            c.width = Math.round(img.width * scale);
            c.height = Math.round(img.height * scale);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            resolve(c.toDataURL('image/jpeg', quality));
          };
          img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
      });
    }

    /* ---------- Логотип и иконки ---------- */
    const LOGO_SVG = `<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="6.5" y="2.5" width="11" height="19" rx="3.2"/><path d="M10.5 5.4h3" stroke-width="1.8"/><circle cx="12" cy="17.6" r="1" fill="#fff" stroke="none"/><path d="M20.2 2.2l.55 1.25 1.25.55-1.25.55-.55 1.25-.55-1.25-1.25-.55 1.25-.55z" fill="#a5f3fc" stroke="none"/></svg>`;
    function paintLogos() { document.querySelectorAll('[data-logo]').forEach(el => { if (!el.innerHTML) el.innerHTML = LOGO_SVG; }); }

    const ICONS = {
      dashboard: '<path d="M3 13h8V3H3zM13 21h8V11h-8zM13 3v6h8V3zM3 21h8v-6H3z"/>',
      sales: '<circle cx="9" cy="21" r="1.4"/><circle cx="19" cy="21" r="1.4"/><path d="M2.5 3h3l2.6 12.4a2 2 0 0 0 2 1.6h8.8a2 2 0 0 0 2-1.6L22.5 7H6.2"/>',
      intake: '<path d="M21 8.5V17a2 2 0 0 1-1 1.7l-7 4a2 2 0 0 1-2 0l-7-4A2 2 0 0 1 3 17V8.5"/><path d="M3.3 7.3 12 12.3l8.7-5"/><path d="M12 22.3V12.3"/><path d="M16.5 2v6M13.5 5h6"/>',
      stock: '<path d="M21 16V8a2 2 0 0 0-1-1.7l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.7l7 4a2 2 0 0 0 2 0l7-4a2 2 0 0 0 1-1.7z"/><path d="M3.3 7 12 12l8.7-5M12 22V12"/>',
      tradein: '<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 21v-5h5"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/>',
      history: '<path d="M3 3v18h18"/><path d="m7 15 4-4 3 3 6-6"/>',
      banks: '<path d="M3 21h18M5 21V10M19 21V10M9.5 21V10M14.5 21V10M2 10l10-7 10 7z"/>',
      employees: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>',
      audit: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
      studio: '<circle cx="13.5" cy="6.5" r="1.2"/><circle cx="17.5" cy="10.5" r="1.2"/><circle cx="8.5" cy="7.5" r="1.2"/><circle cx="6.5" cy="12.5" r="1.2"/><path d="M12 2a10 10 0 0 0 0 20c1 0 1.7-.8 1.7-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.8-1.7 1.7-1.7h2A5.4 5.4 0 0 0 22 11c0-5-4.5-9-10-9z"/>',
      more: '<circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/>'
    };
    const icon = (name, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name] || ''}</svg>`;

    /* ---------- Универсальное модальное окно ---------- */
    function openGenModal(html, wide) {
      const m = $('gen-modal');
      const p = $('gen-modal-panel');
      p.className = `modal-panel bg-white w-full ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'} rounded-t-3xl sm:rounded-3xl shadow-2xl max-h-[92vh] overflow-y-auto`;
      p.innerHTML = html;
      m.classList.remove('hidden');
      m.classList.add('flex');
      const first = p.querySelector('input,select,textarea');
      if (first && window.innerWidth > 640) setTimeout(() => first.focus(), 60);
    }
    function closeGenModal() {
      const m = $('gen-modal');
      m.classList.add('hidden');
      m.classList.remove('flex');
    }
    function modalHead(title, sub) {
      return `<div class="sticky top-0 bg-white/95 backdrop-blur px-5 pt-5 pb-3 border-b border-zinc-100 flex items-start justify-between gap-3 z-10">
        <div><h3 class="text-base font-bold text-zinc-900">${title}</h3>${sub ? `<p class="text-xs text-zinc-500 mt-0.5">${sub}</p>` : ''}</div>
        <button onclick="closeGenModal()" class="w-8 h-8 rounded-lg hover:bg-zinc-100 text-zinc-500 flex items-center justify-center shrink-0 cursor-pointer" aria-label="Закрыть">✕</button></div>`;
    }

    // --- Окно подтверждения отмены изменений ---
    let pendingDiscardCallback = null;
    function openDiscardConfirm(message, onConfirmFn) {
      $('confirm-discard-text').textContent = message;
      pendingDiscardCallback = onConfirmFn;
      const m = $('confirm-discard-modal');
      m.classList.remove('hidden');
      m.classList.add('flex');
    }
    function closeDiscardModal() {
      pendingDiscardCallback = null;
      const m = $('confirm-discard-modal');
      m.classList.add('hidden');
      m.classList.remove('flex');
    }
    function executeConfirmedDiscard() {
      const fn = pendingDiscardCallback;
      closeDiscardModal();
      if (typeof fn === 'function') fn();
    }

    /* ---------- Первичная настройка (без демо) ---------- */
    function showAuthForm(which) {
      $('form-setup').classList.toggle('hidden', which !== 'setup');
      $('form-auth-wrap').classList.toggle('hidden', which === 'setup');
      if (which === 'setup') $('setup-migrate-box').classList.toggle('hidden', !Storage.hasOld());
    }
    function completeSetup() {
      const store = $('setup-store').value.trim();
      const name = $('setup-name').value.trim();
      const idn = $('setup-idn').value.trim();
      const p1 = $('setup-pass').value, p2 = $('setup-pass2').value;
      const msg = $('setup-msg');
      const fail = t => { msg.textContent = t; msg.classList.remove('hidden'); };
      if (!store) return fail('Укажите название магазина');
      if (name.length < 2) return fail('Укажите ваше имя');
      if (idn.length < 5) return fail('Укажите телефон или email');
      if (p1.length < 6) return fail('Пароль должен быть не короче 6 символов');
      if (p1 !== p2) return fail('Пароли не совпадают');
      const u = { id: uid('u'), name, identifier: idn, phone: idn.includes('@') ? '' : idn, role: 'admin', status: 'approved', canGift: true, createdAt: nowStr() };
      setUserPassword(u, p1);
      db.users.push(u);
      db.storefrontCfg.brandName = store;
      db.storefrontCfg.labelBrand = store;
      sessionUser = u;
      saveSession(u, true);
      logEvent('system', 'Первичная настройка', `Создан магазин «${store}», владелец: ${name}`);
      startWorkspace();
      notify('Магазин создан. Добро пожаловать!');
    }
    function migrateFromOld() {
      const old = Storage.loadOld();
      if (!old) return notify('Старые данные не найдены', true);
      const DEMO_IDS = ['u-admin', 'u-seller1'];
      const hasRealAdmin = (old.users || []).some(u => u.role === 'admin' && !DEMO_IDS.includes(u.id));
      db = normalizeDb(old);
      if (!hasRealAdmin) {
        // в старой версии были только демо-аккаунты — убираем их, владелец создаётся заново
        db.users = db.users.filter(u => !DEMO_IDS.includes(u.id));
        persist();
        notify('Данные перенесены. Теперь создайте аккаунт владельца.');
        $('setup-migrate-box').classList.add('hidden');
        return;
      }
      persist();
      notify('Данные перенесены. Войдите своим логином.');
      showAuthForm('login');
    }

    /* ---------- Вход / сессия ---------- */
    function saveSession(u, remember) {
      const s = JSON.stringify({ uid: u.id, exp: Date.now() + (remember ? 30 : 1) * 24 * 3600 * 1000 });
      try {
        if (remember) localStorage.setItem(SESSION_KEY, s); else sessionStorage.setItem(SESSION_KEY, s);
      } catch (e) {}
    }
    function clearSession() {
      try { localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(SESSION_KEY); } catch (e) {}
    }
    function restoreSession() {
      let s = null;
      try { s = JSON.parse(localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY) || 'null'); } catch (e) {}
      if (!s || !s.uid || s.exp < Date.now()) return null;
      const u = db.users.find(x => x.id === s.uid);
      return u && u.status === 'approved' ? u : null;
    }

    const loginAttempts = { n: 0, until: 0 };
    function loginUser() {
      const idn = $('login-identifier').value.trim().toLowerCase();
      const pass = $('login-password').value;
      const msg = $('login-msg');
      const fail = t => { msg.textContent = t; msg.classList.remove('hidden'); };
      msg.classList.add('hidden');
      if (Date.now() < loginAttempts.until) return fail('Слишком много попыток. Подождите 30 секунд.');
      const digits = s => String(s || '').replace(/\D/g, '');
      const found = db.users.find(u =>
        (u.identifier.toLowerCase() === idn || (u.phone && digits(u.phone).length >= 10 && digits(u.phone) === digits(idn))) && checkUserPassword(u, pass));
      if (!found) {
        loginAttempts.n++;
        if (loginAttempts.n >= 5) { loginAttempts.until = Date.now() + 30000; loginAttempts.n = 0; }
        return fail('Неверный телефон/почта или пароль');
      }
      if (found.status === 'pending') return fail('Заявка ожидает одобрения начальника');
      if (found.status === 'rejected') return fail('Начальник отказал в доступе');
      if (found.status === 'fired') return fail('Доступ закрыт');
      loginAttempts.n = 0;
      sessionUser = found;
      saveSession(found, $('login-remember').checked);
      $('login-password').value = '';
      logEvent('employees', 'Вход в систему', `Авторизация (${found.identifier})`);
      startWorkspace();
    }

    function registerEmployee() {
      const name = $('reg-name').value.trim();
      const idn = $('reg-identifier').value.trim();
      const pass = $('reg-password').value;
      const msg = $('reg-msg');
      if (!name || idn.length < 5 || pass.length < 6) {
        msg.className = 'text-xs text-rose-600';
        msg.textContent = 'Заполните имя, телефон/почту и пароль (от 6 символов)';
        return;
      }
      if (db.users.some(u => u.identifier.toLowerCase() === idn.toLowerCase())) {
        msg.className = 'text-xs text-rose-600';
        msg.textContent = 'Этот телефон или почта уже зарегистрированы';
        return;
      }
      const u = { id: uid('u'), name, identifier: idn, phone: idn.includes('@') ? '' : idn, role: 'seller', status: 'pending', canGift: false, createdAt: nowStr() };
      setUserPassword(u, pass);
      db.users.push(u);
      logEvent('employees', 'Новая заявка сотрудника', `${name} (${idn}) ожидает одобрения`);
      msg.className = 'text-xs text-emerald-700 font-semibold';
      msg.textContent = 'Заявка отправлена! Ожидайте одобрения начальника.';
      ['reg-name', 'reg-identifier', 'reg-password'].forEach(i => $(i).value = '');
    }

    function switchAuthMode(mode) {
      const isLogin = mode === 'login';
      $('form-login').classList.toggle('hidden', !isLogin);
      $('form-register').classList.toggle('hidden', isLogin);
      $('mode-login-btn').className = isLogin ? 'py-2 rounded-lg bg-white text-zinc-900 shadow-sm cursor-pointer' : 'py-2 rounded-lg text-zinc-500 cursor-pointer';
      $('mode-register-btn').className = !isLogin ? 'py-2 rounded-lg bg-white text-zinc-900 shadow-sm cursor-pointer' : 'py-2 rounded-lg text-zinc-500 cursor-pointer';
    }

    function openStaffAuth() {
      if (sessionUser) return startWorkspace();
      $('storefront-view').classList.add('hidden');
      $('app-shell').classList.add('hidden');
      $('auth-view').classList.remove('hidden');
      $('auth-brand').textContent = db.storefrontCfg.brandName || 'iStore OS';
      paintLogos();
      showAuthForm(db.users.some(u => u.role === 'admin') ? 'login' : 'setup');
      window.scrollTo(0, 0);
    }
    function backToStorefront() {
      $('auth-view').classList.add('hidden');
      $('app-shell').classList.add('hidden');
      $('storefront-view').classList.remove('hidden');
      renderStorefront();
      window.scrollTo(0, 0);
    }
    function logout() {
      if (sessionUser) logEvent('employees', 'Выход из системы', 'Сессия завершена');
      sessionUser = null;
      cart = [];
      clearSession();
      $('app-shell').classList.add('hidden');
      openStaffAuth();
    }

    function openProfileModal() {
      if (!sessionUser) return;
      openGenModal(`${modalHead('Мой профиль', escH(sessionUser.identifier))}
        <div class="p-5 space-y-3">
          <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Имя</label>
            <input id="pf-name" value="${escH(sessionUser.name)}" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl" /></div>
          <div class="pt-2 border-t border-zinc-100 text-xs font-bold text-zinc-700">Сменить пароль</div>
          <input id="pf-old" type="password" autocomplete="current-password" placeholder="Текущий пароль" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl" />
          <div class="grid grid-cols-2 gap-2">
            <input id="pf-new" type="password" autocomplete="new-password" placeholder="Новый (от 6)" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl" />
            <input id="pf-new2" type="password" autocomplete="new-password" placeholder="Повторите" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl" />
          </div>
          <p id="pf-msg" class="text-xs text-rose-600 hidden"></p>
          <div class="flex justify-end gap-2 pt-2">
            <button onclick="closeGenModal()" class="px-4 py-2 rounded-xl border border-zinc-300 text-xs font-semibold cursor-pointer">Закрыть</button>
            <button onclick="saveProfile()" class="px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold cursor-pointer">Сохранить</button>
          </div>
        </div>`);
    }
    function saveProfile() {
      const msg = $('pf-msg');
      const fail = t => { msg.textContent = t; msg.classList.remove('hidden'); };
      const name = $('pf-name').value.trim();
      if (name.length < 2) return fail('Имя слишком короткое');
      const o = $('pf-old').value, n1 = $('pf-new').value, n2 = $('pf-new2').value;
      if (n1 || n2 || o) {
        if (!checkUserPassword(sessionUser, o)) return fail('Текущий пароль неверный');
        if (n1.length < 6) return fail('Новый пароль — минимум 6 символов');
        if (n1 !== n2) return fail('Новые пароли не совпадают');
        setUserPassword(sessionUser, n1);
      }
      sessionUser.name = name;
      logEvent('employees', 'Изменение профиля', n1 ? 'Обновлены имя и пароль' : 'Обновлено имя');
      closeGenModal();
      fillUserBox();
      notify('Профиль сохранён');
    }

    /* ---------- Меню, разделы ---------- */
    const SECTION_META = {
      dashboard: { label: 'Главная', title: 'Главная', sub: 'Сводка по продажам, складу и долгам' },
      sales: { label: 'Касса', title: 'Касса продаж', sub: 'Сканируйте IMEI, оформляйте чек и гарантию' },
      intake: { label: 'Приёмка', title: 'Приёмка товара', sub: 'Накладные, поставщики, сканер IMEI', admin: true },
      stock: { label: 'Склад', title: 'Склад и остатки', sub: 'Наличие, ценники, история каждого устройства' },
      tradein: { label: 'Trade-in', title: 'Trade-in: оценка и выкуп', sub: 'Оценка по таблице цен и приёмка на склад' },
      history: { label: 'Отчёты', title: 'Отчёты и возвраты', sub: 'Продажи за период, детализация, возвраты' },
      banks: { label: 'Финансы', title: 'Банки и чистый доход', sub: 'Наценки, комиссии, Telegram', admin: true },
      employees: { label: 'Сотрудники', title: 'Сотрудники и доступы', sub: 'Одобрение, права, пароли', admin: true },
      audit: { label: 'Журнал', title: 'Журнал действий', sub: 'Кто, что и когда сделал', admin: true },
      studio: { label: 'Студия', title: 'Студия: настройки', sub: 'Витрина, документы, резервные копии', admin: true }
    };
    let currentSection = null;

    function menuItems() {
      return isAdmin()
        ? [{ g: 'Работа', items: ['dashboard', 'sales', 'intake', 'stock', 'tradein'] }, { g: 'Аналитика', items: ['history', 'banks'] }, { g: 'Управление', items: ['employees', 'audit', 'studio'] }]
        : [{ g: 'Работа', items: ['sales', 'stock', 'tradein', 'history'] }];
    }

    function fillUserBox() {
      $('sidebar-user-name').textContent = sessionUser.name;
      $('sidebar-user-role').textContent = isAdmin() ? 'Начальник • полный доступ' : 'Сотрудник';
      $('user-avatar').textContent = sessionUser.name.charAt(0).toUpperCase();
    }

    function startWorkspace() {
      $('auth-view').classList.add('hidden');
      $('storefront-view').classList.add('hidden');
      $('app-shell').classList.remove('hidden');
      paintLogos();
      fillUserBox();
      $('sb-brand').textContent = db.storefrontCfg.brandName || 'iStore OS';

      if (!clockTimer) {
        const tick = () => { const c = $('clock-display'); if (c) c.textContent = nowStr(); };
        tick();
        clockTimer = setInterval(tick, 1000);
      }

      const menu = $('nav-menu');
      menu.innerHTML = menuItems().map(group => `
        <div class="nav-group-title px-3 pt-3 pb-1.5 text-[10px] font-bold uppercase tracking-[.14em] text-blue-200/35">${group.g}</div>
        ${group.items.map(id => `
          <button id="nav-${id}" onclick="openSection('${id}')" title="${SECTION_META[id].label}" class="nav-btn w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-[13px] font-medium cursor-pointer">
            ${icon(id)}<span class="nav-label truncate">${SECTION_META[id].label}</span>
            <span id="nav-badge-${id}" class="nav-badge ml-auto hidden min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold items-center justify-center"></span>
          </button>`).join('')}`).join('');

      const flat = menuItems().flatMap(g => g.items);
      const bottom = flat.slice(0, 4);
      $('bottom-nav').innerHTML = bottom.map(id => `
        <button id="bn-${id}" onclick="openSection('${id}')" class="flex flex-col items-center justify-center gap-1 py-2 text-[10px] font-semibold cursor-pointer">
          <span class="bn-ico w-10 h-7 rounded-xl flex items-center justify-center">${icon(id, 'w-[18px] h-[18px]')}</span>${SECTION_META[id].label}
        </button>`).join('') + `
        <button onclick="openMobileSidebar()" class="flex flex-col items-center justify-center gap-1 py-2 text-[10px] font-semibold cursor-pointer">
          <span class="bn-ico w-10 h-7 rounded-xl flex items-center justify-center">${icon('more', 'w-[18px] h-[18px]')}</span>Ещё
        </button>`;

      $('admin-excel-controls').classList.toggle('hidden', !isAdmin());
      if (!$('rep-date-from').value) {
        $('rep-date-from').value = monthStartIso();
        $('rep-date-to').value = todayIso();
      }
      updateNavBadges();
      openSection(flat[0]);
    }

    function updateNavBadges() {
      if (!sessionUser) return;
      const set = (id, n) => {
        const b = $('nav-badge-' + id);
        if (!b) return;
        b.textContent = n;
        b.classList.toggle('hidden', !n);
        b.classList.toggle('inline-flex', !!n);
      };
      if (isAdmin()) {
        set('employees', db.users.filter(u => u.status === 'pending').length);
        set('intake', db.docs.filter(d => d.status === 'draft' && d.lines && d.lines.length).length);
      }
    }

    function openSection(secId) {
      const meta = SECTION_META[secId];
      if (!meta) return;
      if (meta.admin && !isAdmin()) return notify('Доступ разрешён только начальнику', true);
      document.querySelectorAll('main > section').forEach(s => s.classList.add('hidden'));
      document.querySelectorAll('#nav-menu .nav-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('#bottom-nav button').forEach(b => b.classList.remove('active'));
      const target = $('sec-' + secId);
      target.classList.remove('hidden', 'smooth-panel');
      void target.offsetWidth;
      target.classList.add('smooth-panel');
      const nb = $('nav-' + secId); if (nb) nb.classList.add('active');
      const bb = $('bn-' + secId); if (bb) bb.classList.add('active');
      $('page-title').textContent = secId === 'history' && !isAdmin() ? 'Мой отчёт и возвраты' : meta.title;
      $('page-sub').textContent = meta.sub || '';
      $('shift-status-badge').classList.toggle('hidden', secId !== 'sales');
      currentSection = secId;

      if (secId === 'dashboard') renderDashboard();
      if (secId === 'sales') initSalesTab();
      if (secId === 'intake') initIntakeSection();
      if (secId === 'stock') renderStockView();
      if (secId === 'tradein') renderTradeIn();
      if (secId === 'history') renderSalesHistory();
      if (secId === 'banks') renderBankAndNetIncomeSection();
      if (secId === 'employees') renderEmployees();
      if (secId === 'audit') renderAudit();
      if (secId === 'studio') renderStudioForm();
      closeMobileSidebar();
      window.scrollTo({ top: 0, behavior: 'instant' in window ? 'instant' : 'auto' });
    }

    function toggleSidebar() {
      const sb = $('sidebar');
      sb.classList.toggle('collapsed');
      $('sidebar-arrow').style.transform = sb.classList.contains('collapsed') ? 'rotate(180deg)' : '';
    }
    function openMobileSidebar() {
      $('sidebar').classList.add('mobile-open');
      $('mobile-backdrop').classList.remove('hidden');
    }
    function closeMobileSidebar() {
      $('sidebar').classList.remove('mobile-open');
      $('mobile-backdrop').classList.add('hidden');
    }

    // Escape закрывает верхнее окно
    document.addEventListener('keydown', e => {
      if (e.key !== 'Escape') return;
      const order = ['confirm-discard-modal', 'gen-modal', 'doc-print-modal', 'print-modal', 'return-modal', 'edit-stock-modal', 'table-cols-modal', 'ai-chat-modal'];
      for (const id of order) {
        const m = $(id);
        if (m && !m.classList.contains('hidden')) {
          if (id === 'confirm-discard-modal') closeDiscardModal();
          else if (id === 'gen-modal') closeGenModal();
          else if (id === 'doc-print-modal') closeDocPrint();
          else if (id === 'print-modal') closePrintModal();
          else if (id === 'return-modal') closeReturnModal();
          else if (id === 'edit-stock-modal') requestCancelEditStockModal();
          else if (id === 'table-cols-modal') closeTableColumnsModal();
          else if (id === 'ai-chat-modal') closeAiChat();
          return;
        }
      }
      ['label-modal', 'unit-history-modal'].forEach(id => { const m = $(id); if (m) m.remove(); });
    });
