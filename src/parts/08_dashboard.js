
    // ======================================================================
    //  ГЛАВНАЯ: СВОДКА ДЛЯ НАЧАЛЬНИКА (удобно смотреть с телефона)
    // ======================================================================
    function salesIn(from, to) { return db.sales.filter(s => (s.isoDate || '') >= from && (s.isoDate || '') <= to); }
    function returnsIn(from, to) { return (db.returns || []).filter(r => (r.isoDate || '') >= from && (r.isoDate || '') <= to); }

    function animateCount(el, target, formatter) {
      const start = performance.now(), dur = 700;
      const step = now => {
        const p = Math.min(1, (now - start) / dur);
        const e = 1 - Math.pow(1 - p, 3);
        el.textContent = formatter(target * e);
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }

    function renderDashboard() {
      const t = todayIso(), ms = monthStartIso();
      const h = new Date().getHours();
      $('dash-greeting').textContent = (h < 5 ? 'Доброй ночи' : h < 12 ? 'Доброе утро' : h < 18 ? 'Добрый день' : 'Добрый вечер') + ', ' + sessionUser.name.split(' ')[0];
      $('dash-date').textContent = new Date().toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

      const today = calculateNetMetrics(salesIn(t, t), returnsIn(t, t));
      const month = calculateNetMetrics(salesIn(ms, t), returnsIn(ms, t));
      const inStock = db.stock.filter(x => x.qty > 0 && !x.defect);
      const units = inStock.reduce((s, x) => s + x.qty, 0);
      const stockCost = inStock.reduce((s, x) => s + x.qty * (x.cost || 0), 0);
      const stockRetail = inStock.reduce((s, x) => s + x.qty * (x.retail || 0), 0);
      const debt = totalSupplierDebt();
      const todayCount = salesIn(t, t).length;

      const kpis = [
        { l: 'Выручка сегодня', v: today.grossRevenue - today.totalRefunds, s: `${todayCount} ${plural(todayCount, 'чек', 'чека', 'чеков')}`, money: true, accent: 'from-blue-600 to-cyan-500' },
        { l: 'Чистая прибыль сегодня', v: today.netProfit, s: 'после закупа, банков, возвратов', money: true, accent: 'from-emerald-500 to-teal-400', good: true },
        { l: 'Выручка за месяц', v: month.grossRevenue - month.totalRefunds, s: `прибыль ${fmtShort(month.netProfit)}`, money: true, accent: 'from-indigo-600 to-blue-500' },
        { l: 'Долг поставщикам', v: debt, s: debt > 0 ? 'нажмите, чтобы оплатить' : 'долгов нет', money: true, accent: debt > 0 ? 'from-rose-500 to-orange-400' : 'from-emerald-500 to-teal-400', click: "openSection('intake'); switchIntakeTab('suppliers')" },
        { l: 'Товаров на складе', v: units, s: `${inStock.length} ${plural(inStock.length, 'позиция', 'позиции', 'позиций')}`, money: false, accent: 'from-sky-500 to-blue-600', click: "openSection('stock')" },
        { l: 'Склад по закупу', v: stockCost, s: 'вложено в товар', money: true, accent: 'from-slate-600 to-slate-400' },
        { l: 'Склад по рознице', v: stockRetail, s: `потенциал +${fmtShort(stockRetail - stockCost)}`, money: true, accent: 'from-violet-600 to-fuchsia-500' },
        { l: 'Средний чек (месяц)', v: month.grossRevenue && salesIn(ms, t).length ? month.grossRevenue / salesIn(ms, t).length : 0, s: `${salesIn(ms, t).length} ${plural(salesIn(ms, t).length, 'продажа', 'продажи', 'продаж')}`, money: true, accent: 'from-amber-500 to-orange-400' }
      ];
      $('dash-kpis').innerHTML = kpis.map((k, i) => `
        <div class="card kpi p-4 ${k.click ? 'card-hover cursor-pointer' : ''}" ${k.click ? `onclick="${k.click}"` : ''}>
          <div class="flex items-center gap-2"><span class="w-1.5 h-5 rounded-full bg-gradient-to-b ${k.accent}"></span><span class="text-[11px] font-semibold text-zinc-500">${k.l}</span></div>
          <div id="kpi-v-${i}" class="text-lg sm:text-xl font-extrabold text-zinc-900 mt-1.5 num ${k.good && k.v < 0 ? 'text-rose-600' : ''}">0</div>
          <div class="text-[11px] text-zinc-400 mt-0.5 truncate">${k.s}</div>
        </div>`).join('');
      kpis.forEach((k, i) => animateCount($('kpi-v-' + i), k.v, v => k.money ? fmt(v) : Math.round(v) + ' шт.'));

      renderDashChart();

      // Требует внимания
      const alerts = [];
      const pending = db.users.filter(u => u.status === 'pending');
      if (pending.length) alerts.push({ c: 'amber', t: `${pending.length} ${plural(pending.length, 'заявка', 'заявки', 'заявок')} сотрудников`, s: pending.map(u => u.name).join(', '), a: "openSection('employees')" });
      const drafts = db.docs.filter(d => d.status === 'draft' && (d.lines || []).length);
      if (drafts.length) alerts.push({ c: 'blue', t: `${drafts.length} ${plural(drafts.length, 'непроведённая накладная', 'непроведённые накладные', 'непроведённых накладных')}`, s: 'товар ещё не на складе', a: "openSection('intake'); switchIntakeTab('journal')" });
      if (debt > 0) {
        const top = db.suppliers.map(s => ({ s, d: supplierBalance(s.id).debt })).filter(x => x.d > 0).sort((a, b) => b.d - a.d)[0];
        alerts.push({ c: 'rose', t: `Долг поставщикам ${fmt(debt)}`, s: top ? `больше всего: ${top.s.name} — ${fmt(top.d)}` : '', a: "openSection('intake'); switchIntakeTab('suppliers')" });
      }
      const low = db.stock.filter(x => x.cat !== 'iphone' && x.qty > 0 && x.qty <= 2);
      if (low.length) alerts.push({ c: 'amber', t: `Заканчивается ${low.length} ${plural(low.length, 'аксессуар', 'аксессуара', 'аксессуаров')}`, s: low.slice(0, 3).map(x => `${x.title} (${x.qty})`).join(', '), a: "openSection('stock')" });
      const openShifts = Object.keys(db.shifts || {}).map(id => db.users.find(u => u.id === id)).filter(Boolean);
      if (openShifts.length) alerts.push({ c: 'emerald', t: `Открытые смены: ${openShifts.length}`, s: openShifts.map(u => `${u.name} (с ${(db.shifts[u.id].openedAt || '').split(' ')[1] || ''})`).join(', '), a: '' });
      const noCost = db.stock.filter(x => x.qty > 0 && !x.cost);
      if (noCost.length) alerts.push({ c: 'rose', t: `${noCost.length} ${plural(noCost.length, 'товар', 'товара', 'товаров')} без закупочной цены`, s: 'прибыль по ним считается неверно', a: "openSection('stock')" });
      const colors = { amber: 'bg-amber-50 border-amber-200 text-amber-900', blue: 'bg-blue-50 border-blue-200 text-blue-900', rose: 'bg-rose-50 border-rose-200 text-rose-900', emerald: 'bg-emerald-50 border-emerald-200 text-emerald-900' };
      $('dash-alerts').innerHTML = alerts.length ? alerts.map(a => `
        <div class="p-3 rounded-xl border ${colors[a.c]} ${a.a ? 'cursor-pointer hover:brightness-[.98]' : ''} text-xs" ${a.a ? `onclick="${a.a}"` : ''}>
          <div class="font-bold">${escH(a.t)}</div>${a.s ? `<div class="opacity-80 mt-0.5 line-clamp-2">${escH(a.s)}</div>` : ''}
        </div>`).join('')
        : `<div class="p-6 text-center"><div class="w-11 h-11 mx-auto rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-xl mb-2">✓</div><div class="text-xs font-semibold text-zinc-700">Всё в порядке</div><div class="text-[11px] text-zinc-400">Нет задач, требующих внимания</div></div>`;

      // Последние продажи
      const recent = db.sales.slice(0, 6);
      $('dash-recent').innerHTML = recent.length ? recent.map(s => `
        <div class="py-2.5 flex items-center justify-between gap-3 text-xs">
          <div class="min-w-0"><div class="font-semibold text-zinc-900 truncate">${escH(s.items.map(i => i.title).join(', '))}</div>
            <div class="text-[11px] text-zinc-500">${escH(s.num || s.id)} • ${escH((s.date || '').split(' ')[1] || '')} ${escH(isoToRu(s.isoDate))} • ${escH(s.sellerName)}</div></div>
          <div class="text-right shrink-0"><div class="font-bold text-zinc-900 num">${fmt(s.totalPaid)}</div><div class="text-[10px] text-zinc-400">${escH(s.payMode === 'cash' ? 'нал/перевод' : s.payMode === 'bank' ? 'рассрочка' : 'сложная')}</div></div>
        </div>`).join('') : '<div class="py-8 text-center text-xs text-zinc-400">Продаж пока нет</div>';

      // Склад по категориям
      const cats = [
        { l: 'iPhone новые', f: x => x.cat === 'iphone' && x.cond === 'new' },
        { l: 'iPhone Б/У', f: x => x.cat === 'iphone' && x.cond === 'used' },
        { l: 'Аксессуары', f: x => x.cat === 'accessory' },
        { l: 'Другие устройства', f: x => x.cat === 'other' }
      ].map(c => { const it = inStock.filter(c.f); return { ...c, u: it.reduce((s, x) => s + x.qty, 0), v: it.reduce((s, x) => s + x.qty * (x.retail || 0), 0) }; });
      const maxV = Math.max(1, ...cats.map(c => c.v));
      $('dash-stock').innerHTML = cats.map(c => `
        <div>
          <div class="flex items-center justify-between text-xs mb-1"><span class="font-semibold text-zinc-700">${c.l}</span><span class="text-zinc-500 num">${c.u} шт. • <b class="text-zinc-900">${fmtShort(c.v)}</b></span></div>
          <div class="h-2 rounded-full bg-zinc-100 overflow-hidden"><div class="h-full rounded-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-all duration-700" style="width:${Math.max(c.v ? 3 : 0, c.v / maxV * 100)}%"></div></div>
        </div>`).join('');
    }

    function renderDashChart() {
      const days = [];
      for (let i = 13; i >= 0; i--) {
        const iso = daysAgoIso(i);
        const m = calculateNetMetrics(salesIn(iso, iso), returnsIn(iso, iso));
        days.push({ iso, v: m.grossRevenue - m.totalRefunds, n: salesIn(iso, iso).length });
      }
      const total = days.reduce((s, d) => s + d.v, 0);
      $('dash-chart-total').innerHTML = `<div class="text-lg font-extrabold text-zinc-900 num">${fmt(total)}</div><div class="text-[11px] text-zinc-500">за 14 дней</div>`;
      const W = 700, H = 220, padL = 8, padR = 8, padT = 14, padB = 26;
      const max = Math.max(1, ...days.map(d => d.v));
      const niceMax = (() => { const p = Math.pow(10, Math.floor(Math.log10(max))); return Math.ceil(max / p) * p; })();
      const bw = (W - padL - padR) / days.length;
      const barW = Math.max(6, bw - 8);
      const y = v => padT + (H - padT - padB) * (1 - v / niceMax);
      const grid = [0.5, 1].map(f => `<line x1="${padL}" x2="${W - padR}" y1="${y(niceMax * f)}" y2="${y(niceMax * f)}" stroke="#e5eaf3" stroke-dasharray="3 4"/><text x="${W - padR}" y="${y(niceMax * f) - 4}" text-anchor="end" font-size="10" fill="#8193b5">${fmtShort(niceMax * f)}</text>`).join('');
      const bars = days.map((d, i) => {
        const x = padL + i * bw + (bw - barW) / 2;
        const top = y(Math.max(0, d.v));
        const hgt = Math.max(d.v > 0 ? 3 : 0, (H - padB) - top);
        const r = Math.min(4, barW / 2, hgt);
        const isToday = i === days.length - 1;
        const path = hgt > 0 ? `M${x},${H - padB} L${x},${top + r} Q${x},${top} ${x + r},${top} L${x + barW - r},${top} Q${x + barW},${top} ${x + barW},${top + r} L${x + barW},${H - padB} Z` : '';
        const [yy, mm, dd] = d.iso.split('-');
        return `<g class="bar-col" data-i="${i}">
          <rect x="${padL + i * bw}" y="${padT}" width="${bw}" height="${H - padT - padB + 4}" fill="transparent"/>
          ${path ? `<path class="bar" d="${path}" fill="${isToday ? 'url(#barGradToday)' : 'url(#barGrad)'}"/>` : `<rect x="${x}" y="${H - padB - 1}" width="${barW}" height="1" fill="#d6deec"/>`}
          ${i % 2 === (days.length - 1) % 2 ? `<text x="${x + barW / 2}" y="${H - 8}" text-anchor="middle" font-size="10" fill="${isToday ? '#1d4ed8' : '#8193b5'}" font-weight="${isToday ? 700 : 400}">${dd}.${mm}</text>` : ''}
        </g>`;
      }).join('');
      $('dash-chart').innerHTML = `
        <svg viewBox="0 0 ${W} ${H}" class="w-full h-auto select-none" role="img" aria-label="Выручка по дням за 14 дней">
          <defs>
            <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3b82f6"/><stop offset="1" stop-color="#93c5fd"/></linearGradient>
            <linearGradient id="barGradToday" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d4ed8"/><stop offset="1" stop-color="#22d3ee"/></linearGradient>
          </defs>
          ${grid}
          <line x1="${padL}" x2="${W - padR}" y1="${H - padB}" y2="${H - padB}" stroke="#d6deec"/>
          ${bars}
        </svg>
        <div id="dash-tip" class="chart-tip absolute opacity-0 px-3 py-2 rounded-xl bg-zinc-900 text-white text-[11px] shadow-xl whitespace-nowrap" style="top:0;left:0"></div>`;
      const svg = $('dash-chart').querySelector('svg');
      const tip = $('dash-tip');
      svg.querySelectorAll('.bar-col').forEach(g => {
        const show = () => {
          const d = days[+g.dataset.i];
          tip.innerHTML = `<div class="font-semibold">${new Date(d.iso + 'T12:00').toLocaleDateString('ru-RU', { weekday: 'short', day: 'numeric', month: 'short' })}</div><div class="num">${fmt(d.v)} • ${d.n} ${plural(d.n, 'чек', 'чека', 'чеков')}</div>`;
          const box = $('dash-chart').getBoundingClientRect();
          const r = g.getBoundingClientRect();
          tip.style.opacity = '1';
          const tw = tip.offsetWidth;
          tip.style.left = Math.min(box.width - tw, Math.max(0, r.left - box.left + r.width / 2 - tw / 2)) + 'px';
          tip.style.top = '-6px';
        };
        g.addEventListener('mouseenter', show);
        g.addEventListener('touchstart', show, { passive: true });
        g.addEventListener('mouseleave', () => tip.style.opacity = '0');
      });
    }
