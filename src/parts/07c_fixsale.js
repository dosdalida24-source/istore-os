    // --- ИСПРАВЛЕНИЕ ЧЕКА (продавец пробил не тот товар) — только начальник ---
    // Неверный товар возвращается на склад, правильный списывается, чек и гарантия
    // переписываются, прибыль пересчитывается. «Возврата» в отчётах не появляется.
    let fixSale = null;
    function openFixSale(saleId) {
      if (!isAdmin()) return notify('Исправлять чеки может только начальник', true);
      const sale = db.sales.find(s => s.id === saleId);
      if (!sale) return;
      fixSale = { saleId, idx: null, newId: null, q: '', price: 0, reason: '' };
      renderFixSale();
    }
    function fixSaleCandidates(sale, item, q) {
      const inSale = new Set(sale.items.map(i => i.stockId));
      const need = item.qty - (item.returnedQty || 0);
      q = q.toLowerCase().trim();
      return db.stock.filter(x => x.qty >= need && !x.defect && !inSale.has(x.id) &&
        (!q || [x.title, x.meta, x.imei, x.imei2, x.serial, x.sku].join(' ').toLowerCase().includes(q)))
        .sort((a, b) => (a.cat === item.cat ? 0 : 1) - (b.cat === item.cat ? 0 : 1) || (b.ts || 0) - (a.ts || 0))
        .slice(0, 30);
    }
    function renderFixSale() {
      const sale = db.sales.find(s => s.id === fixSale.saleId);
      if (!sale) return;
      const cashOnly = sale.payMode === 'cash';
      const item = fixSale.idx != null ? sale.items[fixSale.idx] : null;
      const nw = fixSale.newId ? db.stock.find(x => x.id === fixSale.newId) : null;
      let body;
      if (!item) {
        body = `<div class="text-xs text-zinc-600 mb-2">Какая позиция в чеке указана неверно?</div>
          <div class="space-y-2">${sale.items.map((it, i) => {
            const blocked = (it.returnedQty || 0) > 0;
            return `<button ${blocked ? 'disabled' : ''} onclick="fixSale.idx=${i}; fixSale.price=${it.isGift ? 0 : Math.round(it.lineTotal / it.qty)}; renderFixSale()" class="w-full text-left p-3 rounded-xl border border-zinc-200 hover:border-blue-400 hover:bg-blue-50/40 cursor-pointer">
              <div class="flex justify-between gap-3"><span class="text-sm font-semibold text-zinc-900">${escH(it.title)}${it.qty > 1 ? ' ×' + it.qty : ''}</span><span class="text-sm font-bold num whitespace-nowrap">${fmt(it.lineTotal)}</span></div>
              <div class="text-[11px] text-zinc-500 font-mono mt-0.5">${escH(it.imei)}${blocked ? ' • <span class="font-sans text-rose-600">по позиции был возврат — исправить нельзя</span>' : ''}</div>
            </button>`; }).join('')}</div>`;
      } else {
        const need = item.qty - (item.returnedQty || 0);
        const list = fixSaleCandidates(sale, item, fixSale.q);
        body = `
          <div class="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs">
            <div class="text-rose-700 font-semibold">В чеке сейчас (неверно):</div>
            <div class="text-zinc-900 font-semibold mt-0.5">${escH(item.title)}${need > 1 ? ' ×' + need : ''}</div>
            <div class="font-mono text-zinc-500">${escH(item.imei)}</div>
            <div class="text-zinc-500 mt-1">→ вернётся на склад</div>
          </div>
          <div class="mt-3">
            <label class="block text-[11px] font-semibold text-zinc-500 mb-1">Что на самом деле продали — сканируйте IMEI или найдите</label>
            <input id="fix-q" value="${escH(fixSale.q)}" oninput="fixSale.q=this.value; fixSale.newId=null; renderFixSaleList()" placeholder="IMEI, модель, штрихкод…" class="w-full px-3 py-2.5 text-sm border border-zinc-300 rounded-xl" />
            <div id="fix-list" class="mt-2 max-h-56 overflow-y-auto divide-y divide-zinc-100 border border-zinc-200 rounded-xl">${fixListHtml(list)}</div>
          </div>
          ${nw ? `
          <div class="mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
            <div class="text-emerald-700 font-semibold">Будет в чеке (правильно):</div>
            <div class="text-zinc-900 font-semibold mt-0.5">${escH(nw.title)}${need > 1 ? ' ×' + need : ''}</div>
            <div class="font-mono text-zinc-500">${escH(nw.imei)}</div>
            <div class="text-zinc-500 mt-1">→ спишется со склада • закуп ${fmt(nw.cost)} • цена на складе ${fmt(nw.retail)}</div>
          </div>
          <div class="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label class="block text-[11px] font-semibold text-zinc-500 mb-1">Цена за 1 шт. в чеке (₸)</label>
              <input id="fix-price" type="number" min="0" inputmode="numeric" value="${fixSale.price}" ${!cashOnly || item.isGift ? 'disabled' : ''} oninput="fixSale.price=Math.max(0, Math.round(Number(this.value)||0)); updateFixSummary()" class="w-full px-3 py-2 text-sm font-bold border border-zinc-300 rounded-xl num disabled:bg-zinc-50" />
              ${cashOnly && !item.isGift ? `<div class="flex gap-1.5 mt-1.5"><button onclick="fixSale.price=${Math.round(item.lineTotal / item.qty)}; renderFixSale()" class="px-2 py-1 rounded-lg bg-zinc-100 text-[11px] font-semibold cursor-pointer">как в чеке</button><button onclick="fixSale.price=${nw.retail}; renderFixSale()" class="px-2 py-1 rounded-lg bg-zinc-100 text-[11px] font-semibold cursor-pointer">цена склада</button></div>`
                : `<div class="text-[11px] text-zinc-500 mt-1">${item.isGift ? 'Позиция была подарком — остаётся 0 ₸.' : 'Чек оплачен через банк — сумма остаётся прежней, меняется только товар.'}</div>`}
            </div>
            <div>
              <label class="block text-[11px] font-semibold text-zinc-500 mb-1">Причина *</label>
              <input id="fix-reason" value="${escH(fixSale.reason)}" oninput="fixSale.reason=this.value" placeholder="Продавец пробил не ту модель" class="w-full px-3 py-2 text-sm border border-zinc-300 rounded-xl" />
            </div>
          </div>
          <div id="fix-summary" class="mt-3"></div>` : ''}`;
      }
      openGenModal(`${modalHead('Исправить чек ' + escH(sale.num || sale.id), `${escH(sale.clientName)} • ${escH(sale.date)} • продавец ${escH(sale.sellerName)}`)}
        <div class="p-5">
          ${body}
          <div class="flex flex-wrap justify-between gap-2 pt-4 mt-4 border-t border-zinc-100">
            ${item ? `<button onclick="fixSale.idx=null; fixSale.newId=null; fixSale.q=''; renderFixSale()" class="px-3.5 py-2 rounded-xl border border-zinc-300 text-xs font-semibold cursor-pointer">← Другая позиция</button>` : '<span></span>'}
            <div class="flex gap-2">
              <button onclick="closeGenModal()" class="px-4 py-2 rounded-xl border border-zinc-300 text-xs font-semibold cursor-pointer">Отмена</button>
              ${nw ? `<button onclick="applyFixSale()" class="px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-bold cursor-pointer">Исправить чек</button>` : ''}
            </div>
          </div>
        </div>`);
      if (item && !nw) setTimeout(() => { const i = $('fix-q'); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 50);
      updateFixSummary();
    }
    function fixListHtml(list) {
      if (!list.length) return '<div class="p-4 text-center text-xs text-zinc-400">Подходящих товаров на складе нет</div>';
      return list.map(x => `<button onclick="pickFixItem('${x.id}')" class="w-full text-left px-3 py-2.5 flex justify-between gap-3 hover:bg-blue-50/50 cursor-pointer ${fixSale.newId === x.id ? 'bg-blue-50' : ''}">
        <span class="min-w-0"><span class="block text-[13px] font-semibold text-zinc-900 leading-snug">${escH(x.title)}${x.cond === 'used' ? ' <span class="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">Б/У</span>' : ''}</span><span class="block text-[11px] font-mono text-zinc-500 truncate">${escH(x.imei)} • ост. ${x.qty}</span></span>
        <span class="text-xs font-bold num whitespace-nowrap">${fmt(x.retail)}</span></button>`).join('');
    }
    function renderFixSaleList() {
      const sale = db.sales.find(s => s.id === fixSale.saleId);
      const item = sale.items[fixSale.idx];
      const list = fixSaleCandidates(sale, item, fixSale.q);
      // сканер: точное совпадение IMEI/штрихкода — сразу выбираем
      const q = fixSale.q.trim();
      const exact = q.length >= 8 ? list.filter(x => x.imei === q || x.imei2 === q || x.sku === q) : [];
      if (exact.length === 1) return pickFixItem(exact[0].id);
      $('fix-list').innerHTML = fixListHtml(list);
    }
    function pickFixItem(id) {
      fixSale.newId = id;
      renderFixSale();
    }
    function updateFixSummary() {
      const box = $('fix-summary');
      if (!box || !fixSale.newId) return;
      const sale = db.sales.find(s => s.id === fixSale.saleId);
      const item = sale.items[fixSale.idx];
      const nw = db.stock.find(x => x.id === fixSale.newId);
      const need = item.qty - (item.returnedQty || 0);
      const cashOnly = sale.payMode === 'cash' && !item.isGift;
      const newLine = cashOnly ? fixSale.price * need : item.lineTotal;
      const newTotal = cashOnly ? sale.totalPaid - item.lineTotal + newLine : sale.totalPaid;
      const oldProfit = item.lineTotal - (item.cost || 0) * need, newProfit = newLine - (nw.cost || 0) * need;
      box.innerHTML = `<div class="p-3 rounded-xl bg-zinc-50 border border-zinc-200 text-xs space-y-1">
        <div class="flex justify-between"><span class="text-zinc-500">Сумма чека</span><b class="num">${fmt(sale.totalPaid)} → ${fmt(newTotal)}</b></div>
        <div class="flex justify-between"><span class="text-zinc-500">Прибыль по позиции</span><b class="num ${newProfit < 0 ? 'text-rose-600' : 'text-emerald-700'}">${fmt(oldProfit)} → ${fmt(newProfit)}</b></div>
        ${cashOnly && newTotal !== sale.totalPaid ? `<div class="text-amber-700 pt-1">Сумма чека изменится на ${fmt(newTotal - sale.totalPaid)} — проверьте, совпадает ли с деньгами в кассе.</div>` : ''}
      </div>`;
    }
    function applyFixSale() {
      const sale = db.sales.find(s => s.id === fixSale.saleId);
      const item = sale && sale.items[fixSale.idx];
      const nw = fixSale.newId && db.stock.find(x => x.id === fixSale.newId);
      if (!sale || !item || !nw) return;
      const reason = (fixSale.reason || '').trim();
      if (!reason) { $('fix-reason').focus(); return notify('Укажите причину исправления', true); }
      const need = item.qty - (item.returnedQty || 0);
      if ((item.returnedQty || 0) > 0) return notify('По позиции был возврат — исправить нельзя', true);
      if (nw.qty < need) return notify('На складе недостаточно выбранного товара', true);
      const cashOnly = sale.payMode === 'cash' && !item.isGift;
      const before = { title: item.title, imei: item.imei, lineTotal: item.lineTotal, cost: item.cost };
      // 1) неверный товар — обратно на склад
      const old = db.stock.find(x => x.id === item.stockId);
      if (old) old.qty += need;
      else db.stock.unshift({ id: uid('s'), cat: item.cat, title: item.title, meta: 'Возвращён при исправлении чека', cond: item.cond, color: '', battery: item.battery || 100, imei: item.imei, imei2: item.imei2 || '', serial: item.serial || '', qty: need, cost: item.cost || 0, retail: Math.round(item.lineTotal / item.qty) || 0, allowGift: false, photo: '', addedAt: nowStr(), addedBy: sessionUser.name, ts: Date.now() });
      // 2) правильный товар — со склада
      nw.qty -= need;
      // 3) переписываем позицию чека
      Object.assign(item, { stockId: nw.id, title: nw.title, imei: nw.imei, imei2: nw.imei2 || '', serial: nw.serial || '', cat: nw.cat, cond: nw.cond, battery: nw.battery || 100, cost: nw.cost || 0 });
      if (cashOnly) item.lineTotal = fixSale.price * need;
      sale.baseTotal = sale.items.reduce((s, i) => s + (i.isGift ? 0 : i.lineTotal), 0);
      if (cashOnly) { sale.totalPaid = sale.baseTotal; sale.cashPaid = sale.baseTotal; }
      sale.totalCost = sale.items.reduce((s, i) => s + (i.cost || 0) * i.qty, 0);
      sale.corrections = sale.corrections || [];
      sale.corrections.push({ at: nowStr(), by: sessionUser.name, reason, from: before.title + ' [' + before.imei + ']', to: nw.title + ' [' + nw.imei + ']', oldLine: before.lineTotal, newLine: item.lineTotal });
      sale.correctedAt = nowStr();
      const text = `Продавец ${sale.sellerName}: в чеке было «${before.title}» [${before.imei}], фактически продан «${nw.title}» [${nw.imei}]. ${before.lineTotal !== item.lineTotal ? `Сумма позиции ${fmt(before.lineTotal)} → ${fmt(item.lineTotal)}. ` : ''}Причина: ${reason}. Исправил: ${sessionUser.name}`;
      logEvent('sales', `Исправление чека ${sale.num || sale.id}`, text);
      sendTelegramSaleNotification(`✏️ Исправлен чек ${sale.num || sale.id}\n${text}`);
      fixSale = null;
      closeGenModal();
      renderSalesHistory();
      notify('Чек исправлен, склад пересчитан');
      openGenModal(`${modalHead('Чек исправлен', escH(sale.num || sale.id))}
        <div class="p-5 space-y-3">
          <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">${escH(text)}</div>
          <p class="text-xs text-zinc-500">Распечатайте клиенту новый чек и гарантийный талон с правильным IMEI, старый — заберите.</p>
          <div class="flex justify-end gap-2">
            <button onclick="closeGenModal()" class="px-4 py-2 rounded-xl border border-zinc-300 text-xs font-semibold cursor-pointer">Готово</button>
            <button onclick="closeGenModal(); openPrintReceipt(db.sales.find(x => x.id === '${sale.id}'))" class="px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-bold cursor-pointer">Печать нового чека</button>
          </div>
        </div>`);
    }

