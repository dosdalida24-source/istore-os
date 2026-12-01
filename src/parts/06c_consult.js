    // ======================================================================
    //  КОНСУЛЬТАНТ ВИТРИНЫ: отвечает по фактам — склад, цены, рассрочка,
    //  trade-in, сравнение, подбор, частые вопросы, база ответов владельца.
    //  Помнит модель из прошлого вопроса («а в синем?», «а в рассрочку?»).
    // ======================================================================
    const cctx = { f: null, lastGroups: [] };
    const C_COLORS = [
      [/черн|black|graphite|графит|midnight|space/, ['black', 'graphite', 'midnight', 'space black']],
      [/бел|white|starlight|cloud/, ['white', 'starlight', 'cloud white']],
      [/голуб|sky|mist/, ['sky blue', 'mist blue', 'blue']],
      [/син|blue|ultramarine|ультрамарин/, ['blue', 'deep blue', 'ultramarine', 'sky blue', 'mist blue']],
      [/оранж|orange|cosmic/, ['orange', 'cosmic orange']],
      [/бордов|бургунд|вишн|burgundy|красн|red/, ['burgundy', 'red']],
      [/зелен|green|sage|teal|мят/, ['green', 'sage', 'teal', 'alpine green']],
      [/розов|pink/, ['pink']],
      [/фиолет|лаванд|purple|lavender/, ['purple', 'lavender', 'deep purple']],
      [/золот|gold|desert|песоч/, ['gold', 'light gold', 'desert']],
      [/серебр|silver|натурал|natural|титан|titanium|сер(ый|ого|ом)\b/, ['silver', 'natural', 'titanium']],
      [/желт|yellow/, ['yellow']]
    ];
    const cn = t => String(t || '').toLowerCase().replace(/ё/g, 'е').replace(/айфон\w*/g, 'iphone').replace(/промакс/g, 'pro max').replace(/\bпро\b/g, 'pro').replace(/\bмакс\b/g, 'max').replace(/\bплюс\b/g, 'plus').replace(/\bэйр\b|\bаир\b/g, 'air').replace(/\bмини\b/g, 'mini');

    function cParse(raw) {
      const t = cn(raw);
      const f = {};
      const g = /(?:iphone\s*)?\b(1[1-9])(?!\s*(?:мес|%|шт|тыс|т\b|к\b|\d))\b/.exec(t);
      if (g && (/iphone/.test(t) || /\b1[1-9]\s*(pro|plus|air|mini|max|\b)/.test(t))) f.gen = g[1];
      if (/pro\s*max/.test(t)) f.tier = 'pro max'; else if (/\bpro\b/.test(t)) f.tier = 'pro'; else if (/\bplus\b/.test(t)) f.tier = 'plus'; else if (/\bair\b/.test(t)) f.tier = 'air'; else if (/\bmini\b/.test(t)) f.tier = 'mini'; else if (/обычн|базов|простой/.test(t)) f.tier = 'base';
      const st = /\b(64|128|256|512)\s*(gb|гб|г\b)?|\b([12])\s*(tb|тб|терабайт)/.exec(t);
      if (st) f.storage = st[1] ? st[1] + 'gb' : st[3] + 'tb';
      for (const [re, words] of C_COLORS) if (re.test(t)) { f.colors = words; f.colorWord = (re.exec(t) || [''])[0]; break; }
      if (/\bб\s*\/?\s*у\b|\bбу\b|used|подержан|не нов/.test(t)) f.cond = 'used'; else if (/\bнов(ый|ые|ая|ого|ых)\b|запечат/.test(t)) f.cond = 'new';
      if (/dual\s*e\s*sim|только\s*e\s*sim|без\s*(физ|сим)|\besim\b|есим|е-сим/.test(t) && !/sim\s*\+|физическ|nano|две\s*сим/.test(t)) f.sim = 'esim';
      else if (/физическ|nano|две\s*сим|сим[\s-]*карт|sim\s*\+|с\s*сим/.test(t)) f.sim = 'sim';
      const num = s => { let v = Number(String(s).replace(/[\s.,]/g, '')); return v; };
      const k = (v, unit) => (unit && /к|тыс|т/.test(unit)) || v < 5000 ? v * 1000 : v;
      const range = /от\s*([\d\s.,]+)\s*(к|тыс\w*|т)?\s*до\s*([\d\s.,]+)\s*(к|тыс\w*|т|млн)?/.exec(t);
      const upto = /(?:до|не дороже|дешевле|меньше|максимум|бюджет)\s*([\d\s.,]+)\s*(к|тыс\w*|т\b|млн)?/.exec(t);
      if (range) { f.min = k(num(range[1]), range[2] || range[4]); f.max = k(num(range[3]), range[4]); }
      else if (upto) { const v = num(upto[1]); f.max = upto[2] === 'млн' ? v * 1e6 : k(v, upto[2]); }
      if (f.max && /в месяц|ежемесяч|платеж/.test(t)) { f.monthly = f.max; delete f.max; }
      const mo = /(\d{1,2})\s*(мес|месяц)/.exec(t); if (mo) f.months = +mo[1];
      const bat = /(акб|батаре\w*|аккум\w*|емкост\w*|здоровье)[^\d]{0,12}(\d{2,3})|(\d{2,3})\s*%/.exec(t); if (bat) f.battery = +(bat[2] || bat[3]);
      if (/чехол|чехл|стекл|пленк|заряд|адаптер|кабел|провод|наушник|airpods|аирподс|эйрподс|блок пит|magsafe|магсейф|аксессуар|power\s*bank|павербанк|watch|часы/.test(t)) f.acc = true;
      return f;
    }
    const hasModelFilter = f => !!(f.gen || f.tier || f.storage || f.colors || f.cond || f.sim);

    function cUnits(f) {
      return db.stock.filter(x => x.qty > 0 && !x.defect).filter(x => {
        const tt = cn(x.title), meta = cn(x.meta);
        if (f.acc) return x.cat !== 'iphone';
        if (f.onlyPhones && x.cat !== 'iphone') return false;
        if (f.gen && !new RegExp('iphone\\s*' + f.gen + '(?!\\d)').test(tt)) return false;
        if (f.tier === 'pro max' && !/pro\s*max/.test(tt)) return false;
        if (f.tier === 'pro' && (!/\bpro\b/.test(tt) || /pro\s*max/.test(tt))) return false;
        if (f.tier === 'plus' && !/plus/.test(tt)) return false;
        if (f.tier === 'air' && !/\bair\b/.test(tt)) return false;
        if (f.tier === 'mini' && !/mini/.test(tt)) return false;
        if (f.tier === 'base' && /pro|plus|air|mini/.test(tt)) return false;
        if (f.storage && !tt.replace(/\s/g, '').includes(f.storage)) return false;
        if (f.colors && !f.colors.some(c => tt.includes(c) || cn(x.color).includes(c))) return false;
        if (f.cond && x.cond !== f.cond) return false;
        if (f.sim === 'esim' && !(/dual\s*esim|^esim|только esim/.test(meta) || (/esim/.test(meta) && !/sim\s*\+/.test(meta)))) return false;
        if (f.sim === 'sim' && !/sim\s*\+|nano|dual\s*sim(?!\s*e)/.test(meta)) return false;
        if (f.max && x.retail > f.max) return false;
        if (f.min && x.retail < f.min) return false;
        if ((f.gen || f.tier || f.storage || f.colors) && x.cat !== 'iphone') return false;
        return true;
      });
    }
    function cGroup(units) {
      const m = new Map();
      units.forEach(x => {
        const key = [x.cat, x.title, x.cond, x.cond === 'used' ? x.id : ''].join('|');
        const sim = x.cat === 'iphone' ? ((x.meta || '').split(' • ').find(s => /sim/i.test(s)) || '').trim() : '';
        let g = m.get(key);
        if (!g) { g = { ...x, qty: 0, min: x.retail, max: x.retail, vars: {} }; m.set(key, g); }
        g.qty += x.qty; g.min = Math.min(g.min, x.retail); g.max = Math.max(g.max, x.retail);
        const v = g.vars[sim] || (g.vars[sim] = { sim, qty: 0, min: x.retail, max: x.retail });
        v.qty += x.qty; v.min = Math.min(v.min, x.retail); v.max = Math.max(v.max, x.retail);
      });
      return [...m.values()].sort((a, b) => a.min - b.min);
    }
    // Ищем; если точного нет — ослабляем фильтры по очереди
    function cSearch(f) {
      let g = cGroup(cUnits(f));
      if (g.length) return { groups: g, relaxed: '' };
      const steps = [['colors', 'другого цвета'], ['sim', 'с другим типом SIM'], ['storage', 'с другой памятью'], ['cond', 'в другом состоянии'], ['tier', 'другой модификации']];
      const ff = { ...f };
      const dropped = [];
      for (const [k, label] of steps) {
        if (!ff[k]) continue;
        delete ff[k]; dropped.push(label);
        g = cGroup(cUnits(ff));
        if (g.length) return { groups: g, relaxed: dropped.join(', ') };
      }
      return { groups: [], relaxed: '' };
    }

    const cPrice = g => g.min === g.max ? fmt(g.min) : 'от ' + fmt(g.min);
    function cWa(text) {
      const d = (db.storefrontCfg.phone || '').replace(/\D/g, '');
      return d.length >= 10 ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : '';
    }
    function cCard(g) {
      const vars = Object.values(g.vars || {}).filter(v => v.sim);
      const badge = g.cat === 'iphone' ? (g.cond === 'used' ? `Б/У${g.battery ? ' • АКБ ' + g.battery + '%' : ''} • 3 мес.` : 'Новый • 12 мес.') : 'Аксессуар';
      const wa = cWa(`Здравствуйте! Интересует ${g.title}${vars.length === 1 ? ' (' + vars[0].sim + ')' : ''}, ${cPrice(g)}. Есть в наличии?`);
      const q = encodeURIComponent(g.title);
      return `<div class="mt-2 rounded-xl bg-white/[0.06] border border-white/10 p-2.5">
        <div class="flex items-start justify-between gap-2"><div class="min-w-0"><div class="text-[13px] font-semibold text-white leading-snug">${escH(g.title)}</div><div class="text-[11px] text-blue-200/70">${escH(badge)} • ${g.qty} шт.</div></div><div class="text-[13px] font-bold text-white whitespace-nowrap num">${cPrice(g)}</div></div>
        ${vars.length > 1 ? `<div class="mt-1.5 space-y-0.5">${vars.map(v => `<div class="flex justify-between text-[11px] text-blue-100/80"><span>${escH(v.sim)}</span><span class="num">${v.qty} шт. • ${v.min === v.max ? fmt(v.min) : 'от ' + fmt(v.min)}</span></div>`).join('')}</div>` : vars.length === 1 ? `<div class="text-[11px] text-blue-100/70 mt-0.5">${escH(vars[0].sim)}</div>` : ''}
        <div class="flex flex-wrap gap-1.5 mt-2">
          ${wa ? `<a href="${wa}" target="_blank" rel="noopener" class="px-2.5 py-1 rounded-lg bg-emerald-500/90 text-white text-[11px] font-semibold">Заказать в WhatsApp</a>` : ''}
          ${g.cat === 'iphone' ? `<button onclick="sendQuickAiQuestion(decodeURIComponent('${q}') + ' в рассрочку')" class="px-2.5 py-1 rounded-lg sf-chip text-[11px] font-semibold cursor-pointer">Рассрочка</button>` : ''}
        </div></div>`;
    }
    function cList(groups, limit = 4) {
      const shown = groups.slice(0, limit).map(cCard).join('');
      return shown + (groups.length > limit ? `<div class="text-[11px] text-blue-200/60 mt-2">…и ещё ${groups.length - limit} — посмотрите каталог</div>` : '');
    }
    const P = t => `<div>${escH(t).replace(/\n/g, '<br>')}</div>`;

    // ---------- данные для расчётов (у посетителя — из публичного каталога) ----------
    function cBanks() {
      if (Array.isArray(db.storefrontCfg.banks) && db.storefrontCfg.banks.length) return db.storefrontCfg.banks;
      return Object.values(db.bankRates || {}).map(b => ({ label: b.label, markup: Number(b.markup) || 0 }));
    }
    function cTiRows() {
      if (Array.isArray(db.storefrontCfg.tiRows)) return db.storefrontCfg.tiRows;
      if (db.tradeIn && db.tradeIn.rows) return db.tradeIn.rows;
      return null;
    }
    function monthsOf(label) { const m = /(\d+)\s*мес/.exec(label || ''); return m ? +m[1] : 0; }
    function cInstallment(price, months) {
      return cBanks().filter(b => monthsOf(b.label)).filter(b => !months || monthsOf(b.label) === months).map(b => {
        const total = Math.round(price * (1 + b.markup / 100)), mo = monthsOf(b.label);
        return { label: b.label, total, monthly: Math.ceil(total / mo), months: mo };
      }).sort((a, b) => a.monthly - b.monthly);
    }

    // ---------- справка по моделям (общие факты линейки) ----------
    function cModelInfo(gen, tier) {
      gen = +gen || 0;
      const out = [];
      if (tier === 'pro max') out.push('самый большой экран и самая долгая батарея в линейке, камера уровня Pro с увеличенным телеобъективом');
      else if (tier === 'pro') out.push('Pro-камера с телеобъективом, экран 120 Гц ProMotion, компактнее Pro Max');
      else if (tier === 'plus') out.push('большой экран и долгая батарея по цене ниже Pro');
      else if (tier === 'air') out.push('самый тонкий и лёгкий iPhone, одна основная камера');
      else if (tier === 'mini') out.push('самый компактный iPhone');
      else out.push('базовая модель — оптимальна по цене, отличная для повседневных задач');
      if (gen >= 15) out.push('разъём USB-C');
      if (gen >= 16) out.push('кнопка управления камерой');
      if (gen >= 17 && tier !== 'pro' && tier !== 'pro max') out.push('экран 120 Гц уже и в базовой версии');
      if (gen && gen <= 14) out.push('разъём Lightning');
      return out.join('; ');
    }

    // ---------- главный ответ ----------
    function consultReply(raw) {
      const t = cn(raw).trim();
      const cfg = db.storefrontCfg;
      const has = re => re.test(t);
      let f = cParse(raw);
      const followUp = !f.gen && !f.acc && cctx.f && (/^(а|и|ещё|еще|тогда|а если|а есть)\b/.test(t) || (hasModelFilter(f) && t.split(/\s+/).length <= 5) || has(/рассроч|в месяц|кредит|сколько стоит|цена/));
      if (followUp) f = { ...cctx.f, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v != null)) };
      const chips = [];
      let html = '';

      // база ответов владельца
      for (const item of (cfg.faq || [])) {
        const keys = String(item.q || '').split(',').map(k => cn(k).trim()).filter(Boolean);
        if (keys.some(k => t.includes(k))) return { html: P(item.a), chips: ['Что в наличии?', 'Рассрочка', 'Адрес и график'] };
      }

      if (/^(привет|здравств|салем|сәлем|добрый|доброе|хай|hello|hi)\b/.test(t) && t.length < 25) {
        return { html: P(`Здравствуйте! Я консультант ${cfg.brandName || 'магазина'}. Подскажу наличие и цены, посчитаю рассрочку, оценю ваш телефон в trade-in и помогу выбрать модель.`), chips: ['Что в наличии?', 'Самый дешёвый iPhone', 'Рассрочка', 'Оценить мой телефон'] };
      }
      if (/спасибо|рахмет|благодар/.test(t)) return { html: P('Пожалуйста! Если появятся вопросы — пишите. Будем рады видеть вас в магазине.'), chips: ['Адрес и график', 'Что в наличии?'] };
      if (/(закуп|себестоим|маржа|наценк\w* магаз|комисси\w* банк|прибыл)/.test(t)) return { html: P('Внутренние условия магазина не раскрываются. Могу подсказать цену любой модели и посчитать рассрочку.'), chips: ['Что в наличии?', 'Рассрочка'] };

      // TRADE-IN
      if (has(/trade|трейд|трэйд|выкуп|сдать|обмен|сколько дадите|сколько дашь|примете|принимаете|оцен/)) {
        const rows = cTiRows();
        if (!rows || cfg.tiPublic === false) return { html: P('Принимаем iPhone в trade-in и засчитываем в покупку нового. Точную цену назовём после осмотра в магазине — возьмите телефон с собой.'), chips: ['Адрес и график', 'Что в наличии?'] };
        if (!f.gen) { cctx.f = { ...f, _ti: true }; return { html: P('Назовите модель, память и ёмкость аккумулятора — например: «13 Pro 256, батарея 85%». Оценю по нашей таблице.'), chips: ['13 Pro 256 акб 85', '14 128 акб 90', '15 Pro 256 акб 88'] }; }
        const name = r => cn(r.model);
        let cand = rows.filter(r => new RegExp('iphone\\s*' + f.gen + '(?!\\d)').test(name(r)));
        if (f.tier === 'pro max') cand = cand.filter(r => /pro\s*max/.test(name(r)));
        else if (f.tier === 'pro') cand = cand.filter(r => /\bpro\b/.test(name(r)) && !/max/.test(name(r)));
        else if (f.tier === 'plus') cand = cand.filter(r => /plus/.test(name(r)));
        else if (!f.tier || f.tier === 'base') cand = cand.filter(r => !/pro|plus|air|mini/.test(name(r)));
        if (f.storage) cand = cand.filter(r => name(r).replace(/\s/g, '').includes(f.storage));
        if (f.sim) { const s = cand.filter(r => r.sim === (f.sim === 'esim' ? 'esim' : 'sim')); if (s.length) cand = s; }
        if (!cand.length) return { html: P('Эту модель по таблице не оцениваем онлайн — приходите, посмотрим телефон и назовём цену.'), chips: ['Адрес и график'] };
        const band = f.battery ? (f.battery < 70 ? -1 : f.battery <= 75 ? 0 : f.battery <= 80 ? 1 : f.battery <= 85 ? 2 : f.battery <= 90 ? 3 : f.battery <= 95 ? 4 : 5) : null;
        const fmtc = c => !c ? null : c.no ? 'не принимаем' : (c.min === c.max ? fmt(c.min) : `${fmt(c.min)} – ${fmt(c.max)}`);
        const lines = cand.slice(0, 6).map(r => {
          if (band === -1) return `${r.model}: при АКБ ниже 70% — цена по договорённости`;
          if (band != null) { const v = fmtc(r.prices[band]); return `${r.model}${r.sim !== 'any' ? ' (' + (r.sim === 'esim' ? 'eSIM' : 'SIM') + ')' : ''}: ${v || 'цена по договорённости'}`; }
          const vals = r.prices.slice(0, 6).filter(c => c && !c.no);
          if (!vals.length) return `${r.model}: цена по договорённости`;
          return `${r.model}: от ${fmt(Math.min(...vals.map(c => c.min)))} до ${fmt(Math.max(...vals.map(c => c.max)))} (зависит от АКБ)`;
        });
        cctx.f = f;
        html = P(`Примерная оценка trade-in${band != null && band >= 0 ? ` при АКБ ${f.battery}% (диапазон ${TI_COLS[band]})` : ''}:\n` + lines.map(l => '• ' + l).join('\n') + '\n\nСумму можно сразу зачесть в покупку нового телефона. Окончательная цена — после осмотра: корпус, экран, Face ID, iCloud.');
        return { html, chips: band == null ? [`${f.gen}${f.tier && f.tier !== 'base' ? ' ' + f.tier : ''} акб 85%`, 'Что в наличии?'] : ['Что можно взять с доплатой?', 'Адрес и график'] };
      }

      // РАССРОЧКА
      if (has(/рассроч|кредит|в месяц|ежемесяч|частями|долями|kaspi red|каспи ред|платеж/)) {
        const banks = cBanks();
        if (f.monthly) {
          const phones = cGroup(cUnits({ ...f, onlyPhones: true, monthly: undefined })).filter(g => g.cat === 'iphone');
          const ok = phones.filter(g => (cInstallment(g.min, f.months)[0] || {}).monthly <= f.monthly);
          if (!ok.length) return { html: P(`С платежом до ${fmt(f.monthly)} в месяц сейчас ничего не подходит. Попробуйте срок подольше или посмотрите Б/У.`), chips: ['iPhone Б/У', 'Самый дешёвый iPhone'] };
          return { html: P(`С платежом до ${fmt(f.monthly)} в месяц подойдут:`) + ok.slice(0, 4).map(g => { const best = cInstallment(g.min, f.months)[0]; return cCard(g) + `<div class="text-[11px] text-cyan-200 mt-1">≈ ${fmt(best.monthly)}/мес • ${escH(best.label)}</div>`; }).join(''), chips: ['Что в наличии?'] };
        }
        let target = null;
        if (hasModelFilter(f)) { const r = cSearch({ ...f, onlyPhones: true }); target = r.groups[0]; }
        else if (cctx.lastGroups && cctx.lastGroups.length) target = cctx.lastGroups[0];
        if (!target) {
          const list = banks.filter(b => monthsOf(b.label)).map(b => `• ${b.label} — +${b.markup}% к цене`).join('\n');
          return { html: P(`Оформляем рассрочку в магазине:\n${list || '• Kaspi, Halyk, Home Credit'}\n\nНапишите модель — посчитаю платёж в месяц. Например: «17 Pro 256 в рассрочку на 24 месяца».`), chips: ['17 Pro в рассрочку', '16 на 12 месяцев', 'Платёж до 30 000 в месяц'] };
        }
        const plans = cInstallment(target.min, f.months);
        if (!plans.length) return { html: P(`На ${f.months} мес. рассрочки нет. Доступные сроки: ${[...new Set(banks.map(b => monthsOf(b.label)).filter(Boolean))].sort((a, b) => a - b).join(', ')} мес.`), chips: [`${target.title} на 12 месяцев`] };
        cctx.f = { ...f }; cctx.lastGroups = [target];
        html = P(`${target.title} — ${fmt(target.min)} при оплате сразу.\nРассрочка:`) +
          `<div class="mt-2 rounded-xl border border-white/10 overflow-hidden">${plans.map(p => `<div class="flex justify-between gap-2 px-3 py-1.5 text-[12px] border-b border-white/5 last:border-0"><span class="text-blue-100">${escH(p.label)}</span><span class="text-white font-semibold num whitespace-nowrap">${fmt(p.monthly)}/мес <span class="text-blue-200/60 font-normal">• всего ${fmt(p.total)}</span></span></div>`).join('')}</div>` +
          P('\nОформление в магазине по удостоверению личности, решение банка — за несколько минут.');
        return { html, chips: ['Адрес и график', 'Можно ли без переплаты?', 'Что в наличии?'] };
      }

      // СРАВНЕНИЕ
      const models = [...cn(raw).matchAll(/(?:iphone\s*)?\b(1[1-9])\s*(pro\s*max|pro|plus|air|mini)?/g)].map(m => ({ gen: m[1], tier: (m[2] || '').replace(/\s+/, ' ') || 'base' }));
      if (models.length >= 2 && has(/или|vs|сравн|разниц|отлич|лучше|чем/)) {
        const [a, b] = models;
        const nm = x => `iPhone ${x.gen}${x.tier !== 'base' ? ' ' + x.tier.replace('pro max', 'Pro Max').replace('pro', 'Pro').replace('plus', 'Plus').replace('air', 'Air').replace('mini', 'mini') : ''}`;
        const price = x => { const g = cGroup(cUnits({ gen: x.gen, tier: x.tier, onlyPhones: true })); return g.length ? 'в наличии от ' + fmt(g[0].min) : 'сейчас нет в наличии'; };
        html = P(`${nm(a)}: ${cModelInfo(a.gen, a.tier)}.\n${price(a)}.\n\n${nm(b)}: ${cModelInfo(b.gen, b.tier)}.\n${price(b)}.\n\n${+a.gen !== +b.gen ? `${nm(+a.gen > +b.gen ? a : b)} — новее: быстрее процессор, лучше камера и дольше поддержка обновлений.` : 'Выбор зависит от размера экрана и камеры.'}`);
        cctx.f = { gen: a.gen, tier: a.tier };
        return { html, chips: [`${nm(a)} в рассрочку`, `${nm(b)} в рассрочку`, 'Что в наличии?'] };
      }

      // ПОДБОР
      if (has(/посовет|подбер|подскаж\w* какой|какой (лучше|выбрать|взять)|что лучше|для (фото|камер|игр|мам|пап|ребен|ребён|работ|видео|блог)|камер\w* лучш|батаре\w* (держ|долг)|компактн|маленьк|большой экран|недорог|бюджетн/)) {
        let pref = null, why = '';
        if (has(/фото|камер|видео|блог/)) { pref = u => /pro/i.test(u.title); why = 'Для съёмки лучше всего модели Pro и Pro Max — у них телеобъектив и лучшие сенсоры.'; }
        else if (has(/игр/)) { pref = u => /pro/i.test(u.title); why = 'Для игр — самые новые Pro: мощнее процессор и экран 120 Гц.'; }
        else if (has(/батаре|заряд держ|долг/)) { pref = u => /max|plus/i.test(u.title); why = 'Дольше всех держат Pro Max и Plus — у них самые ёмкие аккумуляторы.'; }
        else if (has(/компактн|маленьк/)) { pref = u => !/max|plus/i.test(u.title); why = 'Компактные — базовые модели и Pro (без Max).'; }
        else if (has(/большой экран/)) { pref = u => /max|plus/i.test(u.title); why = 'Самый большой экран — у Pro Max и Plus.'; }
        else if (has(/мам|пап|ребен|ребён|недорог|бюджет/)) { pref = () => true; why = 'Оптимально по цене — базовые модели прошлых лет и проверенные Б/У с гарантией.'; }
        let groups = cGroup(cUnits({ ...f, onlyPhones: true })).filter(g => !pref || pref(g));
        if (has(/недорог|бюджет|мам|пап|ребен|ребён/)) groups.sort((a, b) => a.min - b.min);
        else groups.sort((a, b) => (b.ts || 0) - (a.ts || 0) || b.min - a.min);
        cctx.lastGroups = groups;
        if (!groups.length) return { html: P(why + '\nСейчас подходящих в наличии нет — напишите нам, подскажем по поступлениям.'), chips: ['Что в наличии?'] };
        return { html: P(why + (f.max ? ` В бюджете до ${fmt(f.max)}:` : ' Из наличия:')) + cList(groups, 3), chips: ['Рассрочка', 'Сравнить 16 Pro и 17 Pro'] };
      }

      // АКСЕССУАРЫ
      if (f.acc) {
        const t2 = t;
        let groups = cGroup(cUnits({ acc: true }));
        const words = ['чехол', 'чехл', 'стекл', 'пленк', 'заряд', 'адаптер', 'кабел', 'провод', 'наушник', 'airpods', 'блок', 'magsafe', 'power'].filter(w => t2.includes(w));
        if (words.length) { const filt = groups.filter(g => words.some(w => cn(g.title).includes(w.replace('чехл', 'чехол')) || cn(g.title).includes(w))); if (filt.length) groups = filt; }
        if (f.gen) { const m = groups.filter(g => cn(g.title).includes(f.gen)); if (m.length) groups = m; }
        if (f.max) groups = groups.filter(g => g.min <= f.max);
        cctx.lastGroups = groups;
        if (!groups.length) return { html: P('Таких аксессуаров сейчас нет в наличии. Напишите, что нужно — привезём под заказ.'), chips: ['Что в наличии?'] };
        return { html: P('Аксессуары в наличии:') + cList(groups, 5), chips: ['Чехлы', 'Защитное стекло', 'Зарядка'] };
      }

      // СПРАВКА
      if (has(/гарант/)) return { html: P('Гарантия магазина: новые iPhone — 12 месяцев, проверенные Б/У — 3 месяца. Гарантийный талон с IMEI выдаём вместе с чеком. Механические повреждения и попадание воды гарантией не покрываются.'), chips: ['Что в наличии?', 'Б/У с гарантией'] };
      if (has(/адрес|где наход|как (добрат|доехать|найти)|график|время работ|во сколько|часы работ|открыт|работаете/)) return { html: P(`${cfg.address || 'Адрес уточните по телефону'}.${cfg.phone ? '\nТелефон / WhatsApp: ' + cfg.phone : ''}`) + (cWa('Здравствуйте! Подскажите, как вас найти?') ? `<a href="${cWa('Здравствуйте! Подскажите, как вас найти?')}" target="_blank" rel="noopener" class="inline-block mt-2 px-2.5 py-1 rounded-lg bg-emerald-500/90 text-white text-[11px] font-semibold">Написать в WhatsApp</a>` : ''), chips: ['Что в наличии?', 'Рассрочка'] };
      if (has(/достав|привез|курьер|отправ\w* в|по казахстан|в другой город/)) return { html: P(cfg.aiExtra && /достав/i.test(cfg.aiExtra) ? cfg.aiExtra : `По доставке подскажем по телефону${cfg.phone ? ' ' + cfg.phone : ''}. Можно забронировать телефон и забрать в магазине.`), chips: ['Забронировать', 'Адрес и график'] };
      if (has(/оплат|каспи|kaspi|наличн|картой|перевод|безнал/)) return { html: P(`Способы оплаты: наличные, перевод (Kaspi), рассрочка ${cBanks().map(b => b.label.split(' —')[0]).filter((v, i, a) => a.indexOf(v) === i).join(', ')}. Можно часть наличными, часть в рассрочку. Старый iPhone можно сдать в зачёт.`), chips: ['Рассрочка', 'Оценить мой телефон'] };
      if (has(/оригин|подделк|копия|реплик|настоящ/)) return { html: P('Продаём только оригинальные iPhone. IMEI каждого телефона указан в чеке и гарантийном талоне — его можно проверить на сайте Apple (checkcoverage.apple.com) прямо при покупке.'), chips: ['Что в наличии?'] };
      if (has(/провер\w* б|состоян|акб|аккум|емкост|батаре|износ/) && !f.gen) return { html: P('Каждый Б/У проверяем перед продажей: ёмкость аккумулятора (указана в карточке), Face ID, камеры, экран, динамики, iCloud отвязан. Гарантия на Б/У — 3 месяца.'), chips: ['iPhone Б/У', 'Б/У до 300 тысяч'] };
      if (has(/esim|есим|сим|sim/) && !hasModelFilter({ ...f, sim: undefined }) && has(/что так|разниц|чем отлич|как работ|можно ли|подойдет|подойдёт|оператор/)) return { html: P('SIM — пластиковая карта в лотке, eSIM — цифровая SIM внутри телефона. В Казахстане eSIM поддерживают Beeline, Kcell/Activ, Tele2/Altel — подключается в салоне или приложении оператора.\n«SIM + eSIM» — есть лоток и eSIM; «Dual eSIM» — только eSIM, без лотка.'), chips: ['iPhone с SIM-картой', 'Что в наличии?'] };
      if (has(/перенес|перенос|данн\w* со стар|контакт|whatsapp перен|ватсап перен/)) return { html: P('Перенести всё со старого iPhone просто: положите телефоны рядом — сработает «Быстрое начало». С Android — приложение «Перенос на iOS». В магазине поможем с настройкой.'), chips: ['Что в наличии?'] };
      if (has(/комплект|в коробке|что входит|зарядк\w* в комплект/)) return { html: P('В коробке новых iPhone: телефон и кабель USB-C. Блок питания продаётся отдельно — есть в наличии.'), chips: ['Зарядка', 'Аксессуары'] };
      if (has(/скидк|акци|дешевле можно|торг|подешевле/)) return { html: P(`Цены на сайте актуальные. Об акциях и специальных предложениях спросите по телефону${cfg.phone ? ' ' + cfg.phone : ''}. Выгодный вариант — сдать старый iPhone в trade-in.`), chips: ['Оценить мой телефон', 'Самый дешёвый iPhone'] };
      if (has(/заброн|отлож|резерв|бронь/)) { const wa = cWa('Здравствуйте! Хочу забронировать телефон.'); return { html: P('Забронировать можно через WhatsApp — напишите модель, и мы отложим телефон.') + (wa ? `<a href="${wa}" target="_blank" rel="noopener" class="inline-block mt-2 px-2.5 py-1 rounded-lg bg-emerald-500/90 text-white text-[11px] font-semibold">Забронировать в WhatsApp</a>` : ''), chips: ['Что в наличии?'] }; }

      // НАЛИЧИЕ / ЦЕНЫ
      const cheapest = has(/дешев|недорог|минимальн|самый бюджет/), priciest = has(/дорог|топов|лучший|максимальн/);
      if (hasModelFilter(f) || f.max || f.min || cheapest || priciest || has(/налич|есть|цен|стоит|стоимост|сколько|прайс|ассортимент|каталог|какие|что (у вас|есть)|покаж|модел|iphone/)) {
        const ff = { ...f, onlyPhones: !f.acc && (hasModelFilter(f) || cheapest || priciest || has(/iphone|телефон|смартфон/)) };
        const r = cSearch(ff);
        let groups = r.groups;
        if (priciest) groups = groups.slice().sort((a, b) => b.max - a.max);
        if (!groups.length) { cctx.f = f; return { html: P('Такого сейчас нет в наличии. Оставьте заявку в WhatsApp — сообщим, когда появится.') + (cWa(`Здравствуйте! Ищу ${raw}. Сообщите, когда появится.`) ? `<a href="${cWa(`Здравствуйте! Ищу ${raw}. Сообщите, когда появится.`)}" target="_blank" rel="noopener" class="inline-block mt-2 px-2.5 py-1 rounded-lg bg-emerald-500/90 text-white text-[11px] font-semibold">Оставить заявку</a>` : ''), chips: ['Что в наличии?', 'Самый дешёвый iPhone'] }; }
        cctx.f = f; cctx.lastGroups = groups;
        const total = groups.reduce((a, g) => a + g.qty, 0);
        let head;
        if (cheapest) head = 'Самые доступные сейчас:';
        else if (priciest) head = 'Топовые модели в наличии:';
        else if (r.relaxed) head = `Точно такого нет, но есть ${r.relaxed}:`;
        else if (hasModelFilter(f)) head = `Да, есть: ${total} шт.`;
        else head = `В наличии ${total} шт., ${groups.length} ${plural(groups.length, 'позиция', 'позиции', 'позиций')}${f.max ? ` до ${fmt(f.max)}` : ''}:`;
        const info = f.gen && !r.relaxed && !cheapest && !priciest ? `\n${cModelInfo(f.gen, f.tier)}.` : '';
        html = P(head + info) + cList(groups, cheapest || priciest ? 3 : 4);
        const g0 = groups[0];
        return { html, chips: [g0 && g0.cat === 'iphone' ? 'В рассрочку' : 'Аксессуары', f.cond === 'used' ? 'Только новые' : 'Есть Б/У?', 'Оценить мой телефон'] };
      }

      return { html: P('Могу помочь с этим:\n• наличие и цены — «есть 17 Pro 256 синий?»\n• рассрочка — «15 Pro на 24 месяца»\n• trade-in — «сколько дадите за 13 Pro 256, акб 85%»\n• подбор — «какой лучше для фото до 500 тысяч»\n• гарантия, адрес, оплата, доставка'), chips: ['Что в наличии?', 'Рассрочка', 'Оценить мой телефон', 'Адрес и график'] };
    }
    // совместимость со старыми вызовами (тесты, витрина)
    function generateSafeAiReply(raw) { const r = consultReply(raw); const d = document.createElement('div'); d.innerHTML = r.html; return d.innerText; }

    function openAiChat() {
      const m = $('ai-chat-modal');
      m.classList.remove('hidden');
      m.classList.add('flex');
      paintLogos();
      setAiChips(['Что в наличии?', 'Самый дешёвый iPhone', 'Рассрочка', 'Оценить мой телефон', 'Гарантия', 'Адрес и график']);
      if (!$('ai-messages').children.length) appendAiMessage('bot', db.storefrontCfg.aiWelcome || DEFAULT_STOREFRONT.aiWelcome);
      if (window.innerWidth > 640) setTimeout(() => $('ai-input').focus(), 80);
    }
    function setAiChips(list) {
      $('ai-quick-chips').innerHTML = list.map(q => `<button data-q="${escH(q)}" onclick="sendQuickAiQuestion(this.dataset.q)" class="sf-chip px-3 py-1.5 rounded-full whitespace-nowrap cursor-pointer">${escH(q)}</button>`).join('');
    }
    function closeAiChat() {
      const m = $('ai-chat-modal');
      m.classList.add('hidden');
      m.classList.remove('flex');
    }
    function askAiAboutItem(title) {
      openAiChat();
      sendQuickAiQuestion(`Есть ${title}? Какая цена?`);
    }
    function appendAiMessage(role, text, html) {
      const box = $('ai-messages');
      const div = document.createElement('div');
      div.className = role === 'user'
        ? 'ml-auto max-w-[85%] text-white px-3.5 py-2.5 rounded-2xl rounded-br-md whitespace-pre-line smooth-panel'
        : 'mr-auto max-w-[92%] bg-white/[0.07] border border-white/10 text-blue-50 px-3.5 py-2.5 rounded-2xl rounded-bl-md smooth-panel';
      if (role === 'user') { div.style.background = 'linear-gradient(135deg, #2563eb, #0ea5e9)'; div.textContent = text; }
      else if (html) div.innerHTML = html;
      else { div.classList.add('whitespace-pre-line'); div.textContent = text; }
      box.appendChild(div);
      box.scrollTop = box.scrollHeight;
      return div;
    }
    function sendQuickAiQuestion(q) {
      $('ai-input').value = q;
      sendAiMessage();
    }
    function sendAiMessage() {
      const inp = $('ai-input');
      const val = inp.value.trim();
      if (!val) return;
      appendAiMessage('user', val);
      inp.value = '';
      const typing = appendAiMessage('bot', '', '<span class="inline-flex gap-1"><span class="w-1.5 h-1.5 rounded-full bg-blue-200/70 animate-pulse"></span><span class="w-1.5 h-1.5 rounded-full bg-blue-200/70 animate-pulse" style="animation-delay:.15s"></span><span class="w-1.5 h-1.5 rounded-full bg-blue-200/70 animate-pulse" style="animation-delay:.3s"></span></span>');
      setTimeout(() => {
        let r;
        try { r = consultReply(val); } catch (e) { r = { html: P('Не удалось обработать вопрос. Попробуйте сформулировать иначе или напишите нам в WhatsApp.'), chips: ['Что в наличии?'] }; }
        typing.innerHTML = r.html;
        if (r.chips && r.chips.length) setAiChips(r.chips);
        $('ai-messages').scrollTop = $('ai-messages').scrollHeight;
      }, 380);
    }
