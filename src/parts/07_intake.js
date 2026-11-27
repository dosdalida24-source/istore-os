
    // ======================================================================
    //  ПРИЁМКА: НАКЛАДНЫЕ, СКАНЕР IMEI, ПОСТАВЩИКИ, ЖУРНАЛ
    //  Логика как в 1С «Поступление товаров»: документ → строки → проведение,
    //  плюс то, чего в 1С нет: визуальный конструктор, сканер IMEI подряд,
    //  автосохранение черновика, проверка IMEI по контрольной цифре.
    // ======================================================================
    const NO_SUPPLIER = '__none';
    let intakeTab = 'new';
    let intakeCat = 'iphone';
    let intakeCond = 'new';
    let intakeSelected = { models: 'iPhone 17', tiers: 'Pro', storages: '256GB', colors: '', simTypes: 'SIM + eSIM' };
    let intakeEditMode = false;
    let intakeEditSnapshot = null;
    let intakePhotoData = '';
    let scannedUnits = [];
    let pendingBadImei = null;
    const openDocLines = new Set();

    /* ---------- Звук сканера ---------- */
    let audioCtx = null;
    function beep(ok = true) {
      try {
        audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = 'sine';
        o.frequency.value = ok ? 1250 : 220;
        g.gain.setValueAtTime(0.08, audioCtx.currentTime);
        g.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + (ok ? 0.09 : 0.28));
        o.connect(g).connect(audioCtx.destination);
        o.start();
        o.stop(audioCtx.currentTime + (ok ? 0.1 : 0.3));
      } catch (e) {}
    }

    /* ---------- Документ (черновик) ---------- */
    function getActiveDraft(create) {
      let d = db.activeDraftId ? db.docs.find(x => x.id === db.activeDraftId && x.status === 'draft') : null;
      if (!d && create) {
        d = {
          id: uid('doc'), num: nextNum('doc', 'ПН-'), type: 'purchase', status: 'draft',
          supplierId: '', extNumber: '', date: todayIso(), comment: '', lines: [],
          paid: 0, paidMethod: 'cash', createdAt: nowStr(), createdBy: sessionUser ? sessionUser.name : ''
        };
        db.docs.unshift(d);
        db.activeDraftId = d.id;
      }
      return d;
    }
    function lineUnits(l) { return l.cat === 'iphone' ? (l.units || []).length : (Number(l.qty) || 0); }
    function docTotals(d) {
      let units = 0, cost = 0, retail = 0;
      (d.lines || []).forEach(l => { const n = lineUnits(l); units += n; cost += n * (Number(l.cost) || 0); retail += n * (Number(l.retail) || 0); });
      return { units, cost, retail, profit: retail - cost, lines: (d.lines || []).length };
    }
    function supplierName(id) {
      if (!id || id === NO_SUPPLIER) return 'Без поставщика';
      const s = db.suppliers.find(x => x.id === id);
      return s ? s.name : '—';
    }

    let autosaveTimer = null;
    function saveDraftSilently() {
      persist();
      const el = $('intake-autosave');
      el.textContent = 'Черновик сохранён • ' + new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
      updateNavBadges();
    }
    function onDocHeaderChange() {
      const d = getActiveDraft(true);
      d.supplierId = $('doc-supplier').value;
      d.extNumber = $('doc-ext-number').value.trim();
      d.date = $('doc-date').value || todayIso();
      d.comment = $('doc-comment').value.trim();
      d.paid = Math.max(0, Number($('doc-paid').value) || 0);
      d.paidMethod = $('doc-paid-method').value;
      $('intake-doc-badge').textContent = d.num;
      clearTimeout(autosaveTimer);
      autosaveTimer = setTimeout(saveDraftSilently, 400);
    }
    function fillDocHeader() {
      const d = getActiveDraft(false);
      fillSupplierSelect(d ? d.supplierId : '');
      $('doc-ext-number').value = d ? d.extNumber : '';
      $('doc-date').value = d ? d.date : todayIso();
      $('doc-comment').value = d ? d.comment : '';
      $('doc-paid').value = d && d.paid ? d.paid : '';
      $('doc-paid-method').value = d ? (d.paidMethod || 'cash') : 'cash';
      $('intake-doc-badge').textContent = d ? d.num : 'Новый документ';
      $('intake-autosave').textContent = d ? 'Черновик сохраняется автоматически' : '';
    }
    function fillSupplierSelect(selected) {
      const sel = $('doc-supplier');
      const list = db.suppliers.slice().sort((a, b) => a.name.localeCompare(b.name, 'ru'));
      sel.innerHTML = `<option value="">— выберите поставщика —</option>` +
        list.map(s => `<option value="${s.id}">${escH(s.name)}</option>`).join('') +
        `<option value="${NO_SUPPLIER}">Без поставщика (частное лицо)</option>`;
      sel.value = selected || '';
    }

    function initIntakeSection() {
      switchIntakeTab(intakeTab);
    }
    function switchIntakeTab(tab) {
      intakeTab = tab;
      ['new', 'journal', 'suppliers'].forEach(t => {
        $('intake-tab-' + t).classList.toggle('hidden', t !== tab);
        $('itab-' + t).className = `px-3.5 py-2 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap ${t === tab ? 'bg-zinc-900 text-white' : 'text-zinc-600 hover:bg-zinc-100'}`;
      });
      $('itab-journal-count').textContent = db.docs.filter(d => d.status !== 'draft' || (d.lines || []).length).length;
      if (tab === 'new') {
        fillDocHeader();
        selectIntakeCat(intakeCat);
        setIntakeCond(intakeCond);
        renderDocLines();
      }
      if (tab === 'journal') {
        if (!$('jr-from').value) { $('jr-from').value = daysAgoIso(30); $('jr-to').value = todayIso(); }
        renderJournal();
      }
      if (tab === 'suppliers') renderSuppliers();
    }

    /* ---------- Конструктор позиции (ваше преимущество над 1С) ---------- */
    function getActiveModelProfile() {
      const model = intakeSelected.models || db.intakeModels[0] || 'iPhone 17';
      if (!db.modelProfiles[model]) {
        db.modelProfiles[model] = { tiers: ['Обычный', 'Pro', 'Pro Max'], storages: ['128GB', '256GB', '512GB', '1TB'], colors: ['Black', 'White'], simTypes: ['SIM + eSIM', 'Dual eSIM'] };
      }
      return db.modelProfiles[model];
    }
    function syncSelectionWithModelProfile() {
      if (!db.intakeModels.includes(intakeSelected.models)) intakeSelected.models = db.intakeModels[0] || '';
      const prof = getActiveModelProfile();
      ['tiers', 'storages', 'colors', 'simTypes'].forEach(key => {
        const list = prof[key] || [];
        if (!list.includes(intakeSelected[key])) intakeSelected[key] = list[0] || '';
      });
    }
    function selectIntakeCat(cat) {
      intakeCat = cat;
      ['iphone', 'accessory', 'other'].forEach(c => {
        $('icat-' + c).className = `py-2 rounded-lg cursor-pointer ${c === cat ? 'bg-white text-zinc-900 shadow-sm' : 'text-zinc-500 hover:text-zinc-800'}`;
      });
      $('intake-iphone-fields').classList.toggle('hidden', cat !== 'iphone');
      $('intake-imei-block').classList.toggle('hidden', cat !== 'iphone');
      $('intake-other-fields').classList.toggle('hidden', cat === 'iphone');
      if (cat !== 'iphone') fillTitleSuggest();
      renderIntakeBuilder();
    }
    function setIntakeCond(cond) {
      intakeCond = cond;
      $('icond-new').className = `px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${cond === 'new' ? 'bg-emerald-600 text-white shadow-sm' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'}`;
      $('icond-used').className = `px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${cond === 'used' ? 'bg-amber-500 text-white shadow-sm' : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200'}`;
      const w = $('intake-battery-wrap');
      w.classList.toggle('hidden', cond === 'new');
      w.classList.toggle('flex', cond !== 'new');
      updateIntakePreviewCard();
    }
    function toggleIntakeEditMode() {
      if (!intakeEditMode) {
        intakeEditSnapshot = JSON.stringify({ intakeModels: db.intakeModels, intakeGroupLabels: db.intakeGroupLabels, modelProfiles: db.modelProfiles, customIntakeFields: db.customIntakeFields });
        intakeEditMode = true;
      } else {
        intakeEditMode = false;
        intakeEditSnapshot = null;
        persist();
        notify('Варианты сохранены');
      }
      updateIntakeEditButtons();
      renderIntakeBuilder();
    }
    function updateIntakeEditButtons() {
      const btn = $('btn-toggle-intake-edit');
      btn.className = intakeEditMode
        ? 'px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold cursor-pointer'
        : 'px-2.5 py-1.5 rounded-lg border border-zinc-300 hover:bg-zinc-50 text-[11px] font-semibold cursor-pointer';
      btn.textContent = intakeEditMode ? '✓ Готово' : 'Настроить варианты';
      $('btn-cancel-intake-edit').classList.toggle('hidden', !intakeEditMode);
    }
    function requestCancelIntakeEdit() {
      openDiscardConfirm('Отменить изменения в моделях, модификациях и полях приёмки?', () => {
        if (intakeEditSnapshot) {
          const p = JSON.parse(intakeEditSnapshot);
          db.intakeModels = p.intakeModels; db.intakeGroupLabels = p.intakeGroupLabels; db.modelProfiles = p.modelProfiles; db.customIntakeFields = p.customIntakeFields;
          syncSelectionWithModelProfile();
          persist();
        }
        intakeEditMode = false;
        intakeEditSnapshot = null;
        updateIntakeEditButtons();
        renderIntakeBuilder();
        notify('Изменения отменены');
      });
    }

    function renderIntakeBuilder() {
      syncSelectionWithModelProfile();
      const container = $('dynamic-iphone-groups');
      container.innerHTML = '';
      const currentModel = intakeSelected.models || '';
      const prof = getActiveModelProfile();
      const groups = [
        { key: 'models', label: db.intakeGroupLabels.models || 'Модель', items: db.intakeModels, scoped: false },
        { key: 'tiers', label: db.intakeGroupLabels.tiers || 'Модификация', items: prof.tiers, scoped: true },
        { key: 'storages', label: db.intakeGroupLabels.storages || 'Память', items: prof.storages, scoped: true },
        { key: 'colors', label: db.intakeGroupLabels.colors || 'Цвет', items: prof.colors, scoped: true },
        { key: 'simTypes', label: db.intakeGroupLabels.simTypes || 'SIM', items: prof.simTypes, scoped: true }
      ];
      groups.forEach(grp => {
        const block = document.createElement('div');
        block.className = 'space-y-1.5';
        const actions = intakeEditMode
          ? `<div class="flex items-center gap-1.5">
               <button type="button" onclick="renameIntakeGroup('${grp.key}')" class="text-[11px] px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-semibold cursor-pointer">Переименовать</button>
               <button type="button" onclick="addOptionToGroup('${grp.key}')" class="text-[11px] px-2 py-0.5 rounded-md bg-blue-600 text-white font-semibold cursor-pointer">+ Вариант</button></div>`
          : `<button type="button" onclick="addOptionToGroup('${grp.key}')" title="Добавить вариант${grp.scoped ? ' для ' + escH(currentModel) : ''}" class="w-6 h-6 text-xs font-bold rounded-md bg-zinc-100 hover:bg-zinc-200 text-zinc-600 cursor-pointer">+</button>`;
        block.innerHTML = `
          <div class="flex items-center justify-between">
            <span class="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">${escH(grp.label)}${grp.scoped ? ` <span class="normal-case tracking-normal font-normal text-zinc-400">• ${escH(currentModel)}</span>` : ''}</span>
            ${actions}
          </div>
          <div class="flex flex-wrap gap-1.5"></div>`;
        const chipsBox = block.lastElementChild;
        (grp.items || []).forEach((val, iIdx) => {
          const wrap = document.createElement('div');
          wrap.className = 'inline-flex items-center';
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.textContent = val;
          btn.className = `chip px-3 py-1.5 rounded-xl text-xs font-medium border ${intakeSelected[grp.key] === val ? 'active' : 'bg-white border-zinc-200 text-zinc-700 hover:border-blue-300'} cursor-pointer`;
          btn.onclick = () => {
            intakeSelected[grp.key] = val;
            if (grp.key === 'models') syncSelectionWithModelProfile();
            renderIntakeBuilder();
          };
          wrap.appendChild(btn);
          if (intakeEditMode) {
            const del = document.createElement('button');
            del.type = 'button';
            del.textContent = '×';
            del.title = 'Удалить вариант';
            del.className = 'ml-0.5 px-1.5 py-0.5 text-sm font-bold text-rose-600 hover:bg-rose-50 rounded cursor-pointer';
            del.onclick = () => {
              if (grp.key === 'models') {
                if (db.intakeModels.length <= 1) return notify('Должна остаться хотя бы одна модель', true);
                db.intakeModels.splice(iIdx, 1);
              } else {
                prof[grp.key].splice(iIdx, 1);
              }
              syncSelectionWithModelProfile();
              renderIntakeBuilder();
            };
            wrap.appendChild(del);
          }
          chipsBox.appendChild(wrap);
        });
        container.appendChild(block);
      });

      const customBox = $('custom-intake-fields-box');
      const prevVals = {};
      customBox.querySelectorAll('input[data-cf]').forEach(i => prevVals[i.dataset.cf] = i.value);
      customBox.innerHTML = db.customIntakeFields.map((cf, idx) => `
        <div class="space-y-1">
          <div class="flex items-center justify-between">
            <label class="text-[11px] font-semibold text-zinc-500">${escH(cf.label)}</label>
            ${intakeEditMode ? `<button type="button" onclick="removeCustomIntakeField(${idx})" class="text-[11px] text-rose-600 hover:underline cursor-pointer">Удалить поле</button>` : ''}
          </div>
          <input data-cf="${cf.id}" id="custom-val-${cf.id}" type="text" value="${escH(prevVals[cf.id] || '')}" oninput="updateIntakePreviewCard()" placeholder="${escH(cf.placeholder || 'Значение…')}" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl bg-white" />
        </div>`).join('');
      showLastPriceHint();
      updateIntakePreviewCard();
    }
    function addOptionToGroup(key) {
      const currentModel = intakeSelected.models || '';
      const baseLabel = db.intakeGroupLabels[key] || key;
      const val = prompt(key === 'models' ? `Новая модель в «${baseLabel}»:` : `Новый вариант «${baseLabel}» для ${currentModel}:`);
      if (!val || !val.trim()) return;
      const clean = val.trim();
      if (key === 'models') {
        if (db.intakeModels.includes(clean)) return notify('Такая модель уже есть', true);
        db.intakeModels.push(clean);
        db.modelProfiles[clean] = { tiers: ['Обычный', 'Pro', 'Pro Max'], storages: ['256GB', '512GB', '1TB'], colors: ['Black', 'White'], simTypes: ['SIM + eSIM', 'Dual eSIM'] };
        intakeSelected.models = clean;
        logEvent('stock', 'Добавлена модель', `«${clean}» добавлена в конструктор приёмки`);
      } else {
        const prof = getActiveModelProfile();
        if (prof[key].includes(clean)) return notify('Такой вариант уже есть', true);
        prof[key].push(clean);
        intakeSelected[key] = clean;
        logEvent('stock', 'Настройка конструктора', `Для ${currentModel} добавлен вариант «${clean}» (${baseLabel})`);
      }
      syncSelectionWithModelProfile();
      renderIntakeBuilder();
    }
    function renameIntakeGroup(key) {
      const val = prompt('Новое название блока:', db.intakeGroupLabels[key] || key);
      if (!val || !val.trim()) return;
      db.intakeGroupLabels[key] = val.trim();
      renderIntakeBuilder();
    }
    function addCustomIntakeBlock() {
      const label = prompt('Название нового поля (например: Комплектация, Страна, Регион):');
      if (!label || !label.trim()) return;
      db.customIntakeFields.push({ id: uid('cf'), label: label.trim(), placeholder: 'Укажите ' + label.trim().toLowerCase() });
      logEvent('stock', 'Добавлено поле приёмки', `«${label.trim()}»`);
      renderIntakeBuilder();
    }
    function removeCustomIntakeField(idx) {
      db.customIntakeFields.splice(idx, 1);
      renderIntakeBuilder();
    }

    /* ---------- Цены ---------- */
    function onIntakePriceInput() { updateMarginInfo(); updateIntakePreviewCard(); }
    function applyMarkup(pct) {
      const cost = Number($('intake-cost').value) || 0;
      if (!cost) return notify('Сначала укажите закупочную цену', true);
      const raw = cost * (1 + pct / 100);
      $('intake-retail').value = Math.ceil(raw / 1000) * 1000;
      onIntakePriceInput();
    }
    function updateMarginInfo() {
      const cost = Number($('intake-cost').value) || 0, retail = Number($('intake-retail').value) || 0;
      const el = $('intake-margin-info');
      if (!cost || !retail) { el.textContent = ''; return; }
      const p = retail - cost, pct = cost ? (p / cost * 100) : 0;
      el.className = `ml-auto text-[11px] font-semibold ${p < 0 ? 'text-rose-600' : p === 0 ? 'text-amber-600' : 'text-emerald-700'}`;
      el.textContent = `${p >= 0 ? '+' : ''}${fmt(p)} (${pct.toFixed(1)}%) с 1 шт.`;
    }
    function findLastPrice(title, cond) {
      const cands = db.stock.filter(x => x.title === title && (!cond || x.cond === cond)).sort((a, b) => (b.ts || 0) - (a.ts || 0));
      return cands[0] || null;
    }
    function showLastPriceHint() {
      const el = $('intake-last-price');
      const obj = buildCurrentLine();
      const last = obj.title ? findLastPrice(obj.title, obj.cat === 'iphone' ? obj.cond : null) : null;
      if (!last) { el.classList.add('hidden'); return; }
      el.classList.remove('hidden');
      el.innerHTML = `Прошлая приёмка этой позиции: закуп <b class="text-zinc-800">${fmt(last.cost)}</b>, продажа <b class="text-zinc-800">${fmt(last.retail)}</b> • <button onclick="useLastPrice()" class="text-blue-700 font-semibold hover:underline cursor-pointer">подставить</button>`;
    }
    function useLastPrice() {
      const obj = buildCurrentLine();
      const last = findLastPrice(obj.title, obj.cat === 'iphone' ? obj.cond : null);
      if (!last) return;
      $('intake-cost').value = last.cost || '';
      $('intake-retail').value = last.retail || '';
      onIntakePriceInput();
    }

    /* ---------- Аксессуары: поиск по штрихкоду и названию ---------- */
    function fillTitleSuggest() {
      const titles = [...new Set(db.stock.filter(x => x.cat === intakeCat).map(x => x.title))].slice(0, 200);
      $('intake-title-suggest').innerHTML = titles.map(t => `<option value="${escH(t)}"></option>`).join('');
    }
    function autofillFromStock(item) {
      if (!item) return;
      if (!$('intake-simple-title').value.trim()) $('intake-simple-title').value = item.title;
      if (!$('intake-simple-barcode').value.trim() && item.imei && item.imei !== '—') $('intake-simple-barcode').value = item.imei;
      if (!$('intake-cost').value) $('intake-cost').value = item.cost || '';
      if (!$('intake-retail').value) $('intake-retail').value = item.retail || '';
      $('intake-allow-gift').checked = item.allowGift !== false;
      onIntakePriceInput();
    }
    function onSimpleTitleInput() {
      const t = $('intake-simple-title').value.trim();
      const hit = t && db.stock.find(x => x.cat === intakeCat && x.title === t);
      if (hit) autofillFromStock(hit);
      showLastPriceHint();
      updateIntakePreviewCard();
    }
    function onSimpleBarcodeInput() {
      const b = $('intake-simple-barcode').value.trim();
      const hit = b.length >= 6 && db.stock.find(x => x.cat !== 'iphone' && x.imei === b);
      if (hit) { autofillFromStock(hit); notify('Товар найден по штрихкоду: ' + hit.title); }
      updateIntakePreviewCard();
    }
    function stepSimpleQty(d) {
      const i = $('intake-simple-qty');
      i.value = Math.max(1, (Number(i.value) || 1) + d);
      updateIntakePreviewCard();
    }

    /* ---------- Фото ---------- */
    async function handleIntakePhotoFile(e) {
      const file = e.target.files[0];
      if (!file) return;
      try {
        intakePhotoData = await compressImage(file);
        renderPhotoThumb();
        updateIntakePreviewCard();
      } catch (err) { notify('Не удалось прочитать фото', true); }
      e.target.value = '';
    }
    function clearIntakePhoto() { intakePhotoData = ''; renderPhotoThumb(); updateIntakePreviewCard(); }
    function renderPhotoThumb() {
      const t = $('intake-photo-thumb');
      t.innerHTML = intakePhotoData ? `<img src="${intakePhotoData}" class="w-full h-full object-cover" />` : '<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/></svg>';
      $('intake-photo-clear').classList.toggle('hidden', !intakePhotoData);
    }

    /* ---------- Сканер IMEI ---------- */
    function onImeiInput(el) {
      const clean = el.value.replace(/\D/g, '').slice(0, 15);
      el.value = clean;
      const badge = $('intake-imei-len');
      badge.textContent = `${clean.length} / 15`;
      badge.className = `text-[11px] font-mono ${clean.length === 15 ? (luhnOk(clean) ? 'text-emerald-300' : 'text-amber-300') : 'text-blue-200'}`;
      if (clean.length === 15) addScannedImei();
    }
    function imeiHint(html, tone) {
      const h = $('intake-imei-hint');
      h.className = `text-[11px] mt-2 ${tone === 'err' ? 'text-rose-300' : tone === 'ok' ? 'text-emerald-300' : tone === 'warn' ? 'text-amber-300' : 'text-blue-200/80'}`;
      h.innerHTML = html;
    }
    function imeiInUse(imei) {
      if (scannedUnits.some(u => u.imei === imei || u.imei2 === imei)) return 'уже в списке сканирования';
      const d = getActiveDraft(false);
      if (d && d.lines.some(l => (l.units || []).some(u => u.imei === imei || u.imei2 === imei))) return 'уже есть в этой накладной';
      const st = db.stock.find(x => x.qty > 0 && (x.imei === imei || x.imei2 === imei));
      if (st) return `уже на складе: ${st.title}`;
      return '';
    }
    function addScannedImei(force) {
      const inp = $('intake-imei');
      const imei = force ? pendingBadImei : inp.value.replace(/\D/g, '');
      if (!imei) return;
      if (imei.length !== 15) { beep(false); return imeiHint(`Нужно 15 цифр (сейчас ${imei.length})`, 'err'); }
      const used = imeiInUse(imei);
      if (used) { beep(false); inp.select(); return imeiHint(`IMEI ${imei} — ${escH(used)}`, 'err'); }
      if (!force && !luhnOk(imei)) {
        beep(false);
        pendingBadImei = imei;
        return imeiHint(`Контрольная цифра не сходится — возможно, сканер считал неверно. Пересканируйте или <button onclick="addScannedImei(true)" class="underline font-semibold cursor-pointer">добавить всё равно</button>`, 'warn');
      }
      pendingBadImei = null;
      const soldBefore = db.sales.find(s => s.items.some(i => i.imei === imei));
      scannedUnits.push({ imei, imei2: '', serial: '', open: false });
      inp.value = '';
      $('intake-imei-len').textContent = '0 / 15';
      beep(true);
      imeiHint(soldBefore ? `✓ Добавлен. Внимание: этот IMEI уже продавался (чек ${escH(soldBefore.num || soldBefore.id)}).` : `✓ ${imei} добавлен. Сканируйте следующий.`, soldBefore ? 'warn' : 'ok');
      renderScannedList();
      inp.focus();
    }
    function renderScannedList() {
      const box = $('intake-imei-list');
      $('intake-imei-count').textContent = scannedUnits.length;
      $('btn-clear-imeis').classList.toggle('hidden', !scannedUnits.length);
      $('btn-add-line').textContent = intakeCat === 'iphone' ? `+ Добавить в накладную${scannedUnits.length ? ` (${scannedUnits.length} шт.)` : ''}` : '+ Добавить в накладную';
      box.innerHTML = scannedUnits.map((u, i) => `
        <div class="imei-chip rounded-xl border border-zinc-200 bg-white">
          <div class="flex items-center gap-2 px-3 py-2">
            <span class="w-6 h-6 rounded-lg bg-zinc-100 text-[11px] font-bold text-zinc-600 flex items-center justify-center shrink-0">${i + 1}</span>
            <span class="font-mono text-[13px] font-semibold text-zinc-900 flex-1 truncate">${u.imei}</span>
            ${luhnOk(u.imei) ? '<span class="text-[10px] px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">OK</span>' : '<span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700 font-semibold">проверить</span>'}
            <button onclick="toggleUnitExtra(${i})" class="text-[11px] px-2 py-1 rounded-lg hover:bg-zinc-100 text-zinc-600 font-semibold cursor-pointer">${u.imei2 || u.serial ? '✎ доп.' : '+ IMEI2 / S/N'}</button>
            <button onclick="removeScannedUnit(${i})" class="w-7 h-7 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer" aria-label="Удалить">✕</button>
          </div>
          ${u.open ? `<div class="grid grid-cols-2 gap-2 px-3 pb-2.5">
            <input value="${escH(u.imei2)}" oninput="this.value=this.value.replace(/\\D/g,'').slice(0,15); scannedUnits[${i}].imei2=this.value" placeholder="IMEI 2" inputmode="numeric" class="px-2.5 py-1.5 text-xs font-mono border border-zinc-300 rounded-lg" />
            <input value="${escH(u.serial)}" oninput="scannedUnits[${i}].serial=this.value.toUpperCase()" placeholder="Серийный номер" class="px-2.5 py-1.5 text-xs font-mono uppercase border border-zinc-300 rounded-lg" />
          </div>` : ''}
        </div>`).join('');
    }
    function toggleUnitExtra(i) { scannedUnits[i].open = !scannedUnits[i].open; renderScannedList(); }
    function removeScannedUnit(i) { scannedUnits.splice(i, 1); renderScannedList(); }
    function clearScannedImeis() {
      if (scannedUnits.length > 1 && !confirm(`Очистить список из ${scannedUnits.length} IMEI?`)) return;
      scannedUnits = [];
      renderScannedList();
    }

    /* ---------- Сборка строки ---------- */
    function buildCurrentLine() {
      const cost = Math.max(0, Number($('intake-cost').value) || 0);
      const retail = Math.max(0, Number($('intake-retail').value) || 0);
      const customExtras = db.customIntakeFields.map(cf => {
        const v = ($('custom-val-' + cf.id) || {}).value;
        return v && v.trim() ? `${cf.label}: ${v.trim()}` : '';
      }).filter(Boolean);
      if (intakeCat === 'iphone') {
        const m = intakeSelected.models || 'iPhone';
        const t = intakeSelected.tiers && intakeSelected.tiers !== 'Обычный' ? ` ${intakeSelected.tiers}` : '';
        const st = intakeSelected.storages ? ` ${intakeSelected.storages}` : '';
        const col = intakeSelected.colors ? ` ${intakeSelected.colors}` : '';
        const bat = Math.min(100, Math.max(1, Number($('intake-battery').value) || 0));
        const condStr = intakeCond === 'new' ? 'Новый' : `Б/У, АКБ ${bat}%`;
        return {
          cat: 'iphone', title: `${m}${t}${st}${col}`.trim(),
          meta: [intakeSelected.simTypes, condStr, ...customExtras].filter(Boolean).join(' • '),
          cond: intakeCond, color: intakeSelected.colors || '', battery: intakeCond === 'used' ? bat : 100,
          sim: intakeSelected.simTypes || '', cost, retail, allowGift: false, photo: intakePhotoData
        };
      }
      return {
        cat: intakeCat, title: ($('intake-simple-title').value || '').trim(),
        meta: [intakeCat === 'accessory' ? 'Аксессуар' : 'Устройство', ...customExtras].join(' • '),
        cond: intakeCat === 'accessory' ? 'acc' : 'new', color: '', battery: 100,
        barcode: ($('intake-simple-barcode').value || '').trim(),
        qty: Math.max(1, Math.floor(Number($('intake-simple-qty').value) || 1)),
        cost, retail, allowGift: intakeCat === 'accessory' ? $('intake-allow-gift').checked : false, photo: intakePhotoData
      };
    }

    function updateIntakePreviewCard() {
      const box = $('intake-preview-card');
      if (!box) return;
      const o = buildCurrentLine();
      const n = o.cat === 'iphone' ? scannedUnits.length : o.qty;
      const [g1, g2] = colorToGradient(o);
      const visual = o.photo
        ? `<img src="${o.photo}" class="w-16 h-16 rounded-2xl object-cover border border-zinc-200 shrink-0" />`
        : `<div class="w-16 h-16 rounded-2xl shrink-0 flex items-center justify-center" style="background: radial-gradient(circle at 50% 0%, ${g2}44, #0b1838)"><div style="width:22px;height:42px;border-radius:7px;background:linear-gradient(150deg, ${g1}, ${g2});box-shadow:inset 0 0 0 1px rgba(255,255,255,.3)"></div></div>`;
      box.innerHTML = `
        <div class="flex items-start gap-3">
          ${visual}
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-1.5 mb-1">
              <span class="px-2 py-0.5 rounded-full text-[10px] font-semibold ${o.cond === 'used' ? 'bg-amber-50 text-amber-700' : o.cat === 'iphone' ? 'bg-emerald-50 text-emerald-700' : 'bg-zinc-100 text-zinc-600'}">${o.cat === 'iphone' ? (o.cond === 'new' ? 'Новый • 12 мес.' : 'Б/У • 3 мес.') : o.cat === 'accessory' ? 'Аксессуар' : 'Устройство'}</span>
            </div>
            <div class="font-bold text-sm text-zinc-900 leading-snug">${escH(o.title || 'Название товара')}</div>
            <div class="text-zinc-500 text-[11px] mt-0.5">${escH(o.meta)}</div>
          </div>
        </div>
        <div class="mt-3 pt-3 border-t border-zinc-100 grid grid-cols-3 gap-2 text-center">
          <div><div class="text-[10px] text-zinc-400 uppercase">Кол-во</div><div class="font-bold text-zinc-900 num">${n} шт.</div></div>
          <div><div class="text-[10px] text-zinc-400 uppercase">Закуп</div><div class="font-bold text-zinc-700 num">${fmt(o.cost)}</div></div>
          <div><div class="text-[10px] text-zinc-400 uppercase">Витрина</div><div class="font-extrabold text-blue-700 num">${fmt(o.retail)}</div></div>
        </div>`;
      $('btn-add-line').textContent = o.cat === 'iphone' ? `+ Добавить в накладную${scannedUnits.length ? ` (${scannedUnits.length} шт.)` : ''}` : `+ Добавить в накладную (${o.qty} шт.)`;
    }

    function addLineToDoc() {
      if (intakeCat === 'iphone') {
        const pending = $('intake-imei').value.replace(/\D/g, '');
        if (pending.length === 15) addScannedImei();
      }
      const o = buildCurrentLine();
      if (o.cat !== 'iphone' && !o.title) { $('intake-simple-title').focus(); return notify('Введите название товара', true); }
      if (o.retail <= 0) { $('intake-retail').focus(); return notify('Укажите цену продажи', true); }
      if (o.cost > 0 && o.retail < o.cost && !confirm(`Цена продажи (${fmt(o.retail)}) ниже закупа (${fmt(o.cost)}). Продолжить?`)) return;
      if (o.cost <= 0 && !confirm('Закупочная цена не указана (0 ₸). Прибыль по этому товару будет считаться неверно. Продолжить?')) return;
      if (o.cat === 'iphone' && !scannedUnits.length) { $('intake-imei').focus(); return notify('Отсканируйте хотя бы один IMEI', true); }

      const d = getActiveDraft(true);
      if (!d.supplierId) d.supplierId = $('doc-supplier').value;
      const same = d.lines.find(l => l.cat === o.cat && l.title === o.title && l.cond === o.cond && l.cost === o.cost && l.retail === o.retail && (l.battery || 100) === (o.battery || 100) && (l.barcode || '') === (o.barcode || '') && (l.meta === o.meta));
      if (o.cat === 'iphone') {
        const units = scannedUnits.map(u => ({ imei: u.imei, imei2: u.imei2 || '', serial: (u.serial || '').toUpperCase() }));
        if (same) { same.units.push(...units); if (o.photo && !same.photo) same.photo = o.photo; }
        else d.lines.push({ id: uid('ln'), ...o, units });
        scannedUnits = [];
        renderScannedList();
        imeiHint('Строка добавлена. Можно сканировать следующую модель.', 'ok');
      } else {
        if (same) same.qty += o.qty;
        else d.lines.push({ id: uid('ln'), ...o });
        $('intake-simple-title').value = '';
        $('intake-simple-barcode').value = '';
        $('intake-simple-qty').value = 1;
        $('intake-cost').value = '';
        $('intake-retail').value = '';
        updateMarginInfo();
      }
      intakePhotoData = '';
      renderPhotoThumb();
      $('intake-doc-badge').textContent = d.num;
      saveDraftSilently();
      renderDocLines();
      updateIntakePreviewCard();
      notify(`Добавлено в ${d.num}: ${o.title}`);
      if (window.innerWidth < 1280) $('doc-lines').scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    /* ---------- Строки накладной ---------- */
    function renderDocLines() {
      const d = getActiveDraft(false);
      const box = $('doc-lines');
      if (!d || !d.lines.length) {
        box.innerHTML = `<div class="py-8 text-center">
          <div class="w-12 h-12 mx-auto rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center mb-2">${icon('intake', 'w-6 h-6')}</div>
          <div class="text-xs font-semibold text-zinc-700">Накладная пока пустая</div>
          <div class="text-[11px] text-zinc-400 mt-0.5">Выберите модель, отсканируйте IMEI и нажмите «Добавить»</div></div>`;
        renderDocTotals();
        return;
      }
      box.innerHTML = d.lines.map((l, idx) => {
        const n = lineUnits(l);
        const open = openDocLines.has(l.id);
        return `
        <div class="rounded-2xl border border-zinc-200 bg-white overflow-hidden">
          <div class="p-3 flex items-start gap-2.5">
            <span class="w-6 h-6 rounded-lg bg-blue-50 text-blue-700 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">${idx + 1}</span>
            <div class="min-w-0 flex-1">
              <div class="text-[13px] font-bold text-zinc-900 leading-snug">${escH(l.title)}</div>
              <div class="text-[11px] text-zinc-500">${escH(l.meta)}${l.barcode ? ' • ' + escH(l.barcode) : ''}</div>
              <div class="mt-2 grid grid-cols-3 gap-1.5 text-[11px]">
                <label class="text-zinc-400">Закуп<input type="number" value="${l.cost}" onchange="updateDocLine('${l.id}','cost',this.value)" class="mt-0.5 w-full px-2 py-1 text-xs font-semibold text-zinc-900 border border-zinc-200 rounded-lg num" /></label>
                <label class="text-zinc-400">Продажа<input type="number" value="${l.retail}" onchange="updateDocLine('${l.id}','retail',this.value)" class="mt-0.5 w-full px-2 py-1 text-xs font-semibold text-zinc-900 border border-zinc-200 rounded-lg num" /></label>
                ${l.cat === 'iphone'
                  ? `<div class="text-zinc-400">Кол-во<div class="mt-0.5 px-2 py-1 text-xs font-bold text-zinc-900 bg-zinc-50 border border-zinc-200 rounded-lg num">${n} шт.</div></div>`
                  : `<label class="text-zinc-400">Кол-во<input type="number" min="1" value="${l.qty}" onchange="updateDocLine('${l.id}','qty',this.value)" class="mt-0.5 w-full px-2 py-1 text-xs font-bold text-zinc-900 border border-zinc-200 rounded-lg num" /></label>`}
              </div>
              <div class="mt-1.5 flex items-center justify-between text-[11px]">
                <span class="text-zinc-500">Сумма: <b class="text-zinc-900 num">${fmt(n * l.cost)}</b></span>
                <span class="${l.retail - l.cost >= 0 ? 'text-emerald-700' : 'text-rose-600'} font-semibold num">${l.retail - l.cost >= 0 ? '+' : ''}${fmt((l.retail - l.cost) * n)}</span>
              </div>
            </div>
            <button onclick="removeDocLine('${l.id}')" class="w-7 h-7 rounded-lg hover:bg-rose-50 text-rose-600 shrink-0 cursor-pointer" title="Удалить строку">✕</button>
          </div>
          ${l.cat === 'iphone' ? `
            <button onclick="toggleDocLine('${l.id}')" class="w-full px-3 py-1.5 bg-zinc-50 border-t border-zinc-100 text-[11px] font-semibold text-zinc-600 hover:bg-zinc-100 text-left cursor-pointer">${open ? '▾ Скрыть IMEI' : `▸ Показать IMEI (${n})`}</button>
            ${open ? `<div class="px-3 py-2 space-y-1 bg-zinc-50/60">${l.units.map((u, ui) => `
              <div class="flex items-center gap-2 text-[11px]">
                <span class="font-mono font-semibold text-zinc-800 flex-1 truncate">${u.imei}${u.imei2 ? ` <span class="text-zinc-400">/ ${u.imei2}</span>` : ''}${u.serial ? ` <span class="text-zinc-400">• ${escH(u.serial)}</span>` : ''}</span>
                <button onclick="removeDocUnit('${l.id}', ${ui})" class="text-rose-600 hover:underline cursor-pointer">убрать</button>
              </div>`).join('')}</div>` : ''}` : ''}
        </div>`;
      }).join('');
      renderDocTotals();
    }
    function toggleDocLine(id) { openDocLines.has(id) ? openDocLines.delete(id) : openDocLines.add(id); renderDocLines(); }
    function updateDocLine(id, field, val) {
      const d = getActiveDraft(false); if (!d) return;
      const l = d.lines.find(x => x.id === id); if (!l) return;
      l[field] = field === 'qty' ? Math.max(1, Math.floor(Number(val) || 1)) : Math.max(0, Number(val) || 0);
      saveDraftSilently();
      renderDocLines();
    }
    function removeDocLine(id) {
      const d = getActiveDraft(false); if (!d) return;
      const l = d.lines.find(x => x.id === id);
      if (!l || !confirm(`Удалить строку «${l.title}» (${lineUnits(l)} шт.) из накладной?`)) return;
      d.lines = d.lines.filter(x => x.id !== id);
      saveDraftSilently();
      renderDocLines();
    }
    function removeDocUnit(lineId, ui) {
      const d = getActiveDraft(false); if (!d) return;
      const l = d.lines.find(x => x.id === lineId); if (!l) return;
      l.units.splice(ui, 1);
      if (!l.units.length) d.lines = d.lines.filter(x => x.id !== lineId);
      saveDraftSilently();
      renderDocLines();
    }
    function renderDocTotals() {
      const d = getActiveDraft(false);
      const t = d ? docTotals(d) : { units: 0, cost: 0, retail: 0, profit: 0, lines: 0 };
      const paid = Math.max(0, Number($('doc-paid').value) || 0);
      const debt = Math.max(0, t.cost - paid);
      const pct = t.cost ? (t.profit / t.cost * 100) : 0;
      $('doc-totals').innerHTML = `
        <div class="flex justify-between text-zinc-500"><span>Строк / единиц</span><b class="text-zinc-900 num">${t.lines} / ${t.units} шт.</b></div>
        <div class="flex justify-between text-zinc-500"><span>Сумма продажи (план)</span><b class="text-zinc-900 num">${fmt(t.retail)}</b></div>
        <div class="flex justify-between text-zinc-500"><span>Ожидаемая прибыль</span><b class="${t.profit >= 0 ? 'text-emerald-700' : 'text-rose-600'} num">${fmt(t.profit)} (${pct.toFixed(1)}%)</b></div>
        <div class="flex justify-between items-end pt-2 border-t border-zinc-100"><span class="text-zinc-700 font-semibold">Итого к оплате поставщику</span><b class="text-lg font-extrabold text-zinc-900 num">${fmt(t.cost)}</b></div>
        ${t.cost ? `<div class="flex justify-between text-[11px]"><span class="text-zinc-500">Останется долг</span><b class="${debt > 0 ? 'text-rose-600' : 'text-emerald-700'} num">${debt > 0 ? fmt(debt) : 'нет'}</b></div>` : ''}`;
      $('doc-status-chip').textContent = d && d.lines.length ? 'Черновик • ' + d.num : 'Черновик';
      $('btn-post-doc').disabled = !t.units;
    }
    function setDocPaid(mode) {
      const d = getActiveDraft(false);
      const t = d ? docTotals(d) : { cost: 0 };
      $('doc-paid').value = mode === 'full' ? (t.cost || '') : '';
      onDocHeaderChange();
      renderDocTotals();
    }
    function saveDocDraft(explicit) {
      const d = getActiveDraft(true);
      onDocHeaderChange();
      saveDraftSilently();
      if (explicit) notify(`Черновик ${d.num} сохранён. Его можно продолжить из «Журнала».`);
    }
    function requestClearDoc() {
      const d = getActiveDraft(false);
      if (!d) { fillDocHeader(); return; }
      const doClear = () => {
        db.docs = db.docs.filter(x => x.id !== d.id);
        db.activeDraftId = null;
        scannedUnits = [];
        persist();
        fillDocHeader();
        renderScannedList();
        renderDocLines();
        updateNavBadges();
        notify('Черновик удалён');
      };
      if (!d.lines.length) return doClear();
      openDiscardConfirm(`Удалить черновик ${d.num} со всеми строками (${docTotals(d).units} шт.)?`, doClear);
    }

    /* ---------- Проведение ---------- */
    function makeStockItem(l, extra, docRef) {
      return {
        id: uid('s'), cat: l.cat, title: l.title, meta: l.meta, cond: l.cond, color: l.color || '', battery: l.battery || 100,
        imei: '—', imei2: '', serial: '', qty: 1, cost: Number(l.cost) || 0, retail: Number(l.retail) || 0,
        allowGift: !!l.allowGift, photo: l.photo || '', addedAt: nowStr(), addedBy: sessionUser ? sessionUser.name : '',
        ts: Date.now(), docId: docRef.id, docNum: docRef.num, supplierId: docRef.supplierId || '', ...extra
      };
    }
    function postDocObject(d) {
      // Возвращает текст ошибки или '' при успехе. Создаёт складские позиции.
      for (const l of d.lines) {
        if (l.cat === 'iphone') {
          for (const u of l.units) {
            const st = db.stock.find(x => x.qty > 0 && (x.imei === u.imei || x.imei2 === u.imei));
            if (st) return `IMEI ${u.imei} уже числится на складе (${st.title})`;
          }
        }
      }
      d.lines.forEach(l => {
        if (l.cat === 'iphone') {
          l.units.forEach(u => {
            const item = makeStockItem(l, { imei: u.imei, imei2: u.imei2 || '', serial: u.serial || '', qty: 1 }, d);
            db.stock.unshift(item);
            u.stockId = item.id;
          });
        } else {
          const code = l.barcode || '';
          const ex = db.stock.find(x => x.cat === l.cat && x.title === l.title && (x.imei || '—') === (code || '—') && x.qty > 0 && !x.defect);
          if (ex) {
            l.mergedInto = ex.id;
            l.prevCost = ex.cost; l.prevRetail = ex.retail; l.prevQty = ex.qty;
            const totalQty = ex.qty + l.qty;
            ex.cost = Math.round((ex.qty * (ex.cost || 0) + l.qty * l.cost) / totalQty); // средняя себестоимость, как в 1С
            ex.qty = totalQty;
            ex.retail = l.retail;
            ex.ts = Date.now();
            if (l.photo && !ex.photo) ex.photo = l.photo;
            l.stockId = ex.id;
          } else {
            const item = makeStockItem(l, { imei: code || '—', qty: l.qty }, d);
            db.stock.unshift(item);
            l.stockId = item.id;
          }
        }
      });
      d.status = 'posted';
      d.postedAt = nowStr();
      d.postedIso = todayIso();
      d.postedBy = sessionUser ? sessionUser.name : '';
      return '';
    }
    function postDoc() {
      const d = getActiveDraft(false);
      if (!d || !d.lines.length) return notify('Накладная пустая', true);
      onDocHeaderChange();
      if (!d.supplierId) { $('doc-supplier').focus(); return notify('Выберите поставщика (или «Без поставщика»)', true); }
      const t = docTotals(d);
      if (d.paid > t.cost) return notify('Оплата больше суммы накладной', true);
      const err = postDocObject(d);
      if (err) return notify(err, true);
      if (d.paid > 0 && d.supplierId !== NO_SUPPLIER) {
        db.supplierPayments.unshift({ id: uid('pay'), num: nextNum('pay', 'ОП-'), supplierId: d.supplierId, amount: d.paid, method: d.paidMethod, date: d.date || todayIso(), comment: `Оплата при приёмке ${d.num}`, docId: d.id, by: sessionUser.name, createdAt: nowStr(), status: 'ok' });
      }
      db.activeDraftId = null;
      logEvent('stock', `Проведена накладная ${d.num}`, `Поставщик: ${supplierName(d.supplierId)}, ${t.units} шт. на ${fmt(t.cost)}, оплачено ${fmt(d.paid)}${d.extNumber ? ', вх. № ' + d.extNumber : ''}. ` + d.lines.map(l => `${l.title} ×${lineUnits(l)}${l.cat === 'iphone' ? ' [' + l.units.map(u => u.imei).join(', ') + ']' : ''}`).join('; '));
      scannedUnits = [];
      fillDocHeader();
      renderScannedList();
      renderDocLines();
      updateNavBadges();
      notify(`${d.num} проведена: +${t.units} шт. на склад`);
      openGenModal(`${modalHead('Накладная проведена', `${escH(d.num)} • ${escH(supplierName(d.supplierId))}`)}
        <div class="p-5 space-y-4">
          <div class="flex items-center gap-3 p-4 rounded-2xl bg-emerald-50 border border-emerald-200">
            <div class="w-11 h-11 rounded-2xl bg-emerald-600 text-white flex items-center justify-center text-xl shrink-0">✓</div>
            <div class="text-sm"><b class="text-emerald-900">${t.units} шт. на ${fmt(t.cost)}</b><div class="text-xs text-emerald-800">уже на складе, в кассе и на витрине${d.paid < t.cost && d.supplierId !== NO_SUPPLIER ? ` • долг поставщику +${fmt(t.cost - d.paid)}` : ''}</div></div>
          </div>
          <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <button onclick="closeGenModal(); printDocLabels('${d.id}')" class="py-3 rounded-xl bg-zinc-900 text-white text-sm font-bold cursor-pointer">Напечатать ценники (${t.units})</button>
            <button onclick="closeGenModal(); printDoc('${d.id}')" class="py-3 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-sm font-semibold cursor-pointer">Печать накладной</button>
          </div>
          <button onclick="closeGenModal()" class="w-full py-2 text-xs font-semibold text-zinc-500 hover:text-zinc-800 cursor-pointer">Продолжить приёмку</button>
        </div>`);
    }

    /* ---------- Журнал документов ---------- */
    const DOC_TYPES = { purchase: 'Поступление', tradein: 'Trade-in', import: 'Импорт Excel' };
    const DOC_STATUS = {
      draft: { t: 'Черновик', c: 'bg-amber-50 text-amber-700 border-amber-200' },
      posted: { t: 'Проведён', c: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
      cancelled: { t: 'Отменён', c: 'bg-zinc-100 text-zinc-500 border-zinc-200' }
    };
    function docDate(d) { return d.date || d.postedIso || todayIso(); }
    function docPartyName(d) { return d.type === 'tradein' ? `Клиент: ${d.clientName || '—'}` : supplierName(d.supplierId); }
    function renderJournal() {
      const q = ($('jr-q').value || '').toLowerCase().trim();
      const st = $('jr-status').value, tp = $('jr-type').value;
      const from = $('jr-from').value || '2000-01-01', to = $('jr-to').value || '2999-12-31';
      const list = db.docs.filter(d => {
        if (d.status === 'draft' && !(d.lines || []).length) return false;
        if (st !== 'all' && d.status !== st) return false;
        if (tp !== 'all' && d.type !== tp) return false;
        const dt = docDate(d);
        if (d.status !== 'draft' && (dt < from || dt > to)) return false;
        if (q) {
          const hay = [d.num, d.extNumber, d.comment, docPartyName(d), ...(d.lines || []).flatMap(l => [l.title, l.barcode, ...(l.units || []).flatMap(u => [u.imei, u.imei2, u.serial])])].join(' ').toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      }).sort((a, b) => (b.status === 'draft') - (a.status === 'draft') || docDate(b).localeCompare(docDate(a)) || String(b.num).localeCompare(String(a.num)));

      const posted = list.filter(d => d.status === 'posted');
      const sum = posted.reduce((s, d) => s + docTotals(d).cost, 0);
      const units = posted.reduce((s, d) => s + docTotals(d).units, 0);
      const drafts = db.docs.filter(d => d.status === 'draft' && (d.lines || []).length).length;
      $('jr-summary').innerHTML = [
        ['Проведено документов', posted.length, ''],
        ['Принято единиц', units + ' шт.', ''],
        ['Сумма закупа', fmt(sum), ''],
        ['Черновиков', drafts, drafts ? 'text-amber-600' : '']
      ].map(([l, v, c]) => `<div class="card kpi p-4"><div class="text-[11px] text-zinc-500">${l}</div><div class="text-lg font-extrabold mt-0.5 num ${c || 'text-zinc-900'}">${v}</div></div>`).join('');

      const box = $('jr-list');
      if (!list.length) { box.innerHTML = '<div class="card p-10 text-center text-xs text-zinc-400">Документов за выбранный период нет</div>'; return; }
      box.innerHTML = list.map(d => {
        const t = docTotals(d);
        const s = DOC_STATUS[d.status];
        return `
        <div class="card card-hover p-4 flex flex-wrap items-center gap-3">
          <div class="w-11 h-11 rounded-2xl ${d.type === 'tradein' ? 'bg-violet-50 text-violet-700' : d.type === 'import' ? 'bg-emerald-50 text-emerald-700' : 'bg-blue-50 text-blue-700'} flex items-center justify-center shrink-0">${icon(d.type === 'tradein' ? 'tradein' : 'intake', 'w-5 h-5')}</div>
          <div class="min-w-0 flex-1">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-mono font-bold text-sm text-zinc-900">${escH(d.num)}</span>
              <span class="px-2 py-0.5 rounded-full border text-[10px] font-semibold ${s.c}">${s.t}</span>
              <span class="text-[11px] text-zinc-500">${DOC_TYPES[d.type] || ''} • ${isoToRu(docDate(d))}</span>
            </div>
            <div class="text-xs text-zinc-600 mt-0.5 truncate">${escH(docPartyName(d))}${d.extNumber ? ` • вх. № ${escH(d.extNumber)}` : ''}${d.comment ? ` • ${escH(d.comment)}` : ''}</div>
            <div class="text-[11px] text-zinc-400 truncate">${(d.lines || []).map(l => `${escH(l.title)} ×${lineUnits(l)}`).join(', ')}</div>
          </div>
          <div class="text-right">
            <div class="font-extrabold text-sm text-zinc-900 num">${fmt(t.cost)}</div>
            <div class="text-[11px] text-zinc-500">${t.units} шт.</div>
          </div>
          <div class="flex flex-wrap gap-1.5 w-full sm:w-auto">
            ${d.status === 'draft'
              ? `<button onclick="continueDraft('${d.id}')" class="px-3 py-1.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold cursor-pointer">Продолжить</button>`
              : `<button onclick="viewDoc('${d.id}')" class="px-3 py-1.5 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-xs font-semibold cursor-pointer">Открыть</button>
                 <button onclick="printDoc('${d.id}')" class="px-3 py-1.5 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-xs font-semibold cursor-pointer">Печать</button>`}
          </div>
        </div>`;
      }).join('');
    }
    function continueDraft(id) {
      db.activeDraftId = id;
      persist();
      switchIntakeTab('new');
      notify('Черновик открыт');
    }

    function docCanCancel(d) {
      if (d.status !== 'posted') return 'Документ не проведён';
      for (const l of d.lines) {
        if (l.cat === 'iphone') {
          for (const u of l.units) {
            const st = db.stock.find(x => x.id === u.stockId);
            if (!st || st.qty < 1) return `Устройство ${u.imei} уже продано или удалено`;
          }
        } else {
          const st = db.stock.find(x => x.id === l.stockId);
          if (!st || st.qty < l.qty) return `«${l.title}»: на складе меньше, чем было принято (часть продана)`;
        }
      }
      return '';
    }
    function viewDoc(id) {
      const d = db.docs.find(x => x.id === id);
      if (!d) return;
      const t = docTotals(d);
      const pays = db.supplierPayments.filter(p => p.docId === d.id);
      const cancelErr = docCanCancel(d);
      openGenModal(`${modalHead(`${escH(d.num)} • ${DOC_TYPES[d.type] || ''}`, `${isoToRu(docDate(d))} • ${escH(docPartyName(d))}`)}
        <div class="p-5 space-y-4">
          <div class="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            <div class="p-3 rounded-xl bg-zinc-50 border border-zinc-200"><div class="text-zinc-500">Статус</div><div class="font-bold mt-0.5">${DOC_STATUS[d.status].t}</div></div>
            <div class="p-3 rounded-xl bg-zinc-50 border border-zinc-200"><div class="text-zinc-500">Единиц</div><div class="font-bold mt-0.5 num">${t.units} шт.</div></div>
            <div class="p-3 rounded-xl bg-zinc-50 border border-zinc-200"><div class="text-zinc-500">Сумма закупа</div><div class="font-bold mt-0.5 num">${fmt(t.cost)}</div></div>
            <div class="p-3 rounded-xl bg-zinc-50 border border-zinc-200"><div class="text-zinc-500">План прибыли</div><div class="font-bold mt-0.5 text-emerald-700 num">${fmt(t.profit)}</div></div>
          </div>
          <div class="text-[11px] text-zinc-500">Создал: ${escH(d.createdBy || '—')} (${escH(d.createdAt || '')})${d.postedAt ? ` • Провёл: ${escH(d.postedBy || '')} (${escH(d.postedAt)})` : ''}${d.cancelledAt ? ` • Отменил: ${escH(d.cancelledBy || '')} (${escH(d.cancelledAt)})` : ''}${d.extNumber ? ` • Вх. №: ${escH(d.extNumber)}` : ''}${d.comment ? ` • ${escH(d.comment)}` : ''}</div>
          <div class="overflow-x-auto border border-zinc-200 rounded-xl">
            <table class="w-full text-xs">
              <thead><tr class="bg-zinc-50 text-[10px] uppercase text-zinc-500 text-left"><th class="py-2 px-3">Товар</th><th class="py-2 px-3">IMEI / код</th><th class="py-2 px-3 text-center">Кол-во</th><th class="py-2 px-3 text-right">Закуп</th><th class="py-2 px-3 text-right">Сумма</th></tr></thead>
              <tbody class="divide-y divide-zinc-100">${d.lines.map(l => `<tr class="align-top">
                <td class="py-2 px-3"><div class="font-semibold text-zinc-900">${escH(l.title)}</div><div class="text-[10px] text-zinc-500">${escH(l.meta)} • продажа ${fmt(l.retail)}</div></td>
                <td class="py-2 px-3 font-mono text-[10px] text-zinc-600">${l.cat === 'iphone' ? l.units.map(u => escH(u.imei)).join('<br>') : escH(l.barcode || '—')}</td>
                <td class="py-2 px-3 text-center font-bold">${lineUnits(l)}</td>
                <td class="py-2 px-3 text-right num">${fmt(l.cost)}</td>
                <td class="py-2 px-3 text-right font-semibold num">${fmt(l.cost * lineUnits(l))}</td></tr>`).join('')}</tbody>
            </table>
          </div>
          ${pays.length ? `<div class="text-xs"><div class="font-semibold text-zinc-700 mb-1">Оплаты по документу</div>${pays.map(p => `<div class="flex justify-between py-1 border-b border-zinc-100 ${p.status === 'cancelled' ? 'line-through text-zinc-400' : ''}"><span>${escH(p.num || '')} • ${isoToRu(p.date)} • ${PAY_METHODS[p.method] || ''}</span><b class="num">${fmt(p.amount)}</b></div>`).join('')}</div>` : ''}
          <div class="flex flex-wrap gap-2 pt-2 border-t border-zinc-100">
            <button onclick="printDoc('${d.id}')" class="px-3.5 py-2 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-xs font-semibold cursor-pointer">Печать накладной</button>
            ${d.status === 'posted' ? `<button onclick="printDocLabels('${d.id}')" class="px-3.5 py-2 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-xs font-semibold cursor-pointer">Ценники на всю накладную</button>` : ''}
            ${d.status === 'posted' && isAdmin() ? `<button onclick="cancelDoc('${d.id}')" ${cancelErr ? `disabled title="${escH(cancelErr)}"` : ''} class="ml-auto px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-semibold cursor-pointer">Отменить проведение</button>` : ''}
          </div>
          ${d.status === 'posted' && cancelErr ? `<div class="text-[11px] text-zinc-400 text-right">Отмена недоступна: ${escH(cancelErr)}</div>` : ''}
        </div>`, true);
    }
    function cancelDoc(id) {
      const d = db.docs.find(x => x.id === id);
      if (!d) return;
      const err = docCanCancel(d);
      if (err) return notify(err, true);
      openDiscardConfirm(`Отменить проведение ${d.num}? Товар (${docTotals(d).units} шт.) будет убран со склада, долг поставщику пересчитается.`, () => {
        d.lines.forEach(l => {
          if (l.cat === 'iphone') {
            l.units.forEach(u => { db.stock = db.stock.filter(x => x.id !== u.stockId); u.stockId = null; });
          } else {
            const st = db.stock.find(x => x.id === l.stockId);
            if (!st) return;
            if (l.mergedInto) {
              st.qty -= l.qty;
              if (l.prevCost != null && st.qty === l.prevQty) st.cost = l.prevCost;
              if (l.prevRetail != null) st.retail = l.prevRetail;
            } else {
              db.stock = db.stock.filter(x => x.id !== st.id);
            }
          }
        });
        db.supplierPayments.forEach(p => { if (p.docId === d.id && p.status !== 'cancelled') { p.status = 'cancelled'; p.cancelNote = 'Отмена ' + d.num; } });
        d.status = 'cancelled';
        d.cancelledAt = nowStr();
        d.cancelledBy = sessionUser.name;
        logEvent('stock', `Отменена накладная ${d.num}`, `${docTotals(d).units} шт. на ${fmt(docTotals(d).cost)} убраны со склада`);
        closeGenModal();
        renderJournal();
        notify(`${d.num} отменена`);
      });
    }

    /* ---------- Печать накладной ---------- */
    function printDoc(id) {
      const d = db.docs.find(x => x.id === id);
      if (!d) return;
      const t = docTotals(d);
      const cfg = db.storefrontCfg;
      const sup = db.suppliers.find(s => s.id === d.supplierId);
      let n = 0;
      const rows = d.lines.flatMap(l => l.cat === 'iphone'
        ? l.units.map(u => ({ title: l.title, meta: l.meta, code: [u.imei, u.imei2, u.serial ? 'S/N ' + u.serial : ''].filter(Boolean).join(' / '), qty: 1, cost: l.cost }))
        : [{ title: l.title, meta: l.meta, code: l.barcode || '—', qty: l.qty, cost: l.cost }]);
      $('doc-print-sheet').innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #000;padding-bottom:8px;margin-bottom:12px">
          <div><div style="font-size:18px;font-weight:800">ПРИХОДНАЯ НАКЛАДНАЯ № ${escH(d.num)}</div>
          <div style="font-size:11px;color:#444">${DOC_TYPES[d.type] || ''} от ${isoToRu(docDate(d))}${d.extNumber ? ` • вх. № поставщика: ${escH(d.extNumber)}` : ''}</div></div>
          <div style="text-align:right;font-size:11px">${escH(cfg.brandName || '')}<br>${escH(cfg.address || '')}</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin-bottom:10px;font-size:11px"><tr>
          <td style="border:1px solid #000;padding:6px;width:50%;vertical-align:top"><div style="font-size:9px;text-transform:uppercase;color:#555">Поставщик</div><b>${escH(d.type === 'tradein' ? (d.clientName || '') + ' (trade-in)' : supplierName(d.supplierId))}</b>${sup && sup.bin ? `<br>БИН/ИИН: ${escH(sup.bin)}` : ''}${sup && sup.phone ? `<br>Тел.: ${escH(sup.phone)}` : ''}${d.clientPhone ? `<br>Тел.: ${escH(d.clientPhone)}` : ''}</td>
          <td style="border:1px solid #000;padding:6px;vertical-align:top"><div style="font-size:9px;text-transform:uppercase;color:#555">Получатель</div><b>${escH(cfg.brandName || '')}</b><br>Принял: ${escH(d.postedBy || d.createdBy || '')}</td>
        </tr></table>
        <table style="width:100%;border-collapse:collapse;font-size:10.5px">
          <thead><tr style="background:#eee">
            <th style="border:1px solid #000;padding:4px;width:26px">№</th><th style="border:1px solid #000;padding:4px;text-align:left">Наименование</th>
            <th style="border:1px solid #000;padding:4px;text-align:left">IMEI / Штрихкод</th><th style="border:1px solid #000;padding:4px;width:44px">Кол-во</th>
            <th style="border:1px solid #000;padding:4px;width:90px;text-align:right">Цена</th><th style="border:1px solid #000;padding:4px;width:100px;text-align:right">Сумма</th></tr></thead>
          <tbody>${rows.map(r => `<tr><td style="border:1px solid #000;padding:4px;text-align:center">${++n}</td>
            <td style="border:1px solid #000;padding:4px"><b>${escH(r.title)}</b><div style="font-size:9px;color:#555">${escH(r.meta)}</div></td>
            <td style="border:1px solid #000;padding:4px;font-family:monospace;font-size:9.5px">${escH(r.code)}</td>
            <td style="border:1px solid #000;padding:4px;text-align:center">${r.qty}</td>
            <td style="border:1px solid #000;padding:4px;text-align:right">${fmt(r.cost)}</td>
            <td style="border:1px solid #000;padding:4px;text-align:right">${fmt(r.cost * r.qty)}</td></tr>`).join('')}</tbody>
          <tfoot><tr><td colspan="3" style="border:1px solid #000;padding:5px;text-align:right;font-weight:700">ИТОГО:</td>
            <td style="border:1px solid #000;padding:5px;text-align:center;font-weight:700">${t.units}</td><td style="border:1px solid #000"></td>
            <td style="border:1px solid #000;padding:5px;text-align:right;font-weight:800">${fmt(t.cost)}</td></tr></tfoot>
        </table>
        <div style="margin-top:8px;font-size:11px">Оплачено при приёмке: <b>${fmt(d.paid || 0)}</b>${d.type === 'purchase' && d.supplierId !== NO_SUPPLIER ? ` • Остаток долга по документу: <b>${fmt(Math.max(0, t.cost - (d.paid || 0)))}</b>` : ''}${d.status === 'cancelled' ? ' • <b style="color:#b91c1c">ДОКУМЕНТ ОТМЕНЁН</b>' : ''}</div>
        ${d.comment ? `<div style="margin-top:4px;font-size:11px">Комментарий: ${escH(d.comment)}</div>` : ''}
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:36px;font-size:11px">
          <div>Сдал (поставщик):<div style="border-bottom:1px solid #000;height:26px"></div><div style="font-size:9px;color:#555">подпись, ФИО</div></div>
          <div>Принял:<div style="border-bottom:1px solid #000;height:26px"></div><div style="font-size:9px;color:#555">подпись, ФИО, М.П.</div></div>
        </div>`;
      closeGenModal();
      const m = $('doc-print-modal');
      m.classList.remove('hidden');
      m.classList.add('flex');
    }
    function closeDocPrint() {
      const m = $('doc-print-modal');
      m.classList.add('hidden');
      m.classList.remove('flex');
    }

    /* ---------- Ценники на всю накладную ---------- */
    function printDocLabels(id) {
      const d = db.docs.find(x => x.id === id);
      if (!d) return;
      const items = [];
      d.lines.forEach(l => {
        if (l.cat === 'iphone') l.units.forEach(u => { const st = db.stock.find(x => x.id === u.stockId); if (st) items.push(st); });
        else { const st = db.stock.find(x => x.id === l.stockId); if (st) for (let i = 0; i < Math.min(l.qty, 100); i++) items.push(st); }
      });
      if (!items.length) return notify('Нет товаров для печати (всё продано или удалено)', true);
      const [w, h] = (db.storefrontCfg.labelSize || '58x40').split('x').map(Number);
      const rot = !!db.storefrontCfg.labelRotate;
      const brand = db.storefrontCfg.labelBrand || db.storefrontCfg.brandName || '';
      const pw = rot ? h : w, ph = rot ? w : h;
      const body = items.map(it => rot ? `<div class="pg">${labelHtml(it, brand)}</div>` : labelHtml(it, brand)).join('');
      const rotCss = rot ? `.pg{position:relative;width:${h}mm;height:${w}mm;overflow:hidden;page-break-after:always}.pg:last-child{page-break-after:auto}.pg .lb{position:absolute;left:${h}mm;top:0;transform-origin:0 0;transform:rotate(90deg)}` : '';
      const win = window.open('', '_blank', 'width=460,height=560');
      if (!win) return notify('Разрешите всплывающие окна, чтобы печатать ценники', true);
      win.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Ценники ${escH(d.num)}</title><style>@page{size:${pw}mm ${ph}mm;margin:0}html,body{margin:0}${labelCss(w, h)}${rotCss}</style></head><body>${body}</body></html>`);
      win.document.close();
      win.focus();
      setTimeout(() => win.print(), 350);
      logEvent('stock', 'Печать ценников по накладной', `${d.num}: ${items.length} шт.`);
    }

    /* ---------- Поставщики и долги ---------- */
    const PAY_METHODS = { cash: 'Наличные', transfer: 'Перевод', bank: 'Безнал' };
    function supplierBalance(sid) {
      const docs = db.docs.filter(d => d.status === 'posted' && d.type === 'purchase' && d.supplierId === sid);
      const purchased = docs.reduce((s, d) => s + docTotals(d).cost, 0);
      const paid = db.supplierPayments.filter(p => p.supplierId === sid && p.status !== 'cancelled').reduce((s, p) => s + (Number(p.amount) || 0), 0);
      return { purchased, paid, debt: purchased - paid, docs: docs.length, last: docs.map(docDate).sort().pop() || '' };
    }
    function totalSupplierDebt() { return db.suppliers.reduce((s, x) => s + Math.max(0, supplierBalance(x.id).debt), 0); }
    function renderSuppliers() {
      const q = ($('sup-q').value || '').toLowerCase().trim();
      const list = db.suppliers.filter(s => !q || (s.name + ' ' + (s.phone || '') + ' ' + (s.bin || '')).toLowerCase().includes(q))
        .map(s => ({ s, b: supplierBalance(s.id) })).sort((a, b) => b.b.debt - a.b.debt || a.s.name.localeCompare(b.s.name, 'ru'));
      const ms = monthStartIso();
      const paidMonth = db.supplierPayments.filter(p => p.status !== 'cancelled' && p.date >= ms).reduce((s, p) => s + p.amount, 0);
      const debt = totalSupplierDebt();
      $('sup-summary').innerHTML = `
        <div class="card kpi p-4"><div class="text-[11px] text-zinc-500">Общий долг поставщикам</div><div class="text-xl font-extrabold mt-0.5 num ${debt > 0 ? 'text-rose-600' : 'text-emerald-700'}">${fmt(debt)}</div></div>
        <div class="card kpi p-4"><div class="text-[11px] text-zinc-500">Оплачено в этом месяце</div><div class="text-xl font-extrabold mt-0.5 text-zinc-900 num">${fmt(paidMonth)}</div></div>
        <div class="card kpi p-4"><div class="text-[11px] text-zinc-500">Поставщиков</div><div class="text-xl font-extrabold mt-0.5 text-zinc-900 num">${db.suppliers.length}</div></div>`;
      const box = $('sup-list');
      if (!list.length) {
        box.innerHTML = `<div class="lg:col-span-2 card p-10 text-center"><div class="text-sm font-semibold text-zinc-700">${db.suppliers.length ? 'Ничего не найдено' : 'Поставщиков пока нет'}</div><div class="text-xs text-zinc-400 mt-1">Добавьте поставщика — и он появится в шапке накладной</div></div>`;
        return;
      }
      box.innerHTML = list.map(({ s, b }) => `
        <div class="card card-hover p-4 space-y-3">
          <div class="flex items-start justify-between gap-3">
            <div class="flex items-center gap-3 min-w-0">
              <div class="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600 to-cyan-500 text-white font-bold flex items-center justify-center shrink-0">${escH(s.name.charAt(0).toUpperCase())}</div>
              <div class="min-w-0"><div class="font-bold text-sm text-zinc-900 truncate">${escH(s.name)}</div>
                <div class="text-[11px] text-zinc-500 truncate">${[s.phone, s.bin ? 'БИН ' + s.bin : ''].filter(Boolean).map(escH).join(' • ') || 'контакты не указаны'}</div></div>
            </div>
            <button onclick="openSupplierModal('${s.id}')" class="text-[11px] font-semibold text-zinc-500 hover:text-zinc-900 cursor-pointer">Изменить</button>
          </div>
          <div class="grid grid-cols-3 gap-2 text-center">
            <div class="p-2 rounded-xl bg-zinc-50"><div class="text-[10px] text-zinc-500">Закуплено</div><div class="text-xs font-bold num">${fmtShort(b.purchased)}</div></div>
            <div class="p-2 rounded-xl bg-zinc-50"><div class="text-[10px] text-zinc-500">Оплачено</div><div class="text-xs font-bold num">${fmtShort(b.paid)}</div></div>
            <div class="p-2 rounded-xl ${b.debt > 0 ? 'bg-rose-50' : b.debt < 0 ? 'bg-blue-50' : 'bg-emerald-50'}"><div class="text-[10px] ${b.debt > 0 ? 'text-rose-600' : b.debt < 0 ? 'text-blue-700' : 'text-emerald-700'}">${b.debt < 0 ? 'Аванс' : 'Долг'}</div><div class="text-xs font-extrabold num ${b.debt > 0 ? 'text-rose-700' : b.debt < 0 ? 'text-blue-800' : 'text-emerald-800'}">${fmt(Math.abs(b.debt))}</div></div>
          </div>
          <div class="flex gap-2">
            <button onclick="openPayModal('${s.id}')" class="flex-1 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold cursor-pointer">Оплатить</button>
            <button onclick="openSupplierHistory('${s.id}')" class="flex-1 py-2 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-xs font-semibold cursor-pointer">История (${b.docs})</button>
          </div>
        </div>`).join('');
    }
    function openSupplierModal(id) {
      const s = id ? db.suppliers.find(x => x.id === id) : null;
      openGenModal(`${modalHead(s ? 'Поставщик' : 'Новый поставщик', 'Карточка контрагента для накладных и расчётов')}
        <div class="p-5 space-y-3">
          <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Название / ФИО *</label><input id="sp-name" value="${escH(s ? s.name : '')}" placeholder="Например: ТОО Apple Market Almaty" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl" /></div>
          <div class="grid grid-cols-2 gap-2.5">
            <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Телефон</label><input id="sp-phone" value="${escH(s ? s.phone : '')}" placeholder="+7…" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl" /></div>
            <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">БИН / ИИН</label><input id="sp-bin" value="${escH(s ? s.bin : '')}" inputmode="numeric" maxlength="12" placeholder="12 цифр" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl" /></div>
          </div>
          <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Заметка</label><input id="sp-note" value="${escH(s ? s.note : '')}" placeholder="Город, условия, контактное лицо" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl" /></div>
          <div class="flex justify-between gap-2 pt-2">
            ${s && !db.docs.some(d => d.supplierId === s.id) ? `<button onclick="deleteSupplier('${s.id}')" class="px-3 py-2 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer">Удалить</button>` : '<span></span>'}
            <div class="flex gap-2"><button onclick="closeGenModal()" class="px-4 py-2 rounded-xl border border-zinc-300 text-xs font-semibold cursor-pointer">Отмена</button>
            <button onclick="saveSupplier('${s ? s.id : ''}')" class="px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold cursor-pointer">Сохранить</button></div>
          </div>
        </div>`);
    }
    function saveSupplier(id) {
      const name = $('sp-name').value.trim();
      if (name.length < 2) return notify('Укажите название поставщика', true);
      const dup = db.suppliers.find(x => x.name.toLowerCase() === name.toLowerCase() && x.id !== id);
      if (dup) return notify('Поставщик с таким названием уже есть', true);
      let s = id ? db.suppliers.find(x => x.id === id) : null;
      const data = { name, phone: $('sp-phone').value.trim(), bin: $('sp-bin').value.replace(/\D/g, ''), note: $('sp-note').value.trim() };
      if (s) Object.assign(s, data);
      else { s = { id: uid('sup'), ...data, createdAt: nowStr() }; db.suppliers.push(s); }
      logEvent('stock', id ? 'Изменён поставщик' : 'Новый поставщик', name);
      closeGenModal();
      if (currentSection === 'intake') {
        if (intakeTab === 'new') { fillSupplierSelect(s.id); onDocHeaderChange(); }
        if (intakeTab === 'suppliers') renderSuppliers();
      }
      notify('Поставщик сохранён');
    }
    function deleteSupplier(id) {
      const s = db.suppliers.find(x => x.id === id);
      if (!s || !confirm(`Удалить поставщика «${s.name}»?`)) return;
      db.suppliers = db.suppliers.filter(x => x.id !== id);
      logEvent('stock', 'Удалён поставщик', s.name);
      closeGenModal();
      renderSuppliers();
    }
    function openPayModal(sid) {
      const s = db.suppliers.find(x => x.id === sid);
      if (!s) return;
      const b = supplierBalance(sid);
      openGenModal(`${modalHead('Оплата поставщику', escH(s.name))}
        <div class="p-5 space-y-3">
          <div class="p-3 rounded-xl ${b.debt > 0 ? 'bg-rose-50 border border-rose-200 text-rose-800' : 'bg-emerald-50 border border-emerald-200 text-emerald-800'} text-xs">Текущий ${b.debt < 0 ? 'аванс' : 'долг'}: <b class="num">${fmt(Math.abs(b.debt))}</b></div>
          <div class="grid grid-cols-2 gap-2.5">
            <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Сумма (₸) *</label><input id="pay-amount" type="number" min="1" value="${b.debt > 0 ? b.debt : ''}" class="w-full px-3 py-2 text-sm font-bold border border-zinc-300 rounded-xl num" /></div>
            <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Способ</label><select id="pay-method" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl bg-white"><option value="cash">Наличные</option><option value="transfer">Перевод</option><option value="bank">Безнал</option></select></div>
          </div>
          <div class="grid grid-cols-2 gap-2.5">
            <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Дата</label><input id="pay-date" type="date" value="${todayIso()}" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl bg-white" /></div>
            <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Комментарий</label><input id="pay-comment" placeholder="Необязательно" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl" /></div>
          </div>
          <div class="flex justify-end gap-2 pt-2">
            <button onclick="closeGenModal()" class="px-4 py-2 rounded-xl border border-zinc-300 text-xs font-semibold cursor-pointer">Отмена</button>
            <button onclick="savePayment('${sid}')" class="px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold cursor-pointer">Провести оплату</button>
          </div>
        </div>`);
    }
    function savePayment(sid) {
      const amount = Math.round(Number($('pay-amount').value) || 0);
      if (amount <= 0) return notify('Укажите сумму оплаты', true);
      const s = db.suppliers.find(x => x.id === sid);
      const p = { id: uid('pay'), num: nextNum('pay', 'ОП-'), supplierId: sid, amount, method: $('pay-method').value, date: $('pay-date').value || todayIso(), comment: $('pay-comment').value.trim(), by: sessionUser.name, createdAt: nowStr(), status: 'ok' };
      db.supplierPayments.unshift(p);
      logEvent('stock', `Оплата поставщику ${p.num}`, `${s ? s.name : ''}: ${fmt(amount)} (${PAY_METHODS[p.method]})${p.comment ? ', ' + p.comment : ''}`);
      closeGenModal();
      renderSuppliers();
      notify(`Оплата ${fmt(amount)} проведена`);
    }
    function cancelPayment(pid) {
      const p = db.supplierPayments.find(x => x.id === pid);
      if (!p || p.status === 'cancelled' || !confirm(`Отменить оплату ${p.num} на ${fmt(p.amount)}?`)) return;
      p.status = 'cancelled';
      logEvent('stock', `Отмена оплаты ${p.num}`, `${supplierName(p.supplierId)}: ${fmt(p.amount)}`);
      openSupplierHistory(p.supplierId);
      renderSuppliers();
    }
    function openSupplierHistory(sid) {
      const s = db.suppliers.find(x => x.id === sid);
      if (!s) return;
      const b = supplierBalance(sid);
      const ev = [
        ...db.docs.filter(d => d.supplierId === sid && d.status !== 'draft').map(d => ({ date: docDate(d), kind: 'doc', d })),
        ...db.supplierPayments.filter(p => p.supplierId === sid).map(p => ({ date: p.date, kind: 'pay', p }))
      ].sort((a, b2) => b2.date.localeCompare(a.date));
      openGenModal(`${modalHead(escH(s.name), `Закуплено ${fmt(b.purchased)} • оплачено ${fmt(b.paid)} • ${b.debt < 0 ? 'аванс' : 'долг'} ${fmt(Math.abs(b.debt))}`)}
        <div class="p-5 space-y-2">
          ${ev.length ? ev.map(e => e.kind === 'doc' ? `
            <div class="p-3 rounded-xl border border-zinc-200 flex items-center justify-between gap-3 text-xs ${e.d.status === 'cancelled' ? 'opacity-50' : ''}">
              <div><div class="font-semibold text-zinc-900">${escH(e.d.num)} • поступление ${e.d.status === 'cancelled' ? '(отменён)' : ''}</div><div class="text-zinc-500">${isoToRu(e.date)} • ${docTotals(e.d).units} шт.</div></div>
              <div class="flex items-center gap-2"><b class="text-rose-700 num">+${fmt(docTotals(e.d).cost)}</b><button onclick="viewDoc('${e.d.id}')" class="text-blue-700 font-semibold hover:underline cursor-pointer">открыть</button></div>
            </div>` : `
            <div class="p-3 rounded-xl border border-zinc-200 bg-emerald-50/40 flex items-center justify-between gap-3 text-xs ${e.p.status === 'cancelled' ? 'opacity-50 line-through' : ''}">
              <div><div class="font-semibold text-zinc-900">${escH(e.p.num || 'Оплата')} • ${PAY_METHODS[e.p.method] || ''}</div><div class="text-zinc-500">${isoToRu(e.date)} • ${escH(e.p.by || '')}${e.p.comment ? ' • ' + escH(e.p.comment) : ''}</div></div>
              <div class="flex items-center gap-2"><b class="text-emerald-700 num">−${fmt(e.p.amount)}</b>${e.p.status !== 'cancelled' && !e.p.docId && isAdmin() ? `<button onclick="cancelPayment('${e.p.id}')" class="text-rose-600 hover:underline cursor-pointer">отменить</button>` : ''}</div>
            </div>`).join('') : '<div class="p-6 text-center text-xs text-zinc-400">Операций пока нет</div>'}
        </div>`, true);
    }
