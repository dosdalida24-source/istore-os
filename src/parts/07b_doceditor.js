
    // ======================================================================
    //  ЖУРНАЛ И ФОРМА ДОКУМЕНТА (как в 1С): таблица документов, открытие,
    //  изменение шапки и строк, «Записать», «Провести и закрыть».
    //  Изменение проведённого документа = перепроведение: склад, долг
    //  поставщику и витрина пересчитываются. Проданные единицы менять нельзя.
    // ======================================================================
    let jrSort = { key: 'date', dir: -1 };
    let docEd = null;

    function setJrSort(key) {
      jrSort = jrSort.key === key ? { key, dir: -jrSort.dir } : { key, dir: key === 'party' || key === 'num' ? 1 : -1 };
      renderJournal();
    }
    function docPaidAmount(d) {
      if (d.type === 'tradein') return d.paid || 0;
      return db.supplierPayments.filter(p => p.docId === d.id && p.status !== 'cancelled').reduce((s, p) => s + p.amount, 0);
    }

    // Табличный вид журнала для компьютера (на телефоне — карточки)
    function renderJournalTable(list) {
      const th = (key, label, cls = '') => `<th onclick="${key ? `setJrSort('${key}')` : ''}" class="py-2.5 px-3 font-semibold whitespace-nowrap ${key ? 'cursor-pointer hover:text-zinc-900 select-none' : ''} ${cls}">${label}${jrSort.key === key ? (jrSort.dir > 0 ? ' ↑' : ' ↓') : ''}</th>`;
      const icon = d => d.status === 'posted'
        ? '<span title="Проведён" class="inline-flex w-5 h-5 rounded-md bg-emerald-50 text-emerald-600 items-center justify-center text-[11px] font-bold">✓</span>'
        : d.status === 'draft' ? '<span title="Черновик" class="inline-flex w-5 h-5 rounded-md bg-amber-50 text-amber-600 items-center justify-center text-[11px] font-bold">✎</span>'
        : '<span title="Отменён" class="inline-flex w-5 h-5 rounded-md bg-zinc-100 text-zinc-400 items-center justify-center text-[11px] font-bold">✕</span>';
      const tot = list.filter(d => d.status === 'posted').reduce((a, d) => { const t = docTotals(d); a.u += t.units; a.c += t.cost; a.p += docPaidAmount(d); return a; }, { u: 0, c: 0, p: 0 });
      return `<div class="card overflow-hidden hidden lg:block">
        <div class="overflow-x-auto"><table class="w-full text-xs">
          <thead><tr class="bg-zinc-50 border-b border-zinc-200 text-[11px] uppercase tracking-wide text-zinc-500 text-left">
            <th class="py-2.5 pl-3 w-8"></th>${th('date', 'Дата')}${th('num', 'Номер')}${th('type', 'Вид')}${th('party', 'Поставщик / клиент')}${th('units', 'Кол-во', 'text-right')}${th('sum', 'Сумма закупа', 'text-right')}${th('', 'Оплачено', 'text-right')}${th('', 'Ответственный')}
          </tr></thead>
          <tbody class="divide-y divide-zinc-100">${list.map(d => {
            const t = docTotals(d), paid = docPaidAmount(d);
            return `<tr onclick="openDocEditor('${d.id}')" class="cursor-pointer hover:bg-blue-50/50 ${d.status === 'cancelled' ? 'text-zinc-400' : ''}">
              <td class="py-2.5 pl-3">${icon(d)}</td>
              <td class="py-2.5 px-3 whitespace-nowrap num">${isoToRu(docDate(d))}</td>
              <td class="py-2.5 px-3 font-mono font-semibold whitespace-nowrap">${escH(d.num)}</td>
              <td class="py-2.5 px-3 whitespace-nowrap">${DOC_TYPES[d.type] || ''}</td>
              <td class="py-2.5 px-3 max-w-[260px] truncate" title="${escH(docPartyName(d))}">${escH(docPartyName(d))}${d.extNumber ? ` <span class="text-zinc-400">• вх. ${escH(d.extNumber)}</span>` : ''}</td>
              <td class="py-2.5 px-3 text-right num whitespace-nowrap">${t.units}</td>
              <td class="py-2.5 px-3 text-right font-semibold num whitespace-nowrap">${fmt(t.cost)}</td>
              <td class="py-2.5 px-3 text-right num whitespace-nowrap ${d.status === 'posted' && d.type === 'purchase' && d.supplierId !== NO_SUPPLIER && paid < t.cost ? 'text-rose-600' : ''}">${fmt(paid)}</td>
              <td class="py-2.5 px-3 whitespace-nowrap text-zinc-500">${escH(d.postedBy || d.createdBy || '')}</td>
            </tr>`; }).join('')}</tbody>
          <tfoot><tr class="bg-zinc-50 border-t border-zinc-200 font-semibold text-zinc-700">
            <td colspan="5" class="py-2.5 px-3 text-right text-[11px] uppercase text-zinc-500">Итого по проведённым</td>
            <td class="py-2.5 px-3 text-right num">${tot.u}</td><td class="py-2.5 px-3 text-right num">${fmt(tot.c)}</td><td class="py-2.5 px-3 text-right num">${fmt(tot.p)}</td><td></td>
          </tr></tfoot>
        </table></div>
        <div class="px-3 py-2 text-[11px] text-zinc-400 border-t border-zinc-100">Нажмите на строку, чтобы открыть и изменить документ. Нажмите на заголовок колонки — сортировка.</div>
      </div>`;
    }
    function sortJournal(list) {
      const k = jrSort.key, dir = jrSort.dir;
      const val = d => k === 'date' ? docDate(d) + String(d.num) : k === 'num' ? String(d.num) : k === 'type' ? (DOC_TYPES[d.type] || '') : k === 'party' ? docPartyName(d).toLowerCase() : k === 'units' ? docTotals(d).units : k === 'sum' ? docTotals(d).cost : 0;
      return list.slice().sort((a, b) => { const x = val(a), y = val(b); return (x > y ? 1 : x < y ? -1 : 0) * dir; });
    }

    /* ---------- Форма документа ---------- */
    function docToRows(d) {
      const rows = [];
      (d.lines || []).forEach(l => {
        if (l.cat === 'iphone') {
          (l.units || []).forEach(u => {
            const st = u.stockId ? db.stock.find(x => x.id === u.stockId) : null;
            rows.push({ rid: uid('r'), kind: 'unit', cat: 'iphone', title: l.title, meta: l.meta, cond: l.cond, color: l.color || '', battery: l.battery || 100, sim: l.sim || '',
              imei: u.imei, imei2: u.imei2 || '', serial: u.serial || '', qty: 1, cost: l.cost, retail: l.retail, allowGift: false, photo: l.photo || '',
              stockId: u.stockId || null, sold: d.status === 'posted' && (!st || st.qty < 1) });
          });
        } else {
          const st = l.stockId ? db.stock.find(x => x.id === l.stockId) : null;
          const minQty = d.status === 'posted' ? Math.max(0, l.qty - (st ? st.qty : 0)) : 0;
          rows.push({ rid: uid('r'), kind: 'qty', cat: l.cat, title: l.title, meta: l.meta, cond: l.cond, barcode: l.barcode || '', qty: l.qty, cost: l.cost, retail: l.retail,
            allowGift: !!l.allowGift, photo: l.photo || '', lineId: l.id, stockId: l.stockId || null, mergedInto: l.mergedInto || null, prevCost: l.prevCost, prevRetail: l.prevRetail, prevQty: l.prevQty, minQty });
        }
      });
      return rows;
    }
    function rowsToLines(rows) {
      const lines = [], groups = new Map();
      rows.forEach(r => {
        if (r.kind === 'unit') {
          const key = ['iphone', r.title, r.meta, r.cond, r.color, r.battery, r.cost, r.retail].join('|');
          let l = groups.get(key);
          if (!l) { l = { id: uid('ln'), cat: 'iphone', title: r.title, meta: r.meta, cond: r.cond, color: r.color, battery: r.battery, sim: r.sim, cost: r.cost, retail: r.retail, allowGift: false, photo: r.photo, units: [] }; groups.set(key, l); lines.push(l); }
          l.units.push({ imei: r.imei, imei2: r.imei2, serial: r.serial, stockId: r.stockId || null });
        } else {
          const l = { id: r.lineId || uid('ln'), cat: r.cat, title: r.title, meta: r.meta, cond: r.cond, barcode: r.barcode, qty: r.qty, cost: r.cost, retail: r.retail, allowGift: r.allowGift, photo: r.photo, stockId: r.stockId || null };
          if (r.mergedInto) { l.mergedInto = r.mergedInto; l.prevCost = r.prevCost; l.prevRetail = r.prevRetail; l.prevQty = r.prevQty; }
          lines.push(l);
        }
      });
      return lines;
    }

    function openDocEditor(id) {
      const d = db.docs.find(x => x.id === id);
      if (!d) return;
      docEd = {
        id, tab: 'goods', dirty: false,
        hdr: { date: docDate(d), supplierId: d.supplierId || '', extNumber: d.extNumber || '', comment: d.comment || '', paid: d.type === 'tradein' ? (d.paid || 0) : (d.status === 'posted' ? docPaidAmount(d) : (d.paid || 0)), paidMethod: d.paidMethod || 'cash', clientName: d.clientName || '', clientPhone: d.clientPhone || '' },
        rows: docToRows(d)
      };
      renderDocEditor();
    }
    function docEdReadonly() {
      const d = db.docs.find(x => x.id === docEd.id);
      return !d || d.status === 'cancelled' || !isAdmin();
    }
    function docEdTotals() {
      let units = 0, cost = 0, retail = 0;
      docEd.rows.forEach(r => { units += r.qty; cost += r.qty * r.cost; retail += r.qty * r.retail; });
      return { units, cost, retail };
    }
    function renderDocEditor() {
      const d = db.docs.find(x => x.id === docEd.id);
      if (!d) return;
      const ro = docEdReadonly();
      const t = docEdTotals();
      const h = docEd.hdr;
      const inp = 'w-full px-2.5 py-2 text-xs border border-zinc-300 rounded-lg bg-white disabled:bg-zinc-50 disabled:text-zinc-500';
      const cell = 'w-full px-2 py-1.5 text-xs border border-zinc-200 rounded-lg bg-white disabled:bg-transparent disabled:border-transparent disabled:text-zinc-500';
      const st = DOC_STATUS[d.status];
      const sups = db.suppliers.slice().sort((a, b) => a.name.localeCompare(b.name, 'ru'));
      const supSel = `<select ${ro ? 'disabled' : ''} onchange="docEdSet('supplierId', this.value)" class="${inp}">
          <option value="">— выберите —</option>${sups.map(s => `<option value="${s.id}" ${s.id === h.supplierId ? 'selected' : ''}>${escH(s.name)}</option>`).join('')}
          <option value="${NO_SUPPLIER}" ${h.supplierId === NO_SUPPLIER ? 'selected' : ''}>Без поставщика (частное лицо)</option></select>`;
      const pays = db.supplierPayments.filter(p => p.docId === d.id);
      const grid = 'sm:grid sm:grid-cols-[28px_minmax(160px,2fr)_minmax(110px,1.2fr)_minmax(140px,1.3fr)_64px_100px_100px_100px_32px] sm:gap-2 sm:items-center';
      const rowsHtml = docEd.rows.map((r, i) => {
        const lock = ro || r.sold;
        return `<div class="${grid} p-3 sm:px-3 sm:py-1.5 border-b border-zinc-100 ${r.sold ? 'bg-zinc-50/80' : 'hover:bg-blue-50/30'} space-y-2 sm:space-y-0">
          <div class="flex sm:block items-center justify-between">
            <span class="text-[11px] font-bold text-zinc-400">${i + 1}</span>
            <span class="sm:hidden flex items-center gap-2">${r.sold ? '<span class="px-1.5 py-0.5 rounded bg-zinc-200 text-zinc-600 text-[10px] font-semibold">продан</span>' : ''}${!lock ? `<button onclick="docEdDelRow(${i})" class="text-rose-600 text-xs font-semibold cursor-pointer">Удалить</button>` : ''}</span>
          </div>
          <div><div class="sm:hidden text-[10px] text-zinc-400 mb-0.5">Номенклатура</div><input ${lock ? 'disabled' : ''} value="${escH(r.title)}" oninput="docEdRow(${i},'title',this.value)" class="${cell} font-semibold text-zinc-900" /></div>
          <div><div class="sm:hidden text-[10px] text-zinc-400 mb-0.5">Характеристика</div><input ${lock ? 'disabled' : ''} value="${escH(r.meta)}" oninput="docEdRow(${i},'meta',this.value)" class="${cell}" /></div>
          <div><div class="sm:hidden text-[10px] text-zinc-400 mb-0.5">${r.kind === 'unit' ? 'IMEI' : 'Штрихкод'}</div>${r.kind === 'unit'
            ? `<input ${lock ? 'disabled' : ''} value="${escH(r.imei)}" inputmode="numeric" maxlength="15" oninput="this.value=this.value.replace(/\\D/g,'').slice(0,15); docEdRow(${i},'imei',this.value)" class="${cell} font-mono ${r.imei.length === 15 && !luhnOk(r.imei) ? 'text-amber-700' : ''}" />`
            : `<input ${lock ? 'disabled' : ''} value="${escH(r.barcode)}" oninput="docEdRow(${i},'barcode',this.value)" class="${cell} font-mono" />`}</div>
          <div class="grid grid-cols-4 gap-2 sm:contents">
            <div><div class="sm:hidden text-[10px] text-zinc-400 mb-0.5">Кол-во</div>${r.kind === 'unit' ? `<div class="px-2 py-1.5 text-xs text-right num">1</div>` : `<input ${lock ? 'disabled' : ''} type="number" min="${Math.max(1, r.minQty || 0)}" value="${r.qty}" onchange="docEdRow(${i},'qty',this.value)" class="${cell} text-right num" title="${r.minQty ? 'Продано из этой строки: ' + r.minQty + ' шт. — меньше нельзя' : ''}" />`}</div>
            <div><div class="sm:hidden text-[10px] text-zinc-400 mb-0.5">Закуп</div><input ${lock ? 'disabled' : ''} type="number" min="0" value="${r.cost}" onchange="docEdRow(${i},'cost',this.value)" class="${cell} text-right num" /></div>
            <div><div class="sm:hidden text-[10px] text-zinc-400 mb-0.5">Сумма</div><div class="px-2 py-1.5 text-xs text-right font-semibold num">${fmt(r.qty * r.cost)}</div></div>
            <div><div class="sm:hidden text-[10px] text-zinc-400 mb-0.5">Продажа</div><input ${lock ? 'disabled' : ''} type="number" min="0" value="${r.retail}" onchange="docEdRow(${i},'retail',this.value)" class="${cell} text-right num" /></div>
          </div>
          <div class="hidden sm:flex justify-center">${r.sold ? '<span title="Продан — изменить нельзя" class="text-zinc-400">🔒</span>' : !lock ? `<button onclick="docEdDelRow(${i})" title="Удалить строку" class="w-7 h-7 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer">✕</button>` : ''}</div>
        </div>`;
      }).join('');

      openGenModal(`
        <div class="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-zinc-100">
          <div class="px-4 sm:px-5 pt-4 pb-3 flex items-start justify-between gap-3">
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h3 class="text-base font-bold text-zinc-900">${DOC_TYPES[d.type] || 'Документ'} ${escH(d.num)}</h3>
                <span class="px-2 py-0.5 rounded-full border text-[11px] font-semibold ${st.c}">${st.t}</span>
                ${docEd.dirty ? '<span class="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 text-[11px] font-semibold">есть изменения</span>' : ''}
              </div>
              <div class="text-[11px] text-zinc-500 mt-0.5">от ${isoToRu(h.date)} • ${escH(docPartyName({ ...d, supplierId: h.supplierId, clientName: h.clientName }))}</div>
            </div>
            <button onclick="docEdClose()" class="w-8 h-8 rounded-lg hover:bg-zinc-100 text-zinc-500 shrink-0 cursor-pointer" aria-label="Закрыть">✕</button>
          </div>
          <div class="px-4 sm:px-5 pb-3 flex flex-wrap gap-2">
            ${!ro ? `<button onclick="docEdSave(true)" class="px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-bold cursor-pointer">Провести и закрыть</button>
            <button onclick="docEdSave(false)" class="px-3.5 py-2 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-xs font-semibold cursor-pointer">${d.status === 'posted' ? 'Записать (перепровести)' : 'Записать'}</button>` : ''}
            <button onclick="printDoc('${d.id}')" class="px-3.5 py-2 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-xs font-semibold cursor-pointer">Печать</button>
            ${d.status === 'posted' ? `<button onclick="printDocLabels('${d.id}')" class="px-3.5 py-2 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-xs font-semibold cursor-pointer">Ценники</button>` : ''}
            ${d.status === 'draft' && isAdmin() ? `<button onclick="closeGenModal(); continueDraft('${d.id}')" class="px-3.5 py-2 rounded-xl border border-zinc-300 hover:bg-zinc-50 text-xs font-semibold cursor-pointer">Открыть в конструкторе</button>` : ''}
            ${d.status === 'posted' && isAdmin() ? `<button onclick="cancelDoc('${d.id}')" class="sm:ml-auto px-3.5 py-2 rounded-xl text-rose-600 hover:bg-rose-50 text-xs font-semibold cursor-pointer">Отменить проведение</button>` : ''}
          </div>
        </div>

        <div class="p-4 sm:p-5 space-y-4">
          <div class="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Номер</label><input disabled value="${escH(d.num)}" class="${inp} font-mono" /></div>
            <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Дата</label><input ${ro ? 'disabled' : ''} type="date" value="${h.date}" onchange="docEdSet('date', this.value)" class="${inp}" /></div>
            ${d.type === 'tradein'
              ? `<div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Клиент (ФИО)</label><input ${ro ? 'disabled' : ''} value="${escH(h.clientName)}" oninput="docEdSet('clientName', this.value)" class="${inp}" /></div>
                 <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Телефон клиента</label><input ${ro ? 'disabled' : ''} value="${escH(h.clientPhone)}" oninput="docEdSet('clientPhone', this.value)" class="${inp}" /></div>`
              : `<div class="col-span-2 lg:col-span-1"><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Поставщик</label>${supSel}</div>
                 <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Вх. № поставщика</label><input ${ro ? 'disabled' : ''} value="${escH(h.extNumber)}" oninput="docEdSet('extNumber', this.value)" class="${inp}" /></div>`}
            <div class="col-span-2 ${d.type === 'tradein' ? 'lg:col-span-4' : 'lg:col-span-3'}"><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Комментарий</label><input ${ro ? 'disabled' : ''} value="${escH(h.comment)}" oninput="docEdSet('comment', this.value)" class="${inp}" /></div>
          </div>

          <div class="flex gap-1 border-b border-zinc-200 overflow-x-auto no-scrollbar">
            ${[['goods', `Товары (${docEd.rows.length})`], ['pay', 'Оплата'], ['info', 'Дополнительно']].map(([k, l]) => `<button onclick="docEd.tab='${k}'; renderDocEditor()" class="px-3.5 py-2 -mb-px border-b-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${docEd.tab === k ? 'border-blue-600 text-blue-700' : 'border-transparent text-zinc-500 hover:text-zinc-800'}">${l}</button>`).join('')}
          </div>

          ${docEd.tab === 'goods' ? `
            ${!ro ? `<div class="flex flex-wrap gap-2">
              <button onclick="docEdAddRow('unit')" class="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 text-xs font-semibold cursor-pointer">+ Телефон (IMEI)</button>
              <button onclick="docEdAddRow('qty')" class="px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-semibold cursor-pointer">+ Аксессуар / товар</button>
            </div>` : ''}
            <div class="border border-zinc-200 rounded-xl overflow-hidden">
              <div class="hidden ${grid.replace(/sm:/g, 'sm:')} sm:px-3 py-2 bg-zinc-50 border-b border-zinc-200 text-[10px] uppercase tracking-wide font-semibold text-zinc-500">
                <div>N</div><div>Номенклатура</div><div>Характеристика</div><div>IMEI / штрихкод</div><div class="text-right">Кол-во</div><div class="text-right">Закуп</div><div class="text-right">Сумма</div><div class="text-right">Продажа</div><div></div>
              </div>
              ${rowsHtml || '<div class="p-8 text-center text-xs text-zinc-400">Строк нет</div>'}
              <div class="flex flex-wrap justify-end gap-x-6 gap-y-1 px-3 py-2.5 bg-zinc-50 text-xs">
                <span class="text-zinc-500">Количество: <b class="text-zinc-900 num">${t.units}</b></span>
                <span class="text-zinc-500">План продажи: <b class="text-zinc-900 num">${fmt(t.retail)}</b></span>
                <span class="text-zinc-700 font-semibold">Итого закуп: <b class="text-zinc-900 text-sm num">${fmt(t.cost)}</b></span>
              </div>
            </div>
            ${docEd.rows.some(r => r.sold) ? '<p class="text-[11px] text-zinc-500">🔒 Проданные телефоны изменить или убрать нельзя — они уже в чеках. Остальное можно править, склад пересчитается.</p>' : ''}
          ` : ''}

          ${docEd.tab === 'pay' ? `
            <div class="grid grid-cols-2 gap-3 max-w-md">
              <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">${d.type === 'tradein' ? 'Выплачено клиенту' : 'Оплачено при приёмке'} (₸)</label><input ${ro ? 'disabled' : ''} type="number" min="0" value="${h.paid || ''}" onchange="docEdSet('paid', this.value)" class="${inp} font-bold num" /></div>
              <div><label class="block text-[11px] font-semibold text-zinc-500 mb-1">Способ</label><select ${ro ? 'disabled' : ''} onchange="docEdSet('paidMethod', this.value)" class="${inp}">${Object.entries(PAY_METHODS).map(([k, l]) => `<option value="${k}" ${h.paidMethod === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
            </div>
            ${d.type === 'purchase' && h.supplierId && h.supplierId !== NO_SUPPLIER ? `<div class="p-3 rounded-xl ${t.cost - (h.paid || 0) > 0 ? 'bg-rose-50 border border-rose-200 text-rose-800' : 'bg-emerald-50 border border-emerald-200 text-emerald-800'} text-xs max-w-md">Долг по документу: <b class="num">${fmt(Math.max(0, t.cost - (h.paid || 0)))}</b>. Общий долг поставщику считается в «Поставщиках».</div>` : ''}
            ${pays.length ? `<div class="text-xs max-w-md"><div class="font-semibold text-zinc-700 mb-1">Оплаты, привязанные к документу</div>${pays.map(p => `<div class="flex justify-between py-1.5 border-b border-zinc-100 ${p.status === 'cancelled' ? 'line-through text-zinc-400' : ''}"><span>${escH(p.num || '')} • ${isoToRu(p.date)} • ${PAY_METHODS[p.method] || ''}</span><b class="num">${fmt(p.amount)}</b></div>`).join('')}</div>` : ''}
          ` : ''}

          ${docEd.tab === 'info' ? `
            <div class="text-xs space-y-1.5 text-zinc-600">
              <div>Создал: <b>${escH(d.createdBy || '—')}</b> ${escH(d.createdAt || '')}</div>
              ${d.postedAt ? `<div>Провёл: <b>${escH(d.postedBy || '')}</b> ${escH(d.postedAt)}</div>` : ''}
              ${d.cancelledAt ? `<div>Отменил: <b>${escH(d.cancelledBy || '')}</b> ${escH(d.cancelledAt)}</div>` : ''}
              ${(d.editLog || []).length ? `<div class="pt-2 font-semibold text-zinc-700">История изменений</div>${d.editLog.slice().reverse().map(e => `<div class="p-2 rounded-lg bg-zinc-50 border border-zinc-200"><b>${escH(e.by)}</b> • ${escH(e.at)}<div class="text-zinc-500">${escH(e.text)}</div></div>`).join('')}` : '<div class="text-zinc-400 pt-2">Изменений после проведения не было</div>'}
            </div>
          ` : ''}
        </div>`, 'xl');
    }
    function docEdSet(field, val) {
      if (!docEd) return;
      docEd.hdr[field] = field === 'paid' ? Math.max(0, Math.round(Number(val) || 0)) : val;
      docEd.dirty = true;
      if (['supplierId', 'date', 'paid'].includes(field)) renderDocEditor();
    }
    function docEdRow(i, field, val) {
      const r = docEd.rows[i];
      if (!r || r.sold) return;
      if (['qty', 'cost', 'retail'].includes(field)) {
        val = Math.max(0, Math.round(Number(val) || 0));
        if (field === 'qty') val = Math.max(1, r.minQty || 0, val);
      }
      r[field] = val;
      docEd.dirty = true;
      if (['qty', 'cost', 'retail'].includes(field)) renderDocEditor();
    }
    function docEdAddRow(kind) {
      const last = [...docEd.rows].reverse().find(r => r.kind === kind);
      if (kind === 'unit') {
        docEd.rows.push(last
          ? { ...last, rid: uid('r'), imei: '', imei2: '', serial: '', stockId: null, sold: false }
          : { rid: uid('r'), kind: 'unit', cat: 'iphone', title: '', meta: 'Новый', cond: 'new', color: '', battery: 100, sim: '', imei: '', imei2: '', serial: '', qty: 1, cost: 0, retail: 0, allowGift: false, photo: '', stockId: null, sold: false });
      } else {
        docEd.rows.push({ rid: uid('r'), kind: 'qty', cat: 'accessory', title: '', meta: 'Аксессуар', cond: 'acc', barcode: '', qty: 1, cost: 0, retail: 0, allowGift: true, photo: '', lineId: null, stockId: null, minQty: 0 });
      }
      docEd.dirty = true;
      docEd.tab = 'goods';
      renderDocEditor();
      setTimeout(() => { const p = $('gen-modal-panel'); p.scrollTop = p.scrollHeight; }, 30);
    }
    function docEdDelRow(i) {
      const r = docEd.rows[i];
      if (!r || r.sold) return;
      if (r.kind === 'qty' && r.minQty > 0) return notify(`Из этой строки уже продано ${r.minQty} шт. — удалить её нельзя, можно уменьшить количество`, true);
      docEd.rows.splice(i, 1);
      docEd.dirty = true;
      renderDocEditor();
    }
    function docEdClose() {
      if (docEd && docEd.dirty && !docEdReadonly()) {
        return openDiscardConfirm('В документе есть несохранённые изменения. Закрыть без сохранения?', () => { docEd = null; closeGenModal(); });
      }
      docEd = null;
      closeGenModal();
    }

    // Проверка и сохранение
    function docEdValidate(d, post) {
      const rows = docEd.rows;
      if (!rows.length) return 'В документе нет строк';
      const seen = new Set();
      const myStockIds = new Set(rows.filter(r => r.stockId).map(r => r.stockId));
      for (const [i, r] of rows.entries()) {
        const n = i + 1;
        if (!r.title.trim()) return `Строка ${n}: укажите номенклатуру`;
        if (r.retail <= 0) return `Строка ${n}: укажите цену продажи`;
        if (r.kind === 'unit') {
          if (!/^\d{15}$/.test(r.imei)) return `Строка ${n}: IMEI должен быть из 15 цифр`;
          if (seen.has(r.imei)) return `Строка ${n}: IMEI ${r.imei} повторяется в документе`;
          seen.add(r.imei);
          if ((post || d.status === 'posted') && db.stock.some(x => x.qty > 0 && (x.imei === r.imei || x.imei2 === r.imei) && !myStockIds.has(x.id))) return `Строка ${n}: IMEI ${r.imei} уже есть на складе`;
        } else if (r.qty < 1) return `Строка ${n}: количество должно быть больше 0`;
      }
      if (d.type === 'purchase' && post && !docEd.hdr.supplierId) return 'Выберите поставщика';
      return '';
    }

    function docEdSave(close) {
      const d = db.docs.find(x => x.id === docEd.id);
      if (!d || docEdReadonly()) return;
      const post = close; // «Провести и закрыть» — проводит черновик; для проведённого — перепроводит
      const err = docEdValidate(d, post || d.status === 'posted');
      if (err) return notify(err, true);
      const h = docEd.hdr;
      const newLines = rowsToLines(docEd.rows);
      if (d.status === 'posted') {
        const e2 = applyDocEdit(d, newLines);
        if (e2) return notify(e2, true);
      } else {
        d.lines = newLines;
      }
      d.date = h.date; d.extNumber = h.extNumber.trim(); d.comment = h.comment.trim(); d.paidMethod = h.paidMethod;
      if (d.type === 'tradein') { d.clientName = h.clientName.trim(); d.clientPhone = h.clientPhone.trim(); d.paid = h.paid; }
      if (d.type !== 'tradein' && h.supplierId !== d.supplierId) {
        d.supplierId = h.supplierId;
        db.stock.forEach(x => { if (x.docId === d.id) x.supplierId = h.supplierId; });
        db.supplierPayments.forEach(p => { if (p.docId === d.id) p.supplierId = h.supplierId; });
      }
      if (d.type !== 'tradein') {
        if (d.status === 'posted') syncDocPayment(d, h.paid, h.paidMethod); else d.paid = h.paid;
      }
      if (d.status === 'draft' && post) {
        if (!d.supplierId) d.supplierId = h.supplierId;
        const e3 = postDocObject(d);
        if (e3) return notify(e3, true);
        if (db.activeDraftId === d.id) db.activeDraftId = null;
        if (d.paid > 0 && d.supplierId !== NO_SUPPLIER && d.type === 'purchase') syncDocPayment(d, d.paid, d.paidMethod);
        logEvent('stock', `Проведена накладная ${d.num}`, `Из журнала: ${docTotals(d).units} шт. на ${fmt(docTotals(d).cost)}`);
      } else {
        logEvent('stock', `Изменён документ ${d.num}`, (d.editLog && d.editLog.length ? d.editLog[d.editLog.length - 1].text : 'Изменены реквизиты') + ` • итого ${docTotals(d).units} шт. на ${fmt(docTotals(d).cost)}`);
      }
      docEd.dirty = false;
      notify(d.status === 'posted' ? `${d.num} сохранён и перепроведён` : `${d.num} записан`);
      if (close) { docEd = null; closeGenModal(); } else openDocEditor(d.id);
      if (currentSection === 'intake') { if (intakeTab === 'journal') renderJournal(); if (intakeTab === 'new') { fillDocHeader(); renderDocLines(); } }
      updateNavBadges();
    }

    // Оплата при приёмке ↔ платёж поставщику, привязанный к документу
    function syncDocPayment(d, amount, method) {
      d.paid = amount;
      if (d.type !== 'purchase' || !d.supplierId || d.supplierId === NO_SUPPLIER) return;
      const ps = db.supplierPayments.filter(p => p.docId === d.id && p.status !== 'cancelled');
      const cur = ps.reduce((s, p) => s + p.amount, 0);
      if (cur === amount && ps.every(p => p.method === method)) return;
      if (ps.length === 1 && amount > 0) { ps[0].amount = amount; ps[0].method = method; ps[0].editedAt = nowStr(); return; }
      ps.forEach(p => { p.status = 'cancelled'; p.cancelNote = 'Изменение оплаты в ' + d.num; });
      if (amount > 0) db.supplierPayments.unshift({ id: uid('pay'), num: nextNum('pay', 'ОП-'), supplierId: d.supplierId, amount, method, date: d.date || todayIso(), comment: `Оплата при приёмке ${d.num}`, docId: d.id, by: sessionUser.name, createdAt: nowStr(), status: 'ok' });
    }

    // Перепроведение: применяем разницу между старой и новой версией документа к складу
    function applyDocEdit(d, newLines) {
      const oldUnits = new Map(), oldAcc = new Map();
      d.lines.forEach(l => { if (l.cat === 'iphone') l.units.forEach(u => { if (u.stockId) oldUnits.set(u.stockId, { u, l }); }); else oldAcc.set(l.id, l); });
      const newUnitIds = new Set(), newAccIds = new Set();
      newLines.forEach(l => { if (l.cat === 'iphone') l.units.forEach(u => { if (u.stockId) newUnitIds.add(u.stockId); }); else newAccIds.add(l.id); });
      // 1) проверки
      for (const [sid, { u }] of oldUnits) {
        if (!newUnitIds.has(sid)) { const st = db.stock.find(x => x.id === sid); if (!st || st.qty < 1) return `IMEI ${u.imei} уже продан — его нельзя убрать из накладной`; }
      }
      for (const [lid, l] of oldAcc) {
        const st = db.stock.find(x => x.id === l.stockId);
        const nl = newLines.find(x => x.id === lid);
        const delta = (nl ? nl.qty : 0) - l.qty;
        if (delta < 0 && (!st || st.qty + delta < 0)) return `«${l.title}»: часть товара уже продана — нельзя уменьшить больше, чем осталось на складе (${st ? st.qty : 0} шт.)`;
      }
      // 2) применение
      const log = [];
      let added = 0, removed = 0, changed = 0;
      for (const [sid, { u }] of oldUnits) if (!newUnitIds.has(sid)) { db.stock = db.stock.filter(x => x.id !== sid); removed++; log.push(`убран ${u.imei}`); }
      newLines.forEach(l => {
        if (l.cat === 'iphone') {
          l.units.forEach(u => {
            if (u.stockId && oldUnits.has(u.stockId)) {
              const st = db.stock.find(x => x.id === u.stockId);
              const before = oldUnits.get(u.stockId);
              if (st && st.qty > 0) {
                const diff = [];
                if (st.cost !== l.cost) diff.push(`закуп ${fmt(st.cost)}→${fmt(l.cost)}`);
                if (st.retail !== l.retail) diff.push(`цена ${fmt(st.retail)}→${fmt(l.retail)}`);
                if (st.imei !== u.imei) diff.push(`IMEI ${st.imei}→${u.imei}`);
                if (st.title !== l.title) diff.push(`«${st.title}»→«${l.title}»`);
                Object.assign(st, { title: l.title, meta: l.meta, cond: l.cond, color: l.color || '', battery: l.battery || 100, cost: l.cost, retail: l.retail, imei: u.imei, imei2: u.imei2 || '', serial: u.serial || '' });
                if (diff.length) { changed++; log.push(`${before.u.imei}: ${diff.join(', ')}`); }
              }
            } else {
              const item = makeStockItem(l, { imei: u.imei, imei2: u.imei2 || '', serial: u.serial || '', qty: 1 }, d);
              db.stock.unshift(item);
              u.stockId = item.id;
              added++; log.push(`добавлен ${u.imei}`);
            }
          });
        } else if (oldAcc.has(l.id) && l.stockId) {
          const old = oldAcc.get(l.id);
          const st = db.stock.find(x => x.id === l.stockId);
          if (st) {
            const delta = l.qty - old.qty;
            st.qty += delta;
            if (!old.mergedInto) { st.title = l.title; st.meta = l.meta; st.imei = l.barcode || '—'; st.cost = l.cost; }
            else if (st.qty > 0 && (delta || l.cost !== old.cost)) st.cost = Math.max(0, Math.round((st.qty * (st.cost || 0) - old.qty * old.cost + l.qty * l.cost) / st.qty + (delta ? 0 : 0)));
            st.retail = l.retail;
            if (delta || l.cost !== old.cost || l.retail !== old.retail || l.title !== old.title) { changed++; log.push(`«${l.title}»: ${delta ? (delta > 0 ? '+' : '') + delta + ' шт., ' : ''}закуп ${fmt(l.cost)}, цена ${fmt(l.retail)}`); }
          }
        } else {
          postAccLine(l, d);
          added += l.qty; log.push(`добавлено «${l.title}» ×${l.qty}`);
        }
      });
      for (const [lid, l] of oldAcc) if (!newAccIds.has(lid)) {
        const st = db.stock.find(x => x.id === l.stockId);
        if (st) st.qty = Math.max(0, st.qty - l.qty);
        removed += l.qty; log.push(`убрано «${l.title}» ×${l.qty}`);
      }
      d.lines = newLines;
      d.editLog = d.editLog || [];
      d.editLog.push({ at: nowStr(), by: sessionUser.name, text: log.length ? log.join('; ') : 'Изменены реквизиты документа' });
      d.editedAt = nowStr();
      d.editedBy = sessionUser.name;
      return '';
    }
