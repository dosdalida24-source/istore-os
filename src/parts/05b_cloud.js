
    // ======================================================================
    //  ОБЛАКО: общая база для всех устройств (Supabase, бесплатный тариф)
    //  Как работает:
    //   • каждая запись (товар, продажа, накладная…) — отдельная строка в таблице records;
    //   • устройство отправляет только изменённые записи и каждые несколько секунд
    //     забирает чужие изменения — касса, телефон начальника и витрина видят одно и то же;
    //   • доступ к данным магазина — только с «ключом магазина» (вводится один раз на устройстве);
    //   • клиенты на витрине видят только публичный каталог (без закупа и данных клиентов).
    // ======================================================================
    const CLOUD_CFG = /*CLOUD_CONFIG*/{ url: '', anonKey: '' }/*END_CLOUD_CONFIG*/;
    const STORE_KEY_LS = 'istore_os_store_key';
    const SHADOW_LS = 'istore_os_shadow';
    const COLLECTIONS = ['users', 'stock', 'sales', 'returns', 'suppliers', 'docs', 'supplierPayments', 'audit'];
    const LOCAL_ONLY_KEYS = ['activeDraftId'];

    function fnv(str) {
      let h = 0x811c9dc5;
      for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
      return (h >>> 0).toString(36) + '.' + str.length.toString(36);
    }

    const Cloud = {
      enabled: !!(CLOUD_CFG.url && CLOUD_CFG.anonKey),
      key: '',
      ready: false,
      lastRev: 0,
      shadow: {},          // "коллекция/id" → хеш последней синхронизированной версии
      pushing: false,
      pushTimer: null,
      pollTimer: null,
      status: 'local',
      online: true,

      init0() {
        try { this.key = localStorage.getItem(STORE_KEY_LS) || ''; } catch (e) {}
        try {
          const sh = JSON.parse(localStorage.getItem(SHADOW_LS) || 'null');
          if (sh && sh.url === CLOUD_CFG.url) { this.shadow = sh.map || {}; this.lastRev = sh.rev || 0; }
        } catch (e) {}
      },
      saveShadow() {
        try { localStorage.setItem(SHADOW_LS, JSON.stringify({ url: CLOUD_CFG.url, rev: this.lastRev, map: this.shadow })); } catch (e) {}
      },
      setKey(k) {
        this.key = (k || '').trim();
        try { if (this.key) localStorage.setItem(STORE_KEY_LS, this.key); else localStorage.removeItem(STORE_KEY_LS); } catch (e) {}
      },
      headers(extra) {
        const h = { apikey: CLOUD_CFG.anonKey, Authorization: 'Bearer ' + CLOUD_CFG.anonKey, 'Content-Type': 'application/json' };
        if (this.key) h['x-store-key'] = this.key;
        return Object.assign(h, extra || {});
      },
      async req(path, opts = {}) {
        const res = await fetch(CLOUD_CFG.url.replace(/\/$/, '') + '/rest/v1/' + path, { ...opts, headers: this.headers(opts.headers) });
        if (!res.ok) { const t = await res.text().catch(() => ''); throw new Error(res.status + ' ' + t.slice(0, 200)); }
        const txt = await res.text();
        return txt ? JSON.parse(txt) : null;
      },
      setStatus(s) {
        this.status = s;
        const b = $('sync-badge'), t = $('sync-badge-text');
        if (!b) return;
        const map = {
          local: ['bg-amber-500', 'Локально'], ok: ['bg-emerald-500', 'Онлайн'], sync: ['bg-blue-500', 'Синхронизация…'],
          offline: ['bg-rose-500', 'Нет связи'], visitor: ['bg-emerald-500', 'Онлайн']
        };
        const [dot, label] = map[s] || map.local;
        b.firstElementChild.className = `w-1.5 h-1.5 rounded-full ${dot} ${s === 'sync' ? 'animate-pulse' : ''}`;
        t.textContent = label;
        b.title = s === 'offline' ? 'Нет связи с облаком — изменения сохранятся на устройстве и отправятся автоматически' : s === 'local' ? 'Данные хранятся только в этом браузере' : 'Данные синхронизированы с общей базой';
      },

      async checkKey(k) {
        const old = this.key;
        this.key = k;
        try { return !!(await this.req('rpc/check_store_key', { method: 'POST', body: '{}' })); }
        catch (e) { throw e; }
        finally { this.key = old; }
      },

      /* ---------- Преобразование базы в записи и обратно ---------- */
      toRecords(d) {
        const out = {};
        COLLECTIONS.forEach(col => {
          const arr = d[col] || [];
          const base = Date.now();
          arr.forEach((it, i) => {
            if (!it.id) it.id = uid(col.slice(0, 3));
            if (!it._c) it._c = col === 'users' || col === 'suppliers' ? base + i : base - i;
            out[col + '/' + it.id] = it;
          });
        });
        Object.keys(d.shifts || {}).forEach(uidKey => { out['shifts/' + uidKey] = d.shifts[uidKey]; });
        const settings = {};
        Object.keys(d).forEach(k => { if (!COLLECTIONS.includes(k) && k !== 'shifts' && !LOCAL_ONLY_KEYS.includes(k)) settings[k] = d[k]; });
        out['settings/main'] = settings;
        out['public/catalog'] = this.publicCatalog(d);
        return out;
      },
      publicCatalog(d) {
        const c = d.storefrontCfg || {};
        return {
          cfg: { brandName: c.brandName, heroTitle: c.heroTitle, heroDesc: c.heroDesc, address: c.address, phone: c.phone, heroTheme: c.heroTheme, gridCols: c.gridCols, aiWelcome: c.aiWelcome, aiExtra: c.aiExtra },
          items: (d.stock || []).filter(x => x.qty > 0 && !x.defect).map(x => ({ id: x.id, cat: x.cat, title: x.title, meta: x.meta, cond: x.cond, color: x.color, battery: x.battery, qty: x.qty, retail: x.retail, photo: x.photo || '', ts: x.ts || 0 }))
        };
      },
      sortCol(col, arr) {
        if (col === 'users' || col === 'suppliers') arr.sort((a, b) => (a._c || 0) - (b._c || 0));
        else arr.sort((a, b) => (b._c || 0) - (a._c || 0));
      },
      applyRow(row) {
        // Возвращает true, если локальные данные изменились
        const key = row.collection + '/' + row.id;
        const remoteHash = row.deleted ? 'deleted' : fnv(JSON.stringify(row.data));
        const cur = this.currentHash(key);
        const localDirty = cur !== (this.shadow[key] || 'deleted');
        if (localDirty && cur !== remoteHash) return false; // у нас есть свои несохранённые правки — наши уйдут следом
        this.shadow[key] = remoteHash;
        if (cur === remoteHash) return false;
        const col = row.collection;
        if (COLLECTIONS.includes(col)) {
          const arr = db[col];
          const i = arr.findIndex(x => x.id === row.id);
          if (row.deleted) { if (i >= 0) arr.splice(i, 1); }
          else if (i >= 0) arr[i] = row.data;
          else { arr.push(row.data); this.sortCol(col, arr); }
        } else if (col === 'shifts') {
          if (row.deleted) delete db.shifts[row.id]; else db.shifts[row.id] = row.data;
        } else if (col === 'settings' && !row.deleted) {
          const keepSeq = db.seq || {};
          Object.assign(db, row.data);
          db.seq = Object.assign({}, row.data.seq || {});
          Object.keys(keepSeq).forEach(k => { db.seq[k] = Math.max(db.seq[k] || 0, keepSeq[k] || 0); });
        } else return false;
        return true;
      },
      currentHash(key) {
        const [col, id] = [key.slice(0, key.indexOf('/')), key.slice(key.indexOf('/') + 1)];
        let v;
        if (COLLECTIONS.includes(col)) v = (db[col] || []).find(x => x.id === id);
        else if (col === 'shifts') v = (db.shifts || {})[id];
        else if (col === 'settings' || col === 'public') v = this.toRecords(db)[key];
        return v === undefined ? 'deleted' : fnv(JSON.stringify(v));
      },

      /* ---------- Загрузка ---------- */
      async fetchAll(sinceRev) {
        let rows = [], rev = sinceRev;
        for (let guard = 0; guard < 200; guard++) {
          const page = await this.req(`records?select=collection,id,data,deleted,rev&rev=gt.${Math.max(0, rev)}&order=rev.asc&limit=500`);
          rows = rows.concat(page);
          if (page.length < 500) break;
          rev = page[page.length - 1].rev;
        }
        return rows;
      },
      async start() {
        // Первая загрузка на устройстве с ключом магазина
        this.setStatus('sync');
        const rows = await this.fetchAll(0);
        const real = rows.filter(r => r.collection !== 'public' && !r.deleted);
        if (!real.length) {
          // Облако пустое: если на этом устройстве есть данные — предлагаем загрузить их
          const hasLocal = db.users.length || db.stock.length || db.sales.length;
          if (hasLocal && !confirm(`Общая база пока пустая.\n\nЗагрузить в неё данные с этого устройства?\n(сотрудников: ${db.users.length}, товаров: ${db.stock.filter(x => x.qty > 0).length}, продаж: ${db.sales.length})\n\nОтмена — начать с чистой базы.`)) {
            db = freshDb();
          }
          this.shadow = {};
        } else {
          const draft = db.activeDraftId;
          const d = freshDb();
          COLLECTIONS.forEach(c => d[c] = []);
          d.shifts = {};
          this.shadow = {};
          rows.forEach(r => {
            const key = r.collection + '/' + r.id;
            if (r.deleted) { this.shadow[key] = 'deleted'; return; }
            if (COLLECTIONS.includes(r.collection)) d[r.collection].push(r.data);
            else if (r.collection === 'shifts') d.shifts[r.id] = r.data;
            else if (r.collection === 'settings') Object.assign(d, r.data);
          });
          COLLECTIONS.forEach(c => this.sortCol(c, d[c]));
          db = normalizeDb(d);
          db.activeDraftId = draft;
          // хеши считаем от уже приведённых данных
          const recs = this.toRecords(db);
          rows.forEach(r => { const key = r.collection + '/' + r.id; if (!r.deleted && recs[key]) this.shadow[key] = fnv(JSON.stringify(r.data)); });
        }
        this.lastRev = rows.reduce((m, r) => Math.max(m, r.rev), 0);
        Storage.save(db);
        this.saveShadow();
        this.ready = true;
        await this.push();
        this.startPolling();
      },
      async loadPublic() {
        try {
          const rows = await this.req('records?select=data&collection=eq.public&id=eq.catalog');
          if (rows && rows[0]) {
            const p = rows[0].data;
            db.storefrontCfg = Object.assign({}, DEFAULT_STOREFRONT, db.storefrontCfg, p.cfg || {});
            db.stock = p.items || [];
          }
          this.setStatus('visitor');
          return true;
        } catch (e) { return false; }
      },

      /* ---------- Отправка изменений ---------- */
      schedulePush() {
        if (!this.enabled || !this.key || !this.ready) return;
        clearTimeout(this.pushTimer);
        this.pushTimer = setTimeout(() => this.push(), 250);
      },
      async push() {
        if (!this.enabled || !this.key || !this.ready) return;
        if (this.pushing) { this.schedulePush(); return; }
        this.pushing = true;
        try {
          const recs = this.toRecords(db);
          const changes = [];
          Object.keys(recs).forEach(k => {
            const h = fnv(JSON.stringify(recs[k]));
            if (this.shadow[k] !== h) changes.push({ k, h, row: { collection: k.slice(0, k.indexOf('/')), id: k.slice(k.indexOf('/') + 1), data: recs[k], deleted: false } });
          });
          Object.keys(this.shadow).forEach(k => {
            if (!recs[k] && this.shadow[k] !== 'deleted') changes.push({ k, h: 'deleted', row: { collection: k.slice(0, k.indexOf('/')), id: k.slice(k.indexOf('/') + 1), data: {}, deleted: true } });
          });
          if (!changes.length) { this.setStatus('ok'); return; }
          this.setStatus('sync');
          // пачками до ~700 КБ
          let batch = [], size = 0;
          const flush = async () => {
            if (!batch.length) return;
            await this.req('records?on_conflict=collection,id', { method: 'POST', headers: { Prefer: 'resolution=merge-duplicates,return=minimal' }, body: JSON.stringify(batch.map(c => c.row)) });
            batch.forEach(c => { this.shadow[c.k] = c.h; });
            batch = []; size = 0;
          };
          for (const c of changes) {
            const s = JSON.stringify(c.row).length;
            if (size + s > 700000) await flush();
            batch.push(c); size += s;
          }
          await flush();
          this.saveShadow();
          this.online = true;
          this.setStatus('ok');
        } catch (e) {
          this.online = false;
          this.setStatus('offline');
          clearTimeout(this.pushTimer);
          this.pushTimer = setTimeout(() => this.push(), 6000);
        } finally {
          this.pushing = false;
        }
      },

      /* ---------- Получение чужих изменений ---------- */
      async pull() {
        if (!this.enabled) return;
        if (!this.key) { if (await this.loadPublic()) refreshAfterRemote(true); return; }
        if (!this.ready || this.pushing) return;
        try {
          const rows = await this.fetchAll(this.lastRev);
          let changed = false;
          rows.forEach(r => { if (r.collection !== 'public' && this.applyRow(r)) changed = true; this.lastRev = Math.max(this.lastRev, r.rev); });
          if (rows.length) this.saveShadow();
          if (changed) { Storage.save(db); refreshAfterRemote(false); }
          if (!this.online) { this.online = true; this.push(); }
          if (this.status !== 'sync') this.setStatus('ok');
        } catch (e) {
          this.online = false;
          this.setStatus('offline');
        }
      },
      startPolling() {
        clearInterval(this.pollTimer);
        const tick = () => { if (document.visibilityState === 'visible') this.pull(); };
        this.pollTimer = setInterval(tick, this.key ? 4000 : 20000);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.pull(); });
        window.addEventListener('online', () => { this.pull(); this.push(); });
      }
    };
    Cloud.init0();

    // Перерисовать экран после изменений с другого устройства (не трогая то, что сейчас вводят)
    function refreshAfterRemote(visitor) {
      if (!$('storefront-view').classList.contains('hidden')) renderStorefront();
      if (visitor || !sessionUser) return;
      const me = db.users.find(u => u.id === sessionUser.id);
      if (!me || me.status !== 'approved') { notify('Доступ к системе закрыт начальником', true); return logout(); }
      sessionUser = me;
      fillUserBox();
      updateNavBadges();
      const anyModal = ['gen-modal', 'return-modal', 'edit-stock-modal', 'print-modal', 'doc-print-modal', 'confirm-discard-modal'].some(id => !$(id).classList.contains('hidden'));
      if (anyModal) return;
      const typing = document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && document.activeElement.closest('#main-content');
      switch (currentSection) {
        case 'dashboard': renderDashboard(); break;
        case 'stock': if (!typing) renderStockView(); break;
        case 'history': if (!typing) renderSalesHistory(); break;
        case 'sales': renderPosCatalog(); break;
        case 'employees': renderEmployees(); break;
        case 'audit': renderAudit(); break;
        case 'intake': if (intakeTab === 'journal' && !typing) renderJournal(); if (intakeTab === 'suppliers' && !typing) renderSuppliers(); break;
        case 'banks': if (!typing) renderAdminNetIncomeBox(); break;
      }
    }

    /* ---------- Подключение устройства ключом магазина ---------- */
    function consumeKeyFromHash() {
      const m = /[#&]key=([a-f0-9]{16,64})/i.exec(location.hash || '');
      if (!m) return false;
      Cloud.setKey(m[1]);
      history.replaceState(null, '', location.pathname + location.search + '#staff');
      return true;
    }
    async function connectDevice() {
      const k = ($('connect-key').value || '').trim().replace(/\s/g, '');
      const msg = $('connect-msg');
      const fail = t => { msg.textContent = t; msg.classList.remove('hidden'); };
      if (k.length < 16) return fail('Ключ слишком короткий — скопируйте его полностью');
      msg.classList.add('hidden');
      $('connect-btn').disabled = true;
      $('connect-btn').textContent = 'Проверяю…';
      try {
        const ok = await Cloud.checkKey(k);
        if (!ok) return fail('Неверный ключ магазина');
        Cloud.setKey(k);
        await Cloud.start();
        notify('Устройство подключено к общей базе');
        openStaffAuth();
      } catch (e) {
        fail('Нет связи с облаком. Проверьте интернет и попробуйте снова.');
      } finally {
        $('connect-btn').disabled = false;
        $('connect-btn').textContent = 'Подключить';
      }
    }
    function deviceLink() { return location.origin + location.pathname + '#key=' + Cloud.key; }
    function copyDeviceLink() {
      const link = deviceLink();
      (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => notify('Ссылка скопирована')).catch(() => { prompt('Скопируйте ссылку:', link); });
    }
    function shareDeviceLink() {
      const text = `Подключение к ${db.storefrontCfg.brandName || 'iStore OS'}: откройте ссылку на рабочем телефоне/компьютере и войдите своим логином.\n${deviceLink()}`;
      window.open('https://wa.me/?text=' + encodeURIComponent(text), '_blank', 'noopener');
    }
    function disconnectDevice() {
      if (!confirm('Отключить это устройство от общей базы? Чтобы снова войти, понадобится ключ магазина.')) return;
      Cloud.setKey('');
      Cloud.ready = false;
      clearInterval(Cloud.pollTimer);
      try { localStorage.removeItem(SHADOW_LS); localStorage.removeItem(DB_KEY); } catch (e) {}
      sessionUser = null;
      clearSession();
      location.hash = '';
      location.reload();
    }
