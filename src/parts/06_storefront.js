
    // ======================================================================
    //  ВИТРИНА ДЛЯ КЛИЕНТОВ + КОНСУЛЬТАНТ
    // ======================================================================
    let storeFilterCat = 'all';

    function colorToGradient(item) {
      const c = (item.color || item.title || '').toLowerCase();
      const map = [
        [/(space black|black|чёрн|черн|graphite|midnight)/, ['#3a4566', '#0b1022']],
        [/(cosmic orange|orange|оранж)/, ['#ff9a4d', '#c2410c']],
        [/(deep blue|ultramarine|blue|синий|голуб|sky|mist)/, ['#60a5fa', '#1d4ed8']],
        [/(teal|sage|green|зел)/, ['#6ee7b7', '#0f766e']],
        [/(lavender|purple|фиол|pink|розов)/, ['#e9b5ff', '#9333ea']],
        [/(desert|gold|light gold|золот)/, ['#f6d7a7', '#b7791f']],
        [/(natural|titanium|silver|сереб)/, ['#e2e8f0', '#8a97ad']],
        [/(white|cloud|бел)/, ['#ffffff', '#cbd5e1']],
        [/(red|красн)/, ['#fb7185', '#be123c']],
        [/(yellow|жёлт|желт)/, ['#fde68a', '#ca8a04']]
      ];
      for (const [re, g] of map) if (re.test(c)) return g;
      return item.cat === 'accessory' ? ['#334155', '#0f172a'] : ['#93c5fd', '#1e3a8a'];
    }

    function getDeviceVisualHtml(item) {
      if (item.photo) {
        return `<div class="device-tile bg-white/5"><img src="${escH(item.photo)}" alt="${escH(item.title)}" loading="lazy" class="w-full h-full object-cover" /></div>`;
      }
      const [g1, g2] = colorToGradient(item);
      if (item.cat === 'accessory' || item.cat === 'other') {
        return `<div class="device-tile" style="background: radial-gradient(120% 90% at 30% 10%, rgba(59,130,246,.25), rgba(255,255,255,.02) 60%)">
          <div class="w-20 h-20 rounded-3xl flex items-center justify-center text-white/90" style="background: linear-gradient(145deg, ${g1}, ${g2}); box-shadow: 0 18px 30px -12px rgba(0,0,0,.6)">
            <svg viewBox="0 0 24 24" class="w-9 h-9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${item.cat === 'accessory' ? '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>' : '<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M10 18h4"/>'}</svg>
          </div></div>`;
      }
      return `<div class="device-tile" style="background: radial-gradient(120% 90% at 50% 0%, ${g2}55, rgba(255,255,255,.02) 65%)">
        <div class="absolute inset-0" style="background: radial-gradient(60% 50% at 50% 100%, rgba(34,211,238,.12), transparent)"></div>
        <div class="mini-phone" style="background: linear-gradient(150deg, ${g1}, ${g2})"></div>
      </div>`;
    }

    function filterStoreCat(cat) {
      storeFilterCat = cat;
      document.querySelectorAll('[id^="sf-cat-"]').forEach(b => b.classList.toggle('active', b.id === 'sf-cat-' + cat));
      renderStorefront();
    }

    function storefrontItems() {
      // Одинаковые модели (по названию + состоянию) показываем одной карточкой
      const groups = new Map();
      db.stock.filter(x => x.qty > 0 && !x.defect).forEach(x => {
        const key = [x.cat, x.title, x.cond, x.cat === 'iphone' ? (x.cond === 'used' ? x.id : '') : x.id].join('|');
        const g = groups.get(key);
        if (g) { g.qty += x.qty; g.minPrice = Math.min(g.minPrice, x.retail); g.maxPrice = Math.max(g.maxPrice, x.retail); if (!g.photo && x.photo) g.photo = x.photo; g.ts = Math.max(g.ts, x.ts || 0); }
        else groups.set(key, { ...x, minPrice: x.retail, maxPrice: x.retail, ts: x.ts || 0 });
      });
      return [...groups.values()];
    }

    function renderStorefront() {
      const cfg = db.storefrontCfg;
      $('sf-brand-name').textContent = cfg.brandName || 'iStore';
      $('sf-hero-title').textContent = cfg.heroTitle || DEFAULT_STOREFRONT.heroTitle;
      $('sf-hero-desc').textContent = cfg.heroDesc || DEFAULT_STOREFRONT.heroDesc;
      $('sf-address-pill').textContent = cfg.address || '';
      $('sf-phone-label').textContent = cfg.phone || '';
      const wa = $('sf-wa-btn');
      const phoneDigits = (cfg.phone || '').replace(/\D/g, '');
      wa.classList.toggle('lg:inline-flex', phoneDigits.length >= 10);
      wa.href = phoneDigits.length >= 10 ? `https://wa.me/${phoneDigits}` : '#';
      $('sf-footer-text').textContent = `${cfg.brandName || 'iStore'} • Гарантия 12 мес. на новые и 3 мес. на Б/У`;
      $('sf-year').textContent = new Date().getFullYear();
      $('sf-phone-brand').textContent = cfg.brandName || 'iStore';
      const now = new Date();
      $('sf-phone-clock').textContent = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
      document.title = `${cfg.brandName || 'iStore'} — iPhone и аксессуары в наличии`;

      const hero = $('sf-hero');
      const themes = {
        ocean: 'linear-gradient(135deg, rgba(37,99,235,.18), rgba(8,145,178,.08))',
        dark: 'linear-gradient(135deg, rgba(255,255,255,.06), rgba(255,255,255,.02))',
        titanium: 'linear-gradient(135deg, rgba(217,160,90,.20), rgba(120,80,40,.08))'
      };
      hero.style.background = themes[cfg.heroTheme] || themes.ocean;

      const grid = $('store-grid');
      const cols = cfg.gridCols || '3';
      grid.className = cols === '4' ? 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5'
        : cols === '2' ? 'grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5'
        : 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5';

      const q = ($('store-search').value || '').toLowerCase().trim();
      const sort = $('store-sort').value || 'default';
      const all = storefrontItems();
      $('sf-stat-count').textContent = all.reduce((s, x) => s + x.qty, 0);

      let items = all.filter(x => {
        if (storeFilterCat === 'iphone' && x.cat !== 'iphone') return false;
        if (storeFilterCat === 'pro' && !/pro/i.test(x.title)) return false;
        if (storeFilterCat === 'new' && !(x.cat === 'iphone' && x.cond === 'new')) return false;
        if (storeFilterCat === 'used' && x.cond !== 'used') return false;
        if (storeFilterCat === 'accessory' && x.cat !== 'accessory') return false;
        if (q && !(x.title + ' ' + (x.meta || '')).toLowerCase().includes(q)) return false;
        return true;
      });
      if (sort === 'asc') items.sort((a, b) => a.minPrice - b.minPrice);
      else if (sort === 'desc') items.sort((a, b) => b.minPrice - a.minPrice);
      else items.sort((a, b) => (b.ts || 0) - (a.ts || 0));

      $('store-count').textContent = items.length;
      if (!items.length) {
        grid.innerHTML = `<div class="col-span-full sf-card p-12 text-center">
          <div class="w-14 h-14 mx-auto rounded-2xl glass flex items-center justify-center text-cyan-300 mb-3">${icon('stock', 'w-7 h-7')}</div>
          <div class="text-white font-semibold">${all.length ? 'По этому фильтру ничего нет' : 'Скоро здесь появится наличие'}</div>
          <div class="text-xs text-blue-200/60 mt-1">${all.length ? 'Попробуйте другой фильтр или спросите консультанта' : 'Напишите нам — подскажем по поступлениям'}</div></div>`;
        return;
      }
      grid.innerHTML = '';
      grid.classList.add('stagger');
      items.forEach(item => {
        const badge = item.cat === 'iphone' ? (item.cond === 'new' ? 'Новый • 12 мес.' : `Б/У${item.battery ? ' • АКБ ' + item.battery + '%' : ''} • 3 мес.`) : item.cat === 'accessory' ? 'Аксессуар' : 'Устройство';
        const badgeCls = item.cond === 'used' ? 'bg-amber-400/15 text-amber-200 border-amber-300/20' : 'bg-cyan-400/10 text-cyan-200 border-cyan-300/20';
        const price = item.minPrice === item.maxPrice ? fmt(item.minPrice) : 'от ' + fmt(item.minPrice);
        const card = document.createElement('div');
        card.className = 'sf-card p-3.5 flex flex-col gap-3.5';
        card.innerHTML = `
          ${getDeviceVisualHtml(item)}
          <div class="space-y-1.5 px-1 flex-1">
            <div class="flex items-center justify-between gap-2">
              <span class="px-2.5 py-1 rounded-full border text-[11px] font-semibold ${badgeCls}">${badge}</span>
              <span class="text-[11px] text-emerald-300 font-semibold inline-flex items-center gap-1.5"><span class="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>${item.qty} шт.</span>
            </div>
            <h3 class="font-bold text-[15px] text-white leading-snug">${escH(item.title)}</h3>
            <p class="text-xs text-blue-200/60 line-clamp-2">${escH(item.meta || '')}</p>
          </div>
          <div class="pt-3 px-1 border-t border-white/10 flex items-center justify-between gap-2">
            <div>
              <div class="text-[10px] uppercase tracking-wider text-blue-200/50">Цена</div>
              <div class="font-display text-lg text-white num">${price}</div>
            </div>
            <button data-title="${escH(item.title)}" onclick="askAiAboutItem(this.dataset.title)" class="px-3.5 py-2 rounded-xl sf-chip text-xs font-semibold cursor-pointer">Узнать</button>
          </div>`;
        grid.appendChild(card);
      });
    }

    function openAiChat() {
      const m = $('ai-chat-modal');
      m.classList.remove('hidden');
      m.classList.add('flex');
      paintLogos();
      const qs = ['Что сейчас есть в наличии?', 'В чём разница между SIM и eSIM?', 'Чем отличаются Pro и Pro Max?', 'Какие условия рассрочки и гарантии?'];
      const labels = ['Что в наличии?', 'SIM или eSIM', 'Pro или Pro Max', 'Рассрочка и гарантия'];
      $('ai-quick-chips').innerHTML = qs.map((q, i) => `<button onclick="sendQuickAiQuestion('${q}')" class="sf-chip px-3 py-1.5 rounded-full whitespace-nowrap cursor-pointer">${labels[i]}</button>`).join('');
      if (!$('ai-messages').children.length) appendAiMessage('bot', db.storefrontCfg.aiWelcome || DEFAULT_STOREFRONT.aiWelcome);
      if (window.innerWidth > 640) setTimeout(() => $('ai-input').focus(), 80);
    }
    function closeAiChat() {
      const m = $('ai-chat-modal');
      m.classList.add('hidden');
      m.classList.remove('flex');
    }
    function askAiAboutItem(title) {
      openAiChat();
      sendQuickAiQuestion(`Расскажи про ${title}: есть в наличии и какая цена?`);
    }
    function appendAiMessage(role, text) {
      const box = $('ai-messages');
      const div = document.createElement('div');
      div.className = role === 'user'
        ? 'ml-auto max-w-[85%] text-white px-3.5 py-2.5 rounded-2xl rounded-br-md whitespace-pre-line smooth-panel'
        : 'mr-auto max-w-[88%] bg-white/[0.07] border border-white/10 text-blue-50 px-3.5 py-2.5 rounded-2xl rounded-bl-md whitespace-pre-line smooth-panel';
      if (role === 'user') div.style.background = 'linear-gradient(135deg, #2563eb, #0ea5e9)';
      div.textContent = text;
      box.appendChild(div);
      box.scrollTop = box.scrollHeight;
    }
    function sendQuickAiQuestion(q) {
      $('ai-input').value = q;
      sendAiMessage();
    }
    function generateSafeAiReply(userText) {
      const text = userText.toLowerCase();
      const cfg = db.storefrontCfg;
      if (/(закуп|себестоим|процент|комисс|марж|доход|прибыл)/.test(text)) {
        return 'Внутренние условия ценообразования не раскрываются. Актуальную цену любой модели можно посмотреть в каталоге, а рассрочку оформить в магазине.';
      }
      if (/(sim|есим|сим)/.test(text) && !/(в наличии|есть)/.test(text)) {
        return 'SIM и eSIM подключают номер к оператору:\n• Физическая SIM — карта в лотке, легко переставить в другой телефон.\n• eSIM — цифровой профиль внутри телефона: без пластика, можно хранить несколько номеров.\nПо качеству связи и интернета разницы нет.';
      }
      if (/(разниц|отлича|сравн)/.test(text) || (/pro/.test(text) && !/(в наличии|цена|есть|сколько)/.test(text))) {
        return 'Коротко о линейке:\n• Базовые модели — лёгкие и сбалансированные для повседневных задач.\n• Pro — продвинутые камеры с оптическим зумом, экран 120 Гц, больше мощности.\n• Pro Max — всё как у Pro, плюс самый большой экран и максимальная автономность.';
      }
      if (/(рассроч|гарант|достав|адрес|где|график|работ)/.test(text)) {
        return `${cfg.aiExtra || ''}\nГарантия: 12 месяцев на новые устройства, 3 месяца на проверенные Б/У.${cfg.address ? '\nАдрес: ' + cfg.address + '.' : ''}${cfg.phone ? '\nТелефон: ' + cfg.phone : ''}`.trim();
      }
      const available = storefrontItems();
      if (!available.length) return 'Сейчас свободных позиций нет. Напишите интересующую модель — подскажем по ближайшему поступлению.';
      const words = text.split(/[\s,.!?]+/).filter(w => w.length >= 2 && !['есть', 'наличии', 'какая', 'цена', 'расскажи', 'про', 'что', 'сейчас', 'сколько', 'стоит'].includes(w));
      const matched = words.length ? available.filter(x => words.every(w => x.title.toLowerCase().includes(w) || (x.meta || '').toLowerCase().includes(w))) : [];
      const loose = !matched.length && words.length ? available.filter(x => words.some(w => x.title.toLowerCase().includes(w))) : [];
      const list = matched.length ? matched : loose.length ? loose : available;
      const head = matched.length ? 'Да, есть в наличии:' : loose.length ? 'Похожие позиции в наличии:' : 'Сейчас в наличии:';
      const lines = list.slice(0, 6).map(x => `• ${x.title}${x.cond === 'used' ? ' (Б/У)' : ''} — ${x.minPrice === x.maxPrice ? fmt(x.minPrice) : 'от ' + fmt(x.minPrice)}, ${x.qty} шт.`);
      return head + '\n' + lines.join('\n') + (list.length > 6 ? `\n…и ещё ${list.length - 6} поз. в каталоге` : '');
    }
    function sendAiMessage() {
      const inp = $('ai-input');
      const val = inp.value.trim();
      if (!val) return;
      appendAiMessage('user', val);
      inp.value = '';
      setTimeout(() => appendAiMessage('bot', generateSafeAiReply(val)), 260);
    }
