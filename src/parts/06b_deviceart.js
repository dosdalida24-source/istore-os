    // ======================================================================
    //  РИСУНКИ МОДЕЛЕЙ iPhone (собственная графика, без фото Apple)
    //  Показываются на витрине, пока не загружено своё фото модели.
    //  Блок камер — по поколению и модификации, цвет — по реальному оттенку.
    // ======================================================================
    const DEVICE_COLORS = {
      'black': '#3a3a3c', 'white': '#f4f4f1', 'blue': '#d3dde6', 'green': '#dce5d3', 'yellow': '#f2e9c4', 'pink': '#f2d6da', 'red': '#b5121b', 'purple': '#d9cfe6',
      'midnight': '#2b2f36', 'starlight': '#f1ebe0', 'gold': '#f0dfc0', 'silver': '#e6e6e3', 'graphite': '#55565a', 'sierra blue': '#a7c1d9', 'alpine green': '#5c6b5a', 'deep purple': '#5a4e63', 'space black': '#2a2a2c',
      'natural titanium': '#bdb7ab', 'blue titanium': '#465060', 'white titanium': '#e8e7e2', 'black titanium': '#3c3c3e', 'desert titanium': '#cbb49a',
      'ultramarine': '#94a3e6', 'teal': '#a7c9c3',
      'mist blue': '#bccbdb', 'sage': '#c2cab2', 'lavender': '#d8cde5', 'cosmic orange': '#ec7a33', 'deep blue': '#2f3b58',
      'cloud white': '#f4f4f2', 'light gold': '#ead9bb', 'sky blue': '#cfe0ef', 'burgundy': '#6e1f2e', 'dark blue': '#2f3b58', 'coffee': '#6b5446'
    };
    function deviceColorHex(it) {
      const c = String(it.color || '').toLowerCase().trim();
      if (DEVICE_COLORS[c]) return DEVICE_COLORS[c];
      const t = String(it.title || '').toLowerCase();
      const hit = Object.keys(DEVICE_COLORS).sort((a, b) => b.length - a.length).find(k => c.includes(k) || t.endsWith(' ' + k));
      if (hit) return DEVICE_COLORS[hit];
      const g = colorToGradient(it);
      return g[0];
    }
    function shade(hex, amt) {
      const n = parseInt(hex.slice(1), 16);
      const f = v => Math.max(0, Math.min(255, Math.round(v + (amt > 0 ? (255 - v) * amt : v * amt))));
      return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map(v => v.toString(16).padStart(2, '0')).join('');
    }
    function deviceStyle(it) {
      const t = String(it.title || '');
      const gen = +((/iphone\s*(\d+)/i.exec(t) || [])[1] || 17);
      const max = /pro\s*max/i.test(t), pro = /\bpro\b/i.test(t), air = /\bair\b/i.test(t), plus = /\bplus\b/i.test(t);
      let cam;
      if (air) cam = 'bar1';
      else if (pro) cam = gen >= 17 ? 'plateau3' : 'tri3';
      else cam = gen >= 16 ? 'pill2' : 'diag2';
      return { gen, cam, big: max || plus, pro, ti: pro && gen >= 15 && gen <= 16 };
    }
    let deviceArtSeq = 0;
    function deviceArtSvg(it) {
      const s = deviceStyle(it), base = deviceColorHex(it), id = 'da' + (++deviceArtSeq);
      const light = shade(base, 0.28), dark = shade(base, -0.22), edge = shade(base, -0.35), bump = shade(base, s.cam === 'plateau3' ? -0.06 : 0.1);
      const W = s.big ? 168 : 156, H = s.big ? 340 : 318, x0 = (200 - W) / 2, y0 = (360 - H) / 2, r = 38;
      const lens = (cx, cy, rr) => `<circle cx="${cx}" cy="${cy}" r="${rr + 3.2}" fill="${shade(bump, -0.25)}"/><circle cx="${cx}" cy="${cy}" r="${rr}" fill="#121318"/><circle cx="${cx}" cy="${cy}" r="${rr * .55}" fill="#1d2230"/><circle cx="${cx - rr * .3}" cy="${cy - rr * .3}" r="${rr * .18}" fill="#6b7aa8" opacity=".7"/>`;
      const flash = (cx, cy) => `<circle cx="${cx}" cy="${cy}" r="5" fill="#f5f0e1" stroke="${shade(bump, -0.2)}" stroke-width="1.2"/>`;
      let camera = '';
      const cx = x0 + 18, cy = y0 + 18;
      if (s.cam === 'diag2') {
        camera = `<rect x="${cx}" y="${cy}" width="66" height="66" rx="18" fill="${bump}" stroke="${edge}" stroke-opacity=".25"/>${lens(cx + 20, cy + 20, 11)}${lens(cx + 46, cy + 46, 11)}${flash(cx + 49, cy + 17)}`;
      } else if (s.cam === 'tri3') {
        camera = `<rect x="${cx}" y="${cy}" width="78" height="78" rx="21" fill="${bump}" stroke="${edge}" stroke-opacity=".25"/>${lens(cx + 22, cy + 22, 12)}${lens(cx + 22, cy + 56, 12)}${lens(cx + 54, cy + 39, 12)}${flash(cx + 57, cy + 14)}<circle cx="${cx + 57}" cy="${cy + 66}" r="4" fill="#1a1c22"/>`;
      } else if (s.cam === 'pill2') {
        camera = `<rect x="${cx}" y="${cy}" width="36" height="74" rx="18" fill="${bump}" stroke="${edge}" stroke-opacity=".25"/>${lens(cx + 18, cy + 18, 11)}${lens(cx + 18, cy + 56, 11)}${flash(cx + 48, cy + 20)}`;
      } else if (s.cam === 'plateau3') {
        const ph = 96;
        camera = `<path d="M${x0} ${y0 + r} Q${x0} ${y0} ${x0 + r} ${y0} H${x0 + W - r} Q${x0 + W} ${y0} ${x0 + W} ${y0 + r} V${y0 + ph} H${x0} Z" fill="${bump}"/><line x1="${x0}" y1="${y0 + ph}" x2="${x0 + W}" y2="${y0 + ph}" stroke="${edge}" stroke-opacity=".3"/>${lens(cx + 20, cy + 22, 12.5)}${lens(cx + 20, cy + 58, 12.5)}${lens(cx + 52, cy + 40, 12.5)}${flash(x0 + W - 26, cy + 22)}<circle cx="${x0 + W - 26}" cy="${cy + 52}" r="4" fill="#1a1c22"/>`;
      } else if (s.cam === 'bar1') {
        camera = `<rect x="${x0 + 10}" y="${y0 + 14}" width="${W - 20}" height="40" rx="20" fill="${bump}" stroke="${edge}" stroke-opacity=".25"/>${lens(x0 + 32, y0 + 34, 11)}<circle cx="${x0 + 60}" cy="${y0 + 34}" r="4.5" fill="#1a1c22"/>${flash(x0 + 80, y0 + 34)}`;
      }
      return `<svg class="device-art" viewBox="0 0 200 360" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${escH(it.title || '')}">
        <defs>
          <linearGradient id="${id}b" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light}"/><stop offset=".55" stop-color="${base}"/><stop offset="1" stop-color="${dark}"/></linearGradient>
          <linearGradient id="${id}g" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".0"/><stop offset=".5" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
          <filter id="${id}s" x="-30%" y="-20%" width="160%" height="150%"><feDropShadow dx="0" dy="14" stdDeviation="12" flood-color="#000" flood-opacity=".45"/></filter>
        </defs>
        <g filter="url(#${id}s)"><rect x="${x0 - 2.5}" y="${y0 - 2.5}" width="${W + 5}" height="${H + 5}" rx="${r + 2.5}" fill="${s.ti ? shade(base, -0.15) : edge}"/></g>
        <rect x="${x0}" y="${y0}" width="${W}" height="${H}" rx="${r}" fill="url(#${id}b)"/>
        <rect x="${x0}" y="${y0}" width="${W}" height="${H}" rx="${r}" fill="url(#${id}g)" opacity=".7"/>
        ${camera}
        <rect x="${x0 + W - 3}" y="${y0 + 90}" width="4" height="34" rx="2" fill="${edge}" opacity=".5"/>
      </svg>`;
    }
