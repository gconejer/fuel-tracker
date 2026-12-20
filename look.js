// Fuel Tracker: temas (Cristal, Bento, Consola × oscuro/claro/sistema), los mismos que Pi Home.
// Se carga en <head>, antes de pintar, para que no parpadee. Los ajustes se guardan en este dispositivo.
(function () {
  var THEMES = {
    cristal: { accent: '#6d7cff', s1: 60, s2: 70, opt: 'sutil', density: 'comoda' },
    bento:   { accent: '#c6f432', s1: 55, s2: 40, opt: 'acento', density: 'comoda' },
    consola: { accent: '#ffb547', s1: 80, s2: 65, opt: 'cursor', density: 'comoda' }
  };
  var OPTS = { cristal: ['sutil', 'medio', 'intenso'], bento: ['acento', 'oscuro'], consola: ['cursor', 'sin-cursor'] };
  // Fondo sobre el que se lee el acento en cada tema y modo (para calcular el contraste)
  var SURF = {
    cristal: { dark: '#14151c', light: '#f1f3f9' },
    bento:   { dark: '#141417', light: '#ffffff' },
    consola: { dark: '#0c0c0b', light: '#f6f4ec' }
  };
  var CONSOLA = { dark: { fg: '#e8e6df', bg: '#0c0c0b' }, light: { fg: '#1c1b18', bg: '#f6f4ec' } };
  var META = {
    cristal: { dark: '#07080d', light: '#e6e9f4' },
    bento:   { dark: '#0a0a0b', light: '#efefea' },
    consola: { dark: '#0c0c0b', light: '#f6f4ec' }
  };
  var KEY = 'fuelTrackerLook';

  function isHex(c) { return typeof c === 'string' && /^#[0-9a-fA-F]{6}$/.test(c); }
  function num(v, d) { return typeof v === 'number' && isFinite(v) && v >= 0 && v <= 100 ? Math.round(v) : d; }

  function normalize(s) {
    s = s && typeof s === 'object' ? s : {};
    var out = {
      theme: THEMES[s.theme] ? s.theme : 'cristal',
      mode: ['dark', 'light', 'system'].indexOf(s.mode) >= 0 ? s.mode : 'system',
      themes: {}
    };
    var ts = s.themes && typeof s.themes === 'object' ? s.themes : {};
    for (var n in THEMES) {
      var d = THEMES[n], t = ts[n] && typeof ts[n] === 'object' ? ts[n] : {};
      out.themes[n] = {
        accent: isHex(t.accent) ? t.accent.toLowerCase() : d.accent,
        s1: num(t.s1, d.s1), s2: num(t.s2, d.s2),
        opt: OPTS[n].indexOf(t.opt) >= 0 ? t.opt : d.opt,
        density: t.density === 'compacta' ? 'compacta' : 'comoda'
      };
    }
    return out;
  }

  // ── Color ────────────────────────────────────────────────────────────────
  function rgb(h) { return [parseInt(h.substr(1, 2), 16), parseInt(h.substr(3, 2), 16), parseInt(h.substr(5, 2), 16)]; }
  function hex(c) { return '#' + c.map(function (x) { x = Math.max(0, Math.min(255, Math.round(x))); return (x < 16 ? '0' : '') + x.toString(16); }).join(''); }
  function mix(a, b, t) { var x = rgb(a), y = rgb(b); return hex([0, 1, 2].map(function (i) { return x[i] + (y[i] - x[i]) * t; })); }
  function lum(h) {
    var c = rgb(h).map(function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); });
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  }
  function contrast(a, b) { var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); }
  // Aclara u oscurece un color hasta que se lea bien sobre el fondo
  function ensure(c, bg, ratio) {
    var toward = lum(bg) > 0.4 ? '#000000' : '#ffffff';
    for (var i = 0; i <= 20; i++) { var m = mix(c, toward, i / 20); if (contrast(m, bg) >= ratio) return m; }
    return toward;
  }

  function resolveMode(m) {
    if (m === 'dark' || m === 'light') return m;
    try { return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'; } catch (e) { return 'dark'; }
  }

  function apply(s) {
    s = normalize(s);
    var root = document.documentElement, mode = resolveMode(s.mode), th = s.theme, t = s.themes[th];
    root.setAttribute('data-theme', th);
    root.setAttribute('data-mode', mode);
    root.setAttribute('data-density', t.density);
    root.setAttribute('data-opt', t.opt);
    var st = root.style, bg = SURF[th][mode], acc = t.accent;
    if (th === 'consola') {
      // Brillo del acento: 65 = tal cual; más = más luminoso; menos = más apagado
      if (mode === 'light' && acc === THEMES.consola.accent) acc = '#a35f00';
      var b = (t.s2 - 65) / 35;
      acc = b >= 0 ? mix(acc, mode === 'dark' ? '#ffffff' : '#000000', b * 0.35) : mix(acc, CONSOLA[mode].bg, -b * 0.45);
      var base = CONSOLA[mode], c = t.s1;
      var fg = mix(base.bg, base.fg, Math.min(1, 0.84 + c * 0.002));
      var mut = ensure(mix(base.bg, base.fg, 0.56 + c * 0.0014), base.bg, 4.5);
      st.setProperty('--fg', fg); st.setProperty('--mut', mut);
    } else {
      st.removeProperty('--fg'); st.removeProperty('--mut');
    }
    var ink = ensure(acc, bg, 4.5), gfx = ensure(acc, bg, mode === 'light' ? 2.2 : 3);
    if (th === 'consola' && mode === 'light') acc = ink;
    st.setProperty('--accent', acc);
    st.setProperty('--accent-ink', ink);
    st.setProperty('--accent-gfx', gfx);
    st.setProperty('--on-accent', contrast(acc, '#0a0a0b') >= contrast(acc, '#ffffff') ? '#0a0a0b' : '#ffffff');
    if (th === 'cristal') {
      st.setProperty('--blob', (t.s1 / 60).toFixed(2));
      st.setProperty('--blur', Math.round(t.s2 / 70 * 28) + 'px');
    } else {
      st.removeProperty('--blob'); st.removeProperty('--blur');
    }
    if (th === 'bento') {
      st.setProperty('--r', Math.round(4 + t.s1 * 0.36) + 'px');
      st.setProperty('--gap', Math.round(4 + t.s2 * 0.2) + 'px');
    } else {
      st.removeProperty('--r'); st.removeProperty('--gap');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', META[th][mode]);
    root.style.colorScheme = mode;
    return s;
  }

  function current() {
    var s = null;
    try { s = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { s = null; }
    if (!s) {
      // Primera vez: respeta el claro/oscuro/sistema que tenía la versión anterior
      var old = null;
      try { old = localStorage.getItem('fuelTrackerTheme'); } catch (e) {}
      s = { mode: old === 'light' || old === 'dark' ? old : 'system' };
    }
    return normalize(s);
  }
  function save(s) {
    s = normalize(s);
    try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {}
    return s;
  }

  window.FT = {
    THEMES: THEMES, OPTS: OPTS,
    normalize: normalize, apply: apply, resolveMode: resolveMode, current: current, save: save,
    mix: mix, contrast: contrast, ensure: ensure
  };
  try { apply(current()); } catch (e) {}
})();
