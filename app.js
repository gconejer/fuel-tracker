// CONSTANTES
const DB_KEY = 'fuelTrackerData';
const STORAGE_KEY = 'fuelTrackerItems';
let currentFilter = 'all';
const $ = (id) => document.getElementById(id);

// INICIALIZACIÓN
function init() {
    // Datos guardados con el cálculo anterior: recalcular una vez con el método del depósito lleno
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
        const fixed = JSON.stringify(recalculateConsumptions(JSON.parse(raw)));
        if (fixed !== raw) saveData(JSON.parse(fixed));
    }
    loadVehicleName();
    attachEventListeners();
    window.addEventListener('hashchange', () => renderScreen(true));
    // Redibujar al girar el móvil o cambiar el ancho
    if (window.ResizeObserver) {
        let w = 0;
        new ResizeObserver(([e]) => {
            const nw = Math.round(e.contentRect.width);
            if (nw !== w) { w = nw; drawSparkline(getAllData()); }
        }).observe($('sparklineContainer'));
    }
    window.matchMedia('(max-width: 520px)').addEventListener('change', () => { if (statsVisible()) renderStats(); });
    renderScreen(false);
    registerServiceWorker();
    initSync();
}

function todayIso() {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function loadVehicleName() {
    const vehicleName = localStorage.getItem('fuelTrackerVehicleName') || 'Gestor de consumo';
    $('header-subtitle').textContent = vehicleName;
    $('vehicleNameInput').value = vehicleName === 'Gestor de consumo' ? '' : vehicleName;
}

function saveVehicleName() {
    const vehicleName = $('vehicleNameInput').value.trim() || 'Gestor de consumo';
    localStorage.setItem('fuelTrackerVehicleName', vehicleName);
    $('header-subtitle').textContent = vehicleName;
    markDirty();
    toast('Nombre guardado');
}

function attachEventListeners() {
    initThemePanel();
    initSheet();
    initHistoryGestures();

    // Pestañas: cambian de sección sin llenar el historial del navegador
    $('tabbar').addEventListener('click', (e) => {
        const a = e.target.closest('a[data-tab]');
        if (!a) return;
        e.preventDefault();
        navDepth = 0;
        if (currentScreen() === a.dataset.tab) { window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
        location.replace('#' + a.dataset.tab);
    });
    $('addBtn').addEventListener('click', () => openSheet());

    // Datos
    $('importFile').addEventListener('change', importData);
    $('exportJsonBtn').addEventListener('click', () => exportData('json'));
    $('exportCsvBtn').addEventListener('click', () => exportData('csv'));
    $('clearBtn').addEventListener('click', clearAllData);
    $('helpBtn').addEventListener('click', showHelp);
    $('backToSettingsBtn').addEventListener('click', backToSettings);
    $('saveVehicleNameBtn').addEventListener('click', saveVehicleName);

    // Periodo de las estadísticas
    $('filterTabs').addEventListener('click', (e) => {
        const tab = e.target.closest('.filter-tab');
        if (!tab) return;
        document.querySelectorAll('.filter-tab').forEach(t => t.classList.toggle('active', t === tab));
        currentFilter = tab.dataset.filter;
        renderStats();
    });

    // Año del historial
    $('yearChips').addEventListener('click', (e) => {
        const b = e.target.closest('button[data-year]');
        if (!b) return;
        historyYear = b.dataset.year;
        renderHistory();
    });

    // Últimos repostajes de Inicio: tocar = editar
    $('recentList').addEventListener('click', (e) => {
        const it = e.target.closest('.history-item');
        if (it) openSheet(it.dataset.id);
    });
}

// TEMAS (Cristal, Bento, Consola × oscuro/claro/sistema). El motor está en look.js.
let look = FT.current();

const TH = {
    cristal: { name: 'Cristal', sub: 'Liquid glass', sw: ['#6d7cff', '#a06bff', '#2fd4b4', '#ff8a4c', '#ff5f8f'], sl: ['Intensidad del fondo', 'Desenfoque del cristal'], optLabel: 'Brillo de las tarjetas', opts: [['sutil', 'Sutil'], ['medio', 'Medio'], ['intenso', 'Intenso']] },
    bento: { name: 'Bento', sub: 'Bloques', sw: ['#c6f432', '#7cc4ff', '#ff9f6b', '#b79cff', '#f2f2f0'], sl: ['Redondeo de esquinas', 'Separación entre bloques'], optLabel: 'Bloque de consumo', opts: [['acento', 'Acento'], ['oscuro', 'Oscuro']] },
    consola: { name: 'Consola', sub: 'Terminal', sw: ['#ffb547', '#4ade80', '#7dd3fc', '#f0abfc', '#e8e6df'], sl: ['Contraste del texto', 'Brillo del acento'], optLabel: 'Cursor', opts: [['cursor', 'Parpadeando'], ['sin-cursor', 'Sin cursor']] }
};

function icon(name, size) {
    const n = size || 18;
    return '<svg class="ico" width="' + n + '" height="' + n + '" aria-hidden="true"><use href="#i-' + name + '"/></svg>';
}

function applyLook(save) {
    look = FT.apply(look);
    if (save) FT.save(look);
    refreshCharts();
}

function refreshCharts() {
    drawSparkline(getAllData());
    if (statsVisible()) renderStats();
}

function updateLook(fn) {
    fn(look);
    look = FT.normalize(look);
    applyLook(true);
    renderThemePanel();
}

function seg(group, items, cur, attr) {
    return '<div class="seg" role="group" aria-label="' + group + '">' + items.map(([k, l, ico]) =>
        '<button type="button" data-' + attr + '="' + k + '" aria-pressed="' + (cur === k) + '">' + (ico ? icon(ico, 16) : '') + l + '</button>').join('') + '</div>';
}

function themeThumb(k) {
    if (k === 'cristal') return '<div class="th-pv pv-cristal" aria-hidden="true"><i></i><i></i><div class="pv-g"><b class="w3"></b><b></b><b></b><b></b><b></b><b></b><b></b></div></div>';
    if (k === 'bento') return '<div class="th-pv pv-bento" aria-hidden="true"><b class="hero"></b><b></b><b></b><b></b><b></b><b></b><b></b></div>';
    return '<div class="th-pv pv-consola" aria-hidden="true"><div class="pv-t">&gt; Fuel<span>_</span></div><div class="pv-n">5.84</div><div class="pv-l"></div><i style="width:80%"></i><i style="width:64%"></i></div>';
}

function renderThemePanel() {
    const panel = document.getElementById('tp');
    if (!panel || !document.getElementById('themeDialog').open) return;
    const s = look, th = s.theme, t = s.themes[th], T = TH[th];
    const dark = FT.resolveMode(s.mode) === 'dark';
    const active = document.activeElement;
    let focusSel = null;
    if (active && panel.contains(active)) {
        for (const at of ['data-mode', 'data-theme-pick', 'data-swatch', 'data-opt', 'data-density', 'data-act']) {
            if (active.hasAttribute(at)) { focusSel = '[' + at + '="' + active.getAttribute(at) + '"]'; break; }
        }
        if (!focusSel && active.id) focusSel = '#' + active.id;
    }
    const customOn = T.sw.indexOf(t.accent) < 0;
    panel.innerHTML =
        '<div class="tp-head"><div><h2 id="tp-title">Temas</h2><p class="tp-mut">Los mismos de Pi Home. Se guardan en este dispositivo.</p></div>' +
        '<button type="button" class="icon-btn" data-act="close" aria-label="Cerrar">' + icon('close', 18) + '</button></div>' +
        '<div class="tp-body">' +
        '<section class="tp-row" aria-labelledby="tp-ap"><div><h3 id="tp-ap">Apariencia</h3><p class="tp-mut">' +
        (s.mode === 'system' ? 'Sigue el modo claro u oscuro del dispositivo (ahora: ' + (dark ? 'oscuro' : 'claro') + ').' : 'Cada tema tiene versión clara y oscura.') + '</p></div>' +
        seg('Apariencia', [['dark', 'Oscuro', 'moon'], ['light', 'Claro', 'sun'], ['system', 'Sistema', 'monitor']], s.mode, 'mode') + '</section>' +
        '<section class="tp-themes" aria-label="Elige un tema">' + ['cristal', 'bento', 'consola'].map(k =>
            '<button type="button" class="th-card" data-theme-pick="' + k + '" aria-pressed="' + (th === k) + '" style="--pv-acc:' + s.themes[k].accent + '">' + themeThumb(k) +
            '<span class="th-meta"><span><span class="th-name">' + TH[k].name + '</span><span class="tp-mut">' + TH[k].sub + '</span></span>' + (th === k ? '<span class="th-on">En uso</span>' : '') + '</span></button>').join('') + '</section>' +
        '<section class="tp-cols" aria-labelledby="tp-aj"><h3 id="tp-aj">Ajustes de ' + T.name + '</h3>' +
        '<div class="tp-field"><div class="tp-lbl" id="tp-acc-l">Color de acento</div><div class="swatches" role="group" aria-labelledby="tp-acc-l">' +
        T.sw.map(c => '<button type="button" class="sw" data-swatch="' + c + '" aria-pressed="' + (t.accent === c) + '" aria-label="Acento ' + c + '" style="--c:' + c + '"></button>').join('') +
        '<label class="sw custom' + (customOn ? ' on' : '') + '" style="--c:' + t.accent + '" title="Otro color">' + icon('plus', 18) + '<input type="color" id="tp-color" value="' + t.accent + '" aria-label="Otro color"></label>' +
        '</div></div>' +
        ['s1', 's2'].map((k, i) => '<label class="tp-field"><span class="tp-lbl tp-split"><span>' + T.sl[i] + '</span><output id="out-' + k + '">' + t[k] + ' %</output></span>' +
            '<input type="range" min="0" max="100" step="1" value="' + t[k] + '" data-slider="' + k + '" id="tp-' + k + '"></label>').join('') +
        '<div class="tp-field"><div class="tp-lbl">' + T.optLabel + '</div>' + seg(T.optLabel, T.opts, t.opt, 'opt') + '</div>' +
        '<div class="tp-field"><div class="tp-lbl">Densidad</div>' + seg('Densidad', [['comoda', 'Cómoda'], ['compacta', 'Compacta']], t.density, 'density') + '</div>' +
        '</section>' +
        '</div>' +
        '<div class="tp-foot"><button type="button" class="btn" data-act="reset">Restablecer este tema</button><span class="tp-save">Se guarda solo</span></div>';
    if (focusSel) { const el = panel.querySelector(focusSel); if (el) el.focus({ preventScroll: true }); }
}

function openThemes() {
    const dlg = document.getElementById('themeDialog');
    if (!dlg.open) dlg.showModal();
    renderThemePanel();
}

function initThemePanel() {
    const dlg = document.getElementById('themeDialog');
    const panel = document.getElementById('tp');
    document.getElementById('themesBtn').addEventListener('click', openThemes);
    document.getElementById('openThemesBtn').addEventListener('click', openThemes);
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    panel.addEventListener('click', (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        const d = b.dataset;
        if (d.act === 'close') return dlg.close();
        if (d.act === 'reset') {
            if (!confirm('¿Restablecer los ajustes de ' + TH[look.theme].name + '?')) return;
            return updateLook(s => { s.themes[s.theme] = Object.assign({}, FT.THEMES[s.theme]); });
        }
        if (d.mode) return updateLook(s => { s.mode = d.mode; });
        if (d.themePick) return updateLook(s => { s.theme = d.themePick; });
        if (d.swatch) return updateLook(s => { s.themes[s.theme].accent = d.swatch; });
        if (d.opt) return updateLook(s => { s.themes[s.theme].opt = d.opt; });
        if (d.density) return updateLook(s => { s.themes[s.theme].density = d.density; });
    });
    panel.addEventListener('input', (e) => {
        const el = e.target;
        if (el.dataset.slider) {
            look.themes[look.theme][el.dataset.slider] = Number(el.value);
            const out = document.getElementById('out-' + el.dataset.slider);
            if (out) out.textContent = el.value + ' %';
            look = FT.normalize(look);
            FT.apply(look);
        } else if (el.id === 'tp-color') {
            look.themes[look.theme].accent = el.value.toLowerCase();
            look = FT.normalize(look);
            FT.apply(look);
            el.parentElement.classList.add('on');
            el.parentElement.style.setProperty('--c', el.value);
        }
    });
    panel.addEventListener('change', (e) => {
        if (e.target.dataset.slider || e.target.id === 'tp-color') { applyLook(true); renderThemePanel(); }
    });
    // Modo «Sistema»: seguir los cambios del dispositivo
    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
        if (look.mode === 'system') { applyLook(false); renderThemePanel(); }
    });
}

// NAVEGACIÓN: cada pantalla tiene su #dirección. Así una recarga deja la pantalla donde estaba.
// Las pestañas no apilan historial; Ayuda sí, para que «atrás» vuelva a Ajustes.
const SCREENS = {
    '': { id: 'screen-inicio', title: 'Fuel Tracker' },
    historial: { id: 'screen-historial', title: 'Historial' },
    estadisticas: { id: 'screen-estadisticas', title: 'Estadísticas' },
    ajustes: { id: 'screen-ajustes', title: 'Ajustes' },
    ayuda: { id: 'screen-ayuda', title: 'Ayuda', tab: 'ajustes' }
};
let navDepth = 0;

function currentScreen() {
    const h = location.hash.replace('#', '');
    return SCREENS[h] ? h : '';
}

function go(screen) {
    if (currentScreen() === screen) return;
    navDepth++;
    location.hash = screen;
}

function goBack(fallback) {
    if (navDepth > 0) { navDepth--; history.back(); } else location.replace('#' + fallback);
}

function renderScreen(animate) {
    const cur = currentScreen();
    const paint = () => {
        Object.entries(SCREENS).forEach(([k, sc]) => $(sc.id).classList.toggle('active', k === cur));
        const tab = SCREENS[cur].tab !== undefined ? SCREENS[cur].tab : cur;
        document.querySelectorAll('#tabbar a').forEach(a => {
            if (a.dataset.tab === tab) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
        });
        $('screenTitle').textContent = SCREENS[cur].title;
        document.body.dataset.screen = cur || 'inicio';
        window.scrollTo(0, 0);
        if (cur === '') renderHome();
        if (cur === 'historial') renderHistory();
        if (cur === 'estadisticas') renderStats();
    };
    // Transición suave entre pantallas donde el navegador la permite
    if (animate && document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) document.startViewTransition(paint);
    else paint();
}

function statsVisible() { return currentScreen() === 'estadisticas'; }
function showMain() { if (currentScreen() !== '') location.replace('#'); }
function showHelp() { go('ayuda'); }
function backToSettings() { goBack('ajustes'); }

// CÁLCULO DE CONSUMO MEDIO GLOBAL
function getGlobalAverage(data) {
    const t = tramos(data).filter(Boolean);
    if (!t.length) return null;
    const totalLitros = t.reduce((sum, x) => sum + x.litros, 0);
    const kmDiff = t.reduce((sum, x) => sum + x.km, 0);
    if (kmDiff <= 0) return null;
    return (totalLitros * 100) / kmDiff;
}

function showConsumption(value) {
    const display = document.getElementById('consumptionDisplay');
    const valueEl = document.getElementById('consumptionValue');

    if (value !== null && !isNaN(value)) {
        display.classList.remove('empty');
        valueEl.textContent = fmt(value, 2);
    } else {
        display.classList.add('empty');
        valueEl.textContent = '-';
    }
}

// INICIO: consumo medio, avisos, resumen rápido y últimos repostajes
function renderHome() {
    const data = getAllData();
    showConsumption(getGlobalAverage(data));
    const last = data.length ? data[data.length - 1] : null;
    $('partialIndicator').classList.toggle('visible', !!(last && last.lleno === false));
    updateAlerts(data);
    drawSparkline(data);

    const quick = $('quickStats');
    const recent = $('recentCard');
    if (!data.length) {
        quick.innerHTML = `<div class="card empty-card"><svg class="ico" width="28" height="28"><use href="#i-fuel"/></svg>
            <b>Aún no hay repostajes</b><span>Toca el botón + de abajo para añadir el primero.</span></div>`;
        recent.hidden = true;
        return;
    }
    recent.hidden = false;
    const year = todayIso().slice(0, 4);
    const gastoAnio = data.filter(d => d.fecha.startsWith(year)).reduce((s, d) => s + (d.coste || 0), 0);
    const totalKm = data.length > 1 ? last.km - data[0].km : 0;
    const dias = Math.round((new Date(todayIso()) - new Date(last.fecha)) / 86400000);
    const lastPrice = [...data].reverse().find(d => d.precio);
    const q = (ico, label, value, sub) => `<div class="stat-card"><div class="stat-label"><svg class="ico" width="14" height="14"><use href="#i-${ico}"/></svg>${label}</div><div class="stat-value">${value}</div>${sub ? `<div class="stat-sub">${sub}</div>` : ''}</div>`;
    quick.innerHTML = '<div class="stats-grid">' +
        q('cal', 'Último repostaje', dias === 0 ? 'Hoy' : dias === 1 ? 'Ayer' : 'Hace ' + dias + ' días', shortDate(last.fecha) + ' · ' + fmt(last.km, 0) + ' km') +
        q('euro', 'Gasto en ' + year, gastoAnio > 0 ? fmt(gastoAnio, 0) + ' €' : '–', data.filter(d => d.fecha.startsWith(year)).length + ' repostajes') +
        q('fuel', 'Último €/litro', lastPrice ? fmt(lastPrice.precio, 3) + ' €' : '–', lastPrice ? shortDate(lastPrice.fecha) : '') +
        q('road', 'Kilómetros', totalKm > 0 ? fmt(totalKm, 0) : '–', 'desde ' + shortDate(data[0].fecha) + ' ' + data[0].fecha.slice(0, 4)) +
        '</div>';
    $('recentList').innerHTML = data.slice(-3).reverse().map(e => historyItem(e, false)).join('');
}

// Aviso breve que no bloquea (en lugar de alert), con una acción opcional como «Deshacer»
let toastTimer = null;
function toast(msg, action) {
    let el = $('toast');
    if (!el) {
        el = document.createElement('div');
        el.id = 'toast'; el.className = 'toast'; el.setAttribute('role', 'status');
        document.body.appendChild(el);
    }
    el.textContent = msg;
    if (action) {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = action.label;
        b.onclick = () => { el.classList.remove('on'); action.run(); };
        el.appendChild(b);
    }
    el.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('on'), action ? 5000 : 2200);
}

function cssVar(el, name, fallback) {
    const v = getComputedStyle(el).getPropertyValue(name).trim();
    return v || fallback;
}

function drawSparkline(data) {
    const container = document.getElementById('sparklineContainer');
    const recent = data.slice(-10).filter(d => d.consumo !== null);
    if (data.length < 2 || recent.length < 2) {
        container.style.display = 'none';
        return;
    }
    container.style.display = 'block';

    const canvas = document.getElementById('sparklineChart');
    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 300;
    const height = canvas.clientHeight || 56;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const color = cssVar(document.getElementById('consumptionDisplay'), '--spark', '#6d7cff');
    const values = recent.map(d => d.consumo);
    const maxValue = Math.max(...values);
    const minValue = Math.min(...values);
    const range = maxValue - minValue || 1;
    const pad = 5;
    const step = (width - pad * 2) / (recent.length - 1);
    const pts = values.map((v, i) => [pad + i * step, height - pad - ((v - minValue) / range) * (height - pad * 2)]);

    // Relleno suave bajo la línea
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    ctx.globalAlpha = 1;
    grad.addColorStop(0, color);
    grad.addColorStop(1, 'transparent');
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.lineTo(pts[pts.length - 1][0], height);
    ctx.lineTo(pts[0][0], height);
    ctx.closePath();
    ctx.globalAlpha = 0.18;
    ctx.fillStyle = grad;
    ctx.fill();
    ctx.globalAlpha = 1;

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.stroke();

    // Último punto destacado
    const [lx, ly] = pts[pts.length - 1];
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(lx, ly, 4, 0, Math.PI * 2);
    ctx.fill();
}

// DATOS - LOCALSTROAGE
// Lectura con caché: solo se vuelve a interpretar el JSON si ha cambiado.
// Devuelve una copia para que quien la modifique no toque la caché.
let dataCache = { raw: null, data: [] };
function getAllData() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== dataCache.raw) dataCache = { raw, data: raw ? JSON.parse(raw) : [] };
    return dataCache.data.map(d => Object.assign({}, d));
}

function saveData(data) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    markDirty();
}

// Método del depósito lleno: al llenar, los litros que echas son los que has gastado desde el último lleno.
// Si entre medias hubo repostajes parciales, sus litros se suman al siguiente lleno.
// Devuelve, para cada repostaje lleno, { litros, km } de su tramo; los parciales quedan en null.
function tramos(data) {
    const out = data.map(() => null);
    let ref = 0, acc = 0;
    for (let i = 1; i < data.length; i++) {
        acc += data[i].litros || 0;
        if (data[i].lleno === false) continue;
        const km = data[i].km - data[ref].km;
        if (km > 0 && acc > 0) out[i] = { litros: acc, km };
        ref = i; acc = 0;
    }
    return out;
}

function recalculateConsumptions(data) {
    const t = tramos(data);
    data.forEach((d, i) => {
        d.consumo = t[i] ? parseFloat((t[i].litros * 100 / t[i].km).toFixed(2)) : null;
    });
    return data;
}

// Repinta lo que se ve tras un cambio de datos
function loadData() {
    const cur = currentScreen();
    if (cur === '') renderHome();
    if (cur === 'historial') renderHistory();
    if (cur === 'estadisticas') renderStats();
}

const num = (v) => { const n = parseFloat(String(v).replace(',', '.')); return isFinite(n) ? n : NaN; };

function historyItem(entry, swipe) {
    const det = [fmt(entry.km, 0) + ' km', fmt(entry.litros, 2) + ' L', entry.precio ? fmt(entry.precio, 3) + ' €/L' : '', entry.coste ? fmt(entry.coste, 2) + ' €' : ''].filter(Boolean).join(' · ');
    const cons = entry.consumo ? `<b>${fmt(entry.consumo, 2)}</b><small>l/100 km</small>` : `<small>${entry.lleno === false ? 'parcial' : '–'}</small>`;
    return `<li class="history-item" data-id="${entry.id}">
        ${swipe ? `<div class="history-item-delete-bg" role="button" aria-label="Borrar">${icon('trash', 20)}</div>` : ''}
        <div class="history-item-wrapper"><div class="history-item-content">
            <div class="history-info"><div class="history-date">${longDate(entry.fecha)}${entry.lleno === false ? ' <span class="tag">parcial</span>' : ''}</div><div class="history-details">${det}</div></div>
            <div class="history-consumption">${cons}</div>
        </div></div>
    </li>`;
}

// HISTORIAL: todo, agrupado por mes y filtrable por año
let historyYear = 'all';
function renderHistory() {
    const data = getAllData();
    const list = $('historyList');
    const years = [...new Set(data.map(d => d.fecha.slice(0, 4)))].sort().reverse();
    if (historyYear !== 'all' && !years.includes(historyYear)) historyYear = 'all';
    $('yearChips').innerHTML = years.length > 1 ? ['all', ...years].map(y =>
        `<button type="button" data-year="${y}" aria-pressed="${historyYear === y}">${y === 'all' ? 'Todos' : y}</button>`).join('') : '';
    if (!data.length) {
        list.innerHTML = '<li class="empty-message">Sin repostajes aún. Toca + para añadir el primero.</li>';
        return;
    }
    const rows = data.filter(d => historyYear === 'all' || d.fecha.startsWith(historyYear)).reverse();
    let html = '', month = '';
    rows.forEach(e => {
        const m = e.fecha.slice(0, 7);
        if (m !== month) {
            month = m;
            const inMonth = rows.filter(d => d.fecha.startsWith(m));
            const total = inMonth.reduce((s, d) => s + (d.coste || 0), 0);
            html += `<li class="month-head"><span>${MESES_LARGOS[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}</span><span>${total > 0 ? fmt(total, 2) + ' €' : ''}</span></li>`;
        }
        html += historyItem(e, true);
    });
    list.innerHTML = html;
}
const MESES_LARGOS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

// Gestos del histórico: un único juego de escuchadores para toda la lista.
// Solo cuenta como deslizar si el dedo va claramente en horizontal (al hacer scroll no se abre la papelera).
function initHistoryGestures() {
    const list = $('historyList');
    let item = null, x0 = 0, y0 = 0, wasOpen = false, horizontal = null;
    list.addEventListener('touchstart', (e) => {
        item = e.target.closest('.history-item');
        if (!item || e.target.closest('.history-item-delete-bg')) { item = null; return; }
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
        wasOpen = item.classList.contains('swiped'); horizontal = null;
    }, { passive: true });
    list.addEventListener('touchmove', (e) => {
        if (!item) return;
        const dx = x0 - e.touches[0].clientX, dy = y0 - e.touches[0].clientY;
        if (horizontal === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) horizontal = Math.abs(dx) > Math.abs(dy) * 1.5;
        if (!horizontal) return;
        if (!wasOpen && dx > 50) item.classList.add('swiped');
        if (wasOpen && dx < -30) item.classList.remove('swiped');
    }, { passive: true });
    list.addEventListener('touchend', () => { item = null; }, { passive: true });
    list.addEventListener('click', (e) => {
        const it = e.target.closest('.history-item');
        if (!it) return;
        if (e.target.closest('.history-item-delete-bg')) {
            deleteEntry(it.dataset.id);
            return;
        }
        if (it.classList.contains('swiped')) { it.classList.remove('swiped'); return; }
        openSheet(it.dataset.id);
    });
}

function formatDate(dateStr) {
    const date = new Date(dateStr + 'T00:00:00');
    return date.toLocaleDateString('es-ES', { year: 'numeric', month: 'short', day: 'numeric' });
}

// HOJA PARA AÑADIR O EDITAR UN REPOSTAJE
let editingId = null;

function initSheet() {
    const dlg = $('entrySheet');
    $('entryForm').addEventListener('submit', (e) => { e.preventDefault(); saveSheet(); });
    $('sheetClose').addEventListener('click', () => dlg.close());
    dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); });
    ['km', 'litros', 'precio', 'fecha'].forEach(id => $(id).addEventListener('input', updatePreview));
    $('lleno').addEventListener('change', updatePreview);
    $('deleteBtn').addEventListener('click', () => { const id = editingId; dlg.close(); deleteEntry(id); });
    $('priceSuggest').addEventListener('click', () => { $('precio').value = $('priceSuggest').dataset.v; updatePreview(); });
    // «Siguiente» del teclado salta al campo siguiente
    $('km').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('litros').focus(); } });
    $('litros').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); $('precio').focus(); } });
}

function openSheet(entryId) {
    const data = getAllData();
    const entry = entryId ? data.find(d => d.id == entryId) : null;
    if (entryId && !entry) return;
    editingId = entry ? entry.id : null;
    const others = entry ? data.filter(d => d.id !== entry.id) : data;
    const last = others.length ? others[others.length - 1] : null;
    const lastPrice = [...others].reverse().find(d => d.precio);
    $('sheetTitle').textContent = entry ? 'Editar repostaje' : 'Nuevo repostaje';
    $('saveBtn').lastChild.textContent = entry ? 'Guardar cambios' : 'Guardar repostaje';
    $('deleteBtn').hidden = !entry;
    $('fecha').value = entry ? entry.fecha : todayIso();
    $('km').value = entry ? String(entry.km) : '';
    $('km').placeholder = last ? 'Último: ' + fmt(last.km, 0) : '--';
    $('litros').value = entry ? fmt(entry.litros, 2).replace(/\./g, '') : '';
    $('precio').value = entry && entry.precio ? fmt(entry.precio, 3) : '';
    $('lleno').checked = entry ? entry.lleno !== false : true;
    const sug = $('priceSuggest');
    sug.hidden = !!(entry && entry.precio) || !lastPrice;
    if (lastPrice) { sug.dataset.v = fmt(lastPrice.precio, 3); sug.textContent = 'Usar ' + fmt(lastPrice.precio, 3) + ' €'; }
    updatePreview();
    $('entrySheet').showModal();
    if (!entry) setTimeout(() => $('km').focus(), 60);
}

function readSheet() {
    return { fecha: $('fecha').value, km: num($('km').value.replace(/\./g, '')), litros: num($('litros').value), precio: num($('precio').value), lleno: $('lleno').checked };
}

// Consumo y coste de este repostaje mientras se escribe
function updatePreview() {
    const f = readSheet();
    const out = $('sheetPreview');
    const parts = [];
    if (f.km > 0 && f.litros > 0) {
        const data = getAllData().filter(d => d.id !== editingId);
        const t = tramos(data.concat([{ km: f.km, litros: f.litros, lleno: f.lleno, fecha: f.fecha }]).sort((a, b) => a.fecha.localeCompare(b.fecha) || a.km - b.km));
        const i = data.filter(d => d.fecha < f.fecha || (d.fecha === f.fecha && d.km <= f.km)).length;
        if (t[i]) parts.push('Este tramo: <b>' + fmt(t[i].litros * 100 / t[i].km, 2) + ' l/100 km</b>');
        else if (!f.lleno) parts.push('Parcial: sus litros cuentan en el siguiente lleno');
    }
    if (f.litros > 0 && f.precio > 0) parts.push('Coste: <b>' + fmt(f.litros * f.precio, 2) + ' €</b>');
    out.innerHTML = parts.join(' · ');
}

function saveSheet() {
    const f = readSheet();
    if (!f.fecha || !(f.km > 0) || !(f.litros > 0)) {
        toast('Rellena los km y los litros');
        (!(f.km > 0) ? $('km') : $('litros')).focus();
        return;
    }
    const precio = f.precio > 0 ? f.precio : null;
    let data = getAllData();
    const others = data.filter(d => d.id !== editingId);
    if (!editingId && others.length) {
        const lastEntry = others[others.length - 1];
        if (f.fecha < lastEntry.fecha && !confirm(`La fecha (${longDate(f.fecha)}) es anterior al último repostaje (${longDate(lastEntry.fecha)}). ¿Guardar igualmente?`)) return;
        if (f.km < lastEntry.km && !confirm(`Los km (${fmt(f.km, 0)}) son menos que en el último repostaje (${fmt(lastEntry.km, 0)}). ¿Guardar igualmente?`)) return;
    }
    const fields = { fecha: f.fecha, km: f.km, litros: f.litros, precio, coste: precio ? parseFloat((precio * f.litros).toFixed(2)) : null, lleno: f.lleno };
    if (editingId) {
        const e = data.find(d => d.id === editingId);
        Object.assign(e, fields);
    } else {
        data.push(Object.assign({ id: Date.now(), consumo: null }, fields));
    }
    data.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.km - b.km);
    saveData(recalculateConsumptions(data));
    $('entrySheet').close();
    loadData();
    toast(editingId ? 'Repostaje actualizado' : 'Repostaje guardado');
}

// Borrar con «Deshacer» durante unos segundos
function deleteEntry(entryId) {
    const before = localStorage.getItem(STORAGE_KEY) || '[]';
    const deletedBefore = getSyncState().deleted;
    const data = getAllData().filter(entry => entry.id != entryId);
    rememberDeleted([entryId]);
    saveData(recalculateConsumptions(data));
    loadData();
    toast('Repostaje borrado', {
        label: 'Deshacer',
        run: () => {
            setSyncState({ deleted: deletedBefore });
            saveData(JSON.parse(before));
            loadData();
            toast('Recuperado');
        }
    });
}

// ESTADÍSTICAS

function filterDataByPeriod(data, period) {
    const months = { year: 12, '6months': 6, '3months': 3 }[period];
    if (!months) return data;
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - months);
    const iso = cutoff.toISOString().slice(0, 10);
    return data.filter(d => d.fecha >= iso);
}

function detectAnomalies(data) {
    if (data.length === 0) return null;

    const consumos = data.filter(d => d.consumo !== null).map(d => d.consumo);
    if (consumos.length < 1) return null;

    const lastEntry = data[data.length - 1];
    if (!lastEntry.consumo) return null;

    // Si solo hay 1 repostaje, no hay anomalía aún
    if (consumos.length === 1) return null;

    const promedio = consumos.slice(0, -1).reduce((a, b) => a + b, 0) / (consumos.length - 1);
    const diferencia = Math.abs(lastEntry.consumo - promedio);
    const porcentajeDiferencia = (diferencia / promedio) * 100;

    // Alerta si la diferencia es mayor al 30% del promedio
    if (porcentajeDiferencia > 30) {
        return {
            tipo: 'warning',
            mensaje: `Consumo anómalo: ${lastEntry.consumo.toFixed(2)} l/100km (promedio anterior: ${promedio.toFixed(2)} l/100km, +${porcentajeDiferencia.toFixed(1)}%)`
        };
    }

    return null;
}

function updateAlerts(data) {
    const alertContainer = document.getElementById('alertContainer');

    if (!alertContainer) return;

    const anomaly = detectAnomalies(data);

    if (anomaly) {
        const html = `<div class="alert-box ${anomaly.tipo}">${icon('alert', 18)}<span>${anomaly.mensaje}</span></div>`;
        alertContainer.innerHTML = html;
    } else {
        alertContainer.innerHTML = '';
    }
}

// Chart.js se descarga solo la primera vez que se abren las estadísticas: la pantalla principal carga antes.
let chartLib = null;
function loadChartLib() {
    if (window.Chart) return Promise.resolve();
    if (!chartLib) {
        chartLib = new Promise((resolve, reject) => {
            const sc = document.createElement('script');
            sc.src = 'https://cdnjs.cloudflare.com/ajax/libs/Chart.js/3.9.1/chart.min.js';
            sc.onload = resolve;
            sc.onerror = () => { chartLib = null; reject(new Error('sin Chart.js')); };
            document.head.appendChild(sc);
        });
    }
    return chartLib;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const fmt = (n, dec) => n.toLocaleString('es-ES', { minimumFractionDigits: dec, maximumFractionDigits: dec });
const shortDate = (iso) => { const [, m, d] = iso.split('-'); return Number(d) + ' ' + MESES[Number(m) - 1]; };
const longDate = (iso) => { const [y, m, d] = iso.split('-'); return Number(d) + ' ' + MESES[Number(m) - 1] + ' ' + y; };
const narrow = () => window.matchMedia('(max-width: 520px)').matches;

let statsKey = '';
function renderStats(force) {
    const allData = getAllData();
    const data = filterDataByPeriod(allData, currentFilter);
    const container = $('statsContainer');
    // No repintar si no ha cambiado nada (datos, periodo, tema y ancho)
    const key = dataCache.raw + currentFilter + document.documentElement.getAttribute('style') +
        document.documentElement.dataset.theme + document.documentElement.dataset.mode + narrow();
    if (!force && key === statsKey && container.childElementCount) return;
    statsKey = key;

    if (data.length === 0) {
        destroyCharts();
        container.innerHTML = '<div class="no-data-message">Sin datos en este periodo</div>';
        return;
    }

    const consumos = data.filter(d => d.consumo !== null).map(d => d.consumo);
    // Media real del periodo: litros de todos los tramos / km de esos tramos (no la media de las medias)
    let lt = 0, kt = 0;
    const tr = tramos(allData), ids = new Set(data.map(d => d.id));
    allData.forEach((d, i) => { if (tr[i] && ids.has(d.id)) { lt += tr[i].litros; kt += tr[i].km; } });
    const media = kt > 0 ? lt * 100 / kt : null;
    const gasto = data.reduce((sum, d) => sum + (d.coste || 0), 0);
    const litros = data.reduce((sum, d) => sum + d.litros, 0);
    // km del periodo: desde el repostaje anterior al primero del periodo, si existe
    const firstIdx = allData.findIndex(d => d.id === data[0].id);
    const kmBase = firstIdx > 0 ? allData[firstIdx - 1].km : data[0].km;
    const km = data[data.length - 1].km - kmBase;
    const kpi = (label, value) => `<div class="skpi"><small>${label}</small><b>${value}</b></div>`;
    const conPrecio = data.some(d => d.precio);

    container.innerHTML = `
        <div class="skpis">
            ${kpi('Media', media ? fmt(media, 2) + ' <em>l/100</em>' : '–')}
            ${kpi('Mín · máx', consumos.length ? fmt(Math.min(...consumos), 1) + ' · ' + fmt(Math.max(...consumos), 1) : '–')}
            ${kpi('Kilómetros', km > 0 ? fmt(km, 0) : '–')}
            ${kpi('Litros', fmt(litros, 0))}
            ${kpi('Gasto', gasto > 0 ? fmt(gasto, 0) + ' €' : '–')}
            ${kpi('€ / 100 km', gasto > 0 && km > 0 ? fmt(gasto / km * 100, 2) : '–')}
        </div>
        ${consumos.length > 1 ? '<div class="chart-block"><div class="chart-title">Consumo <span>l/100 km · línea discontinua: media</span></div><div class="chart-container"><canvas id="consumptionChart" role="img" aria-label="Gráfica de consumo"></canvas></div></div>' : ''}
        ${gasto > 0 ? '<div class="chart-block"><div class="chart-title">Gasto por mes <span>€</span></div><div class="chart-container short"><canvas id="monthlySpendChart" role="img" aria-label="Gráfica de gasto mensual"></canvas></div></div>' : ''}
        ${conPrecio ? '<div class="chart-block"><div class="chart-title">Precio del litro <span>€/L</span></div><div class="chart-container short"><canvas id="priceChart" role="img" aria-label="Gráfica del precio del litro"></canvas></div></div>' : ''}
    `;

    loadChartLib().then(() => {
        destroyCharts();
        const ct = chartTheme();
        if ($('consumptionChart')) charts.push(renderChart(data, media, ct));
        if ($('monthlySpendChart')) charts.push(renderMonthlySpendChart(data, ct));
        if ($('priceChart')) charts.push(renderPriceChart(data, ct));
    }).catch(() => {
        container.querySelectorAll('.chart-container').forEach(c => { c.innerHTML = '<div class="no-data-message">Sin conexión: las gráficas se verán cuando vuelva.</div>'; });
    });
}

let charts = [];
function destroyCharts() { charts.forEach(c => c && c.destroy()); charts = []; }

// Colores de las gráficas sacados del tema en uso
function chartTheme() {
    const root = document.documentElement;
    const theme = root.getAttribute('data-theme');
    const mut = cssVar(document.body, '--mut', '#888');
    const fg = cssVar(document.body, '--fg', '#888');
    const line = cssVar(document.body, '--line', 'rgba(128,128,128,.2)');
    const accent = cssVar(root, '--accent-gfx', '#6d7cff');
    const bg = cssVar(document.body, '--p-bg', '#131316');
    const text = cssVar(document.body, '--p-text', '#f2f2f0');
    Chart.defaults.color = mut;
    Chart.defaults.font.family = theme === 'consola' ? 'JetBrains Mono' : 'Inter';
    Chart.defaults.font.size = narrow() ? 11 : 12;
    Chart.defaults.borderColor = line;
    return { fg, mut, line, accent, bg, text, theme, radius: theme === 'consola' ? 2 : 6 };
}

function withAlpha(color, alpha) {
    if (/^#[0-9a-f]{6}$/i.test(color)) {
        const n = parseInt(color.slice(1), 16);
        return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
    }
    return color;
}

// Opciones comunes, pensadas para el dedo: el tooltip sale tocando cualquier punto de la franja vertical
function baseOptions(ct, yFmt, tipLabel, tipTitle) {
    return {
        responsive: true,
        maintainAspectRatio: false,
        resizeDelay: 120,
        animation: { duration: 350 },
        interaction: { mode: 'index', intersect: false },
        layout: { padding: { top: 4, right: 4 } },
        plugins: {
            legend: { display: false },
            tooltip: {
                backgroundColor: ct.bg, titleColor: ct.text, bodyColor: ct.text,
                borderColor: ct.line, borderWidth: 1, padding: 10, cornerRadius: ct.theme === 'consola' ? 4 : 10,
                displayColors: false, titleFont: { weight: '600' },
                filter: (item) => item.datasetIndex === 0,
                callbacks: { label: tipLabel, title: tipTitle }
            }
        },
        scales: {
            x: {
                grid: { display: false },
                border: { display: false },
                ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 14, maxTicksLimit: narrow() ? 4 : 8 }
            },
            y: {
                grid: { color: ct.line, drawBorder: false },
                ticks: { maxTicksLimit: narrow() ? 4 : 6, padding: 6, callback: yFmt }
            }
        }
    };
}

function renderChart(data, media, ct) {
    const rows = data.filter(d => d.consumo !== null);
    const many = rows.length > 24;
    const ctx = $('consumptionChart').getContext('2d');
    const grad = ctx.createLinearGradient(0, 0, 0, ctx.canvas.clientHeight || 200);
    grad.addColorStop(0, withAlpha(ct.accent, 0.28));
    grad.addColorStop(1, withAlpha(ct.accent, 0));
    return new Chart(ctx, {
        type: 'line',
        data: {
            labels: rows.map(d => shortDate(d.fecha)),
            datasets: [{
                data: rows.map(d => d.consumo),
                borderColor: ct.accent,
                backgroundColor: grad,
                borderWidth: 2.5,
                tension: ct.theme === 'consola' ? 0 : 0.35,
                cubicInterpolationMode: 'monotone',
                fill: true,
                pointBackgroundColor: ct.accent,
                pointBorderWidth: 0,
                pointRadius: many ? 0 : 3,
                pointHoverRadius: 6,
                pointHitRadius: 12
            }, {
                data: rows.map(() => media),
                borderColor: withAlpha(ct.mut, 0.7),
                borderWidth: 1.5,
                borderDash: [5, 5],
                pointRadius: 0,
                pointHitRadius: 0,
                fill: false
            }]
        },
        options: baseOptions(ct, v => fmt(v, 1),
            c => fmt(c.parsed.y, 2) + ' l/100 km' + (media ? '  (' + (c.parsed.y >= media ? '+' : '') + fmt((c.parsed.y / media - 1) * 100, 0) + ' %)' : ''),
            items => longDate(rows[items[0].dataIndex].fecha))
    });
}

function renderMonthlySpendChart(data, ct) {
    // Todos los meses entre el primero y el último, también los que no hubo gasto, para que el eje sea real
    const totals = {};
    data.forEach(d => { if (d.coste > 0) { const m = d.fecha.slice(0, 7); totals[m] = (totals[m] || 0) + d.coste; } });
    const keys = Object.keys(totals).sort();
    const months = [];
    let [y, m] = keys[0].split('-').map(Number);
    const [ly, lm] = keys[keys.length - 1].split('-').map(Number);
    while (y < ly || (y === ly && m <= lm)) {
        months.push(y + '-' + String(m).padStart(2, '0'));
        if (++m > 12) { m = 1; y++; }
    }
    const label = k => MESES[Number(k.slice(5)) - 1] + (months.length > 12 || k.slice(5) === '01' || k === months[0] ? ' ' + k.slice(2, 4) : '');
    return new Chart($('monthlySpendChart'), {
        type: 'bar',
        data: {
            labels: months.map(label),
            datasets: [{
                data: months.map(k => totals[k] ? Math.round(totals[k] * 100) / 100 : 0),
                backgroundColor: withAlpha(ct.accent, 0.8),
                hoverBackgroundColor: ct.accent,
                borderRadius: ct.radius,
                maxBarThickness: 28,
                categoryPercentage: 0.7
            }]
        },
        options: Object.assign(baseOptions(ct, v => fmt(v, 0) + ' €',
            c => fmt(c.parsed.y, 2) + ' €',
            items => { const k = months[items[0].dataIndex]; return MESES[Number(k.slice(5)) - 1] + ' ' + k.slice(0, 4); }),
            {}, { scales: { x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, autoSkipPadding: 10 } }, y: { beginAtZero: true, grid: { color: ct.line, drawBorder: false }, ticks: { maxTicksLimit: 4, callback: v => fmt(v, 0) + ' €' } } } })
    });
}

function renderPriceChart(data, ct) {
    const rows = data.filter(d => d.precio);
    return new Chart($('priceChart'), {
        type: 'line',
        data: {
            labels: rows.map(d => shortDate(d.fecha)),
            datasets: [{
                data: rows.map(d => d.precio),
                borderColor: ct.fg,
                borderWidth: 2,
                stepped: ct.theme === 'consola' ? 'middle' : false,
                tension: 0.3,
                cubicInterpolationMode: 'monotone',
                pointRadius: rows.length > 24 ? 0 : 2.5,
                pointBackgroundColor: ct.fg,
                pointHoverRadius: 5,
                pointHitRadius: 12,
                fill: false
            }]
        },
        options: baseOptions(ct, v => fmt(v, 2), c => fmt(c.parsed.y, 3) + ' €/L', items => longDate(rows[items[0].dataIndex].fecha))
    });
}

// IMPORTAR DATOS
function importData() {
    const file = document.getElementById('importFile').files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (e) => {
        try {
            let data = [];

            if (file.name.endsWith('.json')) {
                data = JSON.parse(e.target.result);
            } else if (file.name.endsWith('.csv')) {
                data = parseCSV(e.target.result);
            } else {
                alert('Formato no soportado. Usa JSON o CSV');
                return;
            }

            if (!Array.isArray(data)) {
                alert('Formato inválido');
                return;
            }

            // Recalcular consumos
            data = recalculateConsumptions(data);
            saveData(data);
            setSyncState({ replace: true });
            loadData();
            if (statsVisible()) renderStats();
            toast(`${data.length} repostajes importados`);
            document.getElementById('importFile').value = '';
        } catch (error) {
            alert('Error al importar: ' + error.message);
        }
    };
    reader.readAsText(file);
}

function parseCSV(csv) {
    const lines = csv.trim().split('\n');
    if (lines.length < 2) throw new Error('CSV vacío o inválido');

    const data = [];
    for (let i = 1; i < lines.length; i++) {
        const [fecha, km, litros, consumo] = lines[i].split(',');
        if (fecha && km && litros) {
            data.push({
                id: Date.now() + i,
                fecha: fecha.trim(),
                km: parseFloat(km),
                litros: parseFloat(litros),
                consumo: consumo ? parseFloat(consumo) : null
            });
        }
    }
    return data;
}

// EXPORTAR DATOS
function exportData(format) {
    const data = getAllData();

    if (data.length === 0) {
        alert('No hay datos para exportar');
        return;
    }

    let content, filename, type;

    if (format === 'json') {
        content = JSON.stringify(data, null, 2);
        filename = `fuel-tracker-${new Date().toISOString().split('T')[0]}.json`;
        type = 'application/json';
    } else {
        // CSV
        const headers = 'Fecha,Km,Litros,Consumo(l/100km)\n';
        const rows = data.map(d => `${d.fecha},${d.km},${d.litros},${d.consumo || ''}`).join('\n');
        content = headers + rows;
        filename = `fuel-tracker-${new Date().toISOString().split('T')[0]}.csv`;
        type = 'text/csv;charset=utf-8;';
    }

    const blob = new Blob([content], { type });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.setAttribute('href', url);
    link.setAttribute('download', filename);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// BORRAR TODO
function clearAllData() {
    if (confirm('¿Estás seguro? Esta acción no se puede deshacer.')) {
        rememberDeleted(getAllData().map(d => d.id));
        localStorage.removeItem(STORAGE_KEY);
        markDirty();
        loadData();
        showMain();
        toast('Todos los datos se han borrado');
    }
}

// SERVICE WORKER Y ESTADO DE CONEXIÓN
function registerServiceWorker() {
    if ('serviceWorker' in navigator) {
        // Desregistrar cualquier SW antiguo basado en blob
        navigator.serviceWorker.getRegistrations().then(registrations => {
            registrations.forEach(reg => {
                if (reg.active && reg.active.scriptURL.startsWith('blob:')) {
                    reg.unregister();
                }
            });
        });

        // Registrar el SW. No recarga la página al instalarse o actualizarse: antes lo hacía y, en el móvil,
        // te sacaba de Ajustes a los pocos segundos de abrir la app. Como el SW pide siempre primero a la red,
        // la versión nueva se ve sola la próxima vez que se abra la app.
        navigator.serviceWorker.register('./sw.js').catch(() => { /* opcional */ });
    }

    // Estado de conexión
    updateOnlineStatus();
    window.addEventListener('online', updateOnlineStatus);
    window.addEventListener('offline', updateOnlineStatus);
}

function updateOnlineStatus() {
    const banner = document.getElementById('offlineBanner');
    if (!banner) return;
    if (navigator.onLine) {
        banner.classList.remove('visible');
    } else {
        banner.classList.add('visible');
    }
}

// SINCRONIZACIÓN CON LA RASPBERRY PI
// Solo actúa si la app se sirve desde la Pi (existe /api/datos). En GitHub Pages o abriendo el
// archivo suelto, la API no existe y todo sigue funcionando solo con localStorage, como antes.
// Los datos se guardan siempre primero en el dispositivo; se suben cuando hay conexión.
const SYNC_KEY = 'fuelTrackerSync';
let syncAvailable = false;
let syncRunning = false;
let syncAgain = false;
let syncTimer = null;

function getSyncState() {
    try {
        return Object.assign({ version: null, dirty: false, deleted: [], replace: false, last: null },
            JSON.parse(localStorage.getItem(SYNC_KEY) || '{}'));
    } catch (e) {
        return { version: null, dirty: false, deleted: [], replace: false, last: null };
    }
}

function setSyncState(changes) {
    localStorage.setItem(SYNC_KEY, JSON.stringify(Object.assign(getSyncState(), changes)));
}

function markDirty() {
    setSyncState({ dirty: true });
    if (syncAvailable) {
        clearTimeout(syncTimer);
        syncTimer = setTimeout(syncNow, 300);
    }
    renderSyncStatus();
}

function rememberDeleted(ids) {
    const st = getSyncState();
    setSyncState({ deleted: Array.from(new Set(st.deleted.concat(ids.map(Number)))) });
}

function initSync() {
    const syncBtn = document.getElementById('syncNowBtn');
    if (syncBtn) syncBtn.addEventListener('click', () => syncNow(true));
    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', logout);
    window.addEventListener('online', () => syncNow());
    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') syncNow();
    });
    syncNow();
}

// Une lo del servidor con lo del dispositivo: mismo id → gana el dispositivo; borrados → fuera.
function mergeEntries(serverItems, localItems, deleted) {
    const byId = new Map();
    serverItems.forEach(d => byId.set(Number(d.id), d));
    localItems.forEach(d => byId.set(Number(d.id), d));
    deleted.forEach(id => byId.delete(Number(id)));
    const data = Array.from(byId.values());
    data.sort((a, b) => new Date(a.fecha) - new Date(b.fecha) || a.km - b.km);
    return recalculateConsumptions(data);
}

async function syncNow(manual) {
    if (syncRunning) { syncAgain = true; return; }
    syncRunning = true;
    const before = localStorage.getItem(STORAGE_KEY) + '|' + localStorage.getItem('fuelTrackerVehicleName');
    try {
        for (let attempt = 0; attempt < 3; attempt++) {
            const res = await fetch('api/datos', { credentials: 'same-origin', cache: 'no-store' });
            if (res.status === 404) { syncAvailable = false; break; }
            syncAvailable = true;
            if (res.status === 401) { setSyncState({ needLogin: true }); break; }
            if (!res.ok) throw new Error('HTTP ' + res.status);
            const server = await res.json();
            let st = getSyncState();
            setSyncState({ needLogin: false });

            if (!st.dirty) {
                // Nada pendiente aquí: lo del servidor manda
                const fresh = JSON.stringify(recalculateConsumptions(JSON.parse(JSON.stringify(server.items || []))));
                localStorage.setItem(STORAGE_KEY, fresh);
                if (server.vehiculo) localStorage.setItem('fuelTrackerVehicleName', server.vehiculo);
                // Si la Pi tenía consumos calculados a la antigua, se suben ya corregidos
                const stale = fresh !== JSON.stringify(server.items || []);
                setSyncState({ version: server.version, last: new Date().toISOString(), dirty: stale });
                if (stale) { syncAgain = true; }
                break;
            }

            const localJson = localStorage.getItem(STORAGE_KEY) || '[]';
            const local = JSON.parse(localJson);
            const items = (st.replace || st.version === server.version)
                ? local
                : mergeEntries(server.items || [], JSON.parse(localJson), st.deleted);
            const vehiculo = localStorage.getItem('fuelTrackerVehicleName') || '';
            const put = await fetch('api/datos', {
                method: 'PUT',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ base: server.version, items, vehiculo: vehiculo === 'Gestor de consumo' ? '' : vehiculo })
            });
            if (put.status === 409) continue; // otro dispositivo guardó entre medias: repetir
            if (put.status === 401) { setSyncState({ needLogin: true }); break; }
            if (!put.ok) throw new Error('HTTP ' + put.status);
            const ok = await put.json();
            // Si se ha tocado algo mientras subía, sigue pendiente
            const stillDirty = (localStorage.getItem(STORAGE_KEY) || '[]') !== localJson;
            if (!stillDirty) localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
            setSyncState({ version: ok.version, dirty: stillDirty, deleted: [], replace: false, last: new Date().toISOString() });
            if (stillDirty) syncAgain = true;
            break;
        }
        setSyncState({ error: null });
    } catch (e) {
        // Sin conexión o servidor caído: los cambios quedan pendientes en el dispositivo
        setSyncState({ error: navigator.onLine ? 'No se pudo conectar con la Pi' : 'Sin conexión' });
        if (manual) alert('No se pudo sincronizar ahora. Los cambios quedan guardados en este dispositivo y se subirán solos.');
    } finally {
        syncRunning = false;
        if (before !== localStorage.getItem(STORAGE_KEY) + '|' + localStorage.getItem('fuelTrackerVehicleName')) {
            loadVehicleName();
            loadData();
            if (statsVisible()) renderStats();
        }
        renderSyncStatus();
        if (syncAgain) { syncAgain = false; setTimeout(syncNow, 300); }
    }
    if (manual && syncAvailable && !getSyncState().needLogin && !getSyncState().error) {
        toast('Sincronizado');
    }
}

function renderSyncStatus() {
    const section = document.getElementById('syncSection');
    if (!section) return;
    section.style.display = syncAvailable ? '' : 'none';
    if (!syncAvailable) return;
    const st = getSyncState();
    const el = document.getElementById('syncStatus');
    const login = document.getElementById('loginLink');
    login.style.display = st.needLogin ? '' : 'none';
    let dot = 'ok', txt;
    if (st.needLogin) {
        dot = 'warn'; txt = 'Sesión cerrada: entra para sincronizar';
    } else if (st.error) {
        dot = 'bad'; txt = st.error + (st.dirty ? ' · cambios pendientes de subir' : '');
    } else if (st.dirty) {
        dot = 'warn'; txt = 'Cambios pendientes de subir';
    } else if (st.last) {
        const d = new Date(st.last);
        txt = 'Sincronizado con la Pi · ' + d.toLocaleString('es-ES', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    } else {
        dot = 'warn'; txt = 'Comprobando…';
    }
    el.innerHTML = '<span class="sdot ' + dot + '"></span>';
    el.appendChild(document.createTextNode(txt));
}

async function logout() {
    if (!confirm('¿Cerrar sesión en este dispositivo? Los datos siguen en la Pi.')) return;
    try { await fetch('api/logout', { method: 'POST', credentials: 'same-origin' }); } catch (e) { /* sin conexión */ }
    location.href = 'login';
}

// INICIAR
init();
