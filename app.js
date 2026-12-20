// CONSTANTES
const DB_KEY = 'fuelTrackerData';
const STORAGE_KEY = 'fuelTrackerItems';
let chart = null;
let monthlyChart = null;
let currentFilter = 'all';

// INICIALIZACIÓN
function init() {
    setCurrentDate();
    loadVehicleName();
    loadData();
    attachEventListeners();
    registerServiceWorker();
    initSync();
}

function setCurrentDate() {
    const today = new Date().toISOString().split('T')[0];
    document.getElementById('fecha').value = today;
}

function loadVehicleName() {
    const vehicleName = localStorage.getItem('fuelTrackerVehicleName') || 'Gestor de consumo';
    document.getElementById('header-subtitle').textContent = vehicleName;
    document.getElementById('vehicleNameInput').value = vehicleName === 'Gestor de consumo' ? '' : vehicleName;
}

function saveVehicleName() {
    const input = document.getElementById('vehicleNameInput');
    const vehicleName = input.value.trim() || 'Gestor de consumo';
    localStorage.setItem('fuelTrackerVehicleName', vehicleName);
    document.getElementById('header-subtitle').textContent = vehicleName;
    markDirty();
    alert('Nombre guardado ✓');
}

function attachEventListeners() {
    // Botones navegación
    document.getElementById('settingsBtn').addEventListener('click', toggleSettings);
    initThemePanel();

    // Formulario
    document.getElementById('km').addEventListener('input', calculateConsumption);
    document.getElementById('saveBtn').addEventListener('click', saveEntry);

    // Importar/Exportar
    document.getElementById('importFile').addEventListener('change', importData);
    document.getElementById('exportJsonBtn').addEventListener('click', () => exportData('json'));
    document.getElementById('exportCsvBtn').addEventListener('click', () => exportData('csv'));
    document.getElementById('clearBtn').addEventListener('click', clearAllData);
    document.getElementById('helpBtn').addEventListener('click', showHelp);
    document.getElementById('backToSettingsBtn').addEventListener('click', backToSettings);
    document.getElementById('saveVehicleNameBtn').addEventListener('click', saveVehicleName);

    // Filtros
    document.querySelectorAll('.filter-tab').forEach(tab => {
        tab.addEventListener('click', (e) => {
            document.querySelectorAll('.filter-tab').forEach(t => t.classList.remove('active'));
            e.target.classList.add('active');
            currentFilter = e.target.dataset.filter;
            renderStats();
        });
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
    if (document.getElementById('settingsScreen').classList.contains('active')) renderStats();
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

function toggleSettings() {
    const mainScreen = document.getElementById('mainScreen');
    const settingsScreen = document.getElementById('settingsScreen');

    const helpScreen = document.getElementById('helpScreen');
    const goingHome = settingsScreen.classList.contains('active') || helpScreen.classList.contains('active');

    helpScreen.classList.remove('active');
    mainScreen.classList.toggle('active', goingHome);
    settingsScreen.classList.toggle('active', !goingHome);
    updateSettingsButton();
    window.scrollTo(0, 0);

    if (!goingHome) {
        renderStats();
    }
}

function updateSettingsButton() {
    const btn = document.getElementById('settingsBtn');
    const home = document.getElementById('mainScreen').classList.contains('active');
    btn.innerHTML = icon(home ? 'gear' : 'back', 20);
    btn.setAttribute('aria-label', home ? 'Ajustes' : 'Volver');
    btn.title = home ? 'Ajustes' : 'Volver';
}

function showSettings() {
    document.getElementById('mainScreen').classList.remove('active');
    document.getElementById('settingsScreen').classList.add('active');
    renderStats();
}

function showMain() {
    document.getElementById('settingsScreen').classList.remove('active');
    document.getElementById('helpScreen').classList.remove('active');
    document.getElementById('mainScreen').classList.add('active');
    updateSettingsButton();
}

function showHelp() {
    document.getElementById('settingsScreen').classList.remove('active');
    document.getElementById('helpScreen').classList.add('active');
}

function backToSettings() {
    document.getElementById('helpScreen').classList.remove('active');
    document.getElementById('settingsScreen').classList.add('active');
}

// CÁLCULO DE CONSUMO MEDIO GLOBAL
function getGlobalAverage(data) {
    if (data.length < 2) return null;
    const totalLitros = data.reduce((sum, d) => sum + d.litros, 0);
    const kmDiff = data[data.length - 1].km - data[0].km;
    if (kmDiff <= 0) return null;
    return (totalLitros * 100) / kmDiff;
}

function calculateConsumption() {
    const km = parseFloat(document.getElementById('km').value);
    const data = getAllData();

    if (km && km > 0 && data.length > 0) {
        const totalLitros = data.reduce((sum, d) => sum + d.litros, 0);
        const kmDiff = km - data[0].km;
        if (kmDiff > 0) {
            showConsumption((totalLitros * 100) / kmDiff);
            return;
        }
    }

    showConsumption(getGlobalAverage(data));
}

function showConsumption(value) {
    const display = document.getElementById('consumptionDisplay');
    const valueEl = document.getElementById('consumptionValue');

    if (value !== null && !isNaN(value)) {
        display.classList.remove('empty');
        valueEl.textContent = value.toFixed(2);
    } else {
        display.classList.add('empty');
        valueEl.textContent = '-';
    }
}

// ESTADÍSTICAS EN PANTALLA PRINCIPAL
function updateMainStats() {
    const data = getAllData();
    const consumos = data.filter(d => d.consumo !== null).map(d => d.consumo);

    if (consumos.length === 0) {
        document.getElementById('statAvg').textContent = '-';
        document.getElementById('statMax').textContent = '-';
        document.getElementById('statMin').textContent = '-';
        document.getElementById('statLitros').textContent = '-';
        document.getElementById('statGasto').textContent = '-';
        document.getElementById('statPrecioMedio').textContent = '-';
        document.getElementById('statTotalKm').textContent = '-';
        document.getElementById('statRepostajes').textContent = '-';
        document.getElementById('statCosteKm').textContent = '-';
        return;
    }

    const promedio = consumos.reduce((a, b) => a + b, 0) / consumos.length;
    const maximo = Math.max(...consumos);
    const minimo = Math.min(...consumos);
    const totalLitros = data.reduce((sum, d) => sum + d.litros, 0);

    document.getElementById('statAvg').textContent = promedio.toFixed(2) + ' l/100km';
    document.getElementById('statMax').textContent = maximo.toFixed(2) + ' l/100km';
    document.getElementById('statMin').textContent = minimo.toFixed(2) + ' l/100km';
    document.getElementById('statLitros').textContent = totalLitros.toFixed(1) + ' L';
    const totalGasto = data.reduce((sum, d) => sum + (d.coste || 0), 0);
    const conPrecio = data.filter(d => d.precio);
    const precioMedio = conPrecio.length > 0 ? conPrecio.reduce((sum, d) => sum + d.precio, 0) / conPrecio.length : 0;
    document.getElementById('statGasto').textContent = totalGasto > 0 ? totalGasto.toFixed(2) + ' €' : '-';
    document.getElementById('statPrecioMedio').textContent = precioMedio > 0 ? precioMedio.toFixed(3) + ' €/L' : '-';
    const totalKm = data.length > 1 ? data[data.length - 1].km - data[0].km : 0;
    document.getElementById('statTotalKm').textContent = totalKm > 0 ? totalKm + ' km' : '-';
    document.getElementById('statRepostajes').textContent = data.length;
    const costeKm = (totalGasto > 0 && totalKm > 0) ? (totalGasto / totalKm) : 0;
    document.getElementById('statCosteKm').textContent = costeKm > 0 ? costeKm.toFixed(3) + ' €/km' : '-';
    // Mostrar consumo medio global cuando el formulario está vacío
    const kmInput = document.getElementById('km').value;
    if (!kmInput) {
        showConsumption(getGlobalAverage(data));
    }

    // Indicador de repostaje parcial
    const lastEntry = data.length > 0 ? data[data.length - 1] : null;
    const partialEl = document.getElementById('partialIndicator');
    if (partialEl) {
        partialEl.classList.toggle('visible', !!(lastEntry && lastEntry.lleno === false));
    }

    // Actualizar alertas de anomalías
    updateAlerts();

    // Dibujar sparkline
    drawSparkline(data);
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

// GUARDAR ENTRADA
function saveEntry() {
    const fecha = document.getElementById('fecha').value;
    const km = parseFloat(document.getElementById('km').value);
    const litros = parseFloat(document.getElementById('litros').value);
    const precio = parseFloat(document.getElementById('precio').value) || null;
    const lleno = document.getElementById('lleno').checked;

    if (!fecha || !km || !litros || km <= 0 || litros <= 0) {
        alert('Por favor, rellena todos los campos correctamente');
        return;
    }

    const data = getAllData();

    // VALIDACIÓN 1: Comprobar fecha posterior a la última
    if (data.length > 0) {
        const lastEntry = data[data.length - 1];
        const lastFecha = new Date(lastEntry.fecha);
        const currentFecha = new Date(fecha);

        if (currentFecha < lastFecha) {
            const confirmFecha = confirm(`⚠️ La fecha seleccionada (${fecha}) es anterior a la última fecha registrada (${lastEntry.fecha}).\n\n¿Deseas continuar guardando?`);
            if (!confirmFecha) {
                return;
            }
        }

        // VALIDACIÓN 2: Comprobar km inferior al último
        if (km < lastEntry.km) {
            const confirmKm = confirm(`⚠️ Los km introducidos (${km}) son inferiores al último registro (${lastEntry.km}) km.\n\n¿Deseas continuar guardando?`);
            if (!confirmKm) {
                return;
            }
        }
    }

    let consumo = null;

    if (data.length > 0) {
        const lastEntry = data[data.length - 1];
        const kmDiff = km - lastEntry.km;
        if (kmDiff > 0 && lastEntry.litros) {
            consumo = (lastEntry.litros * 100) / kmDiff;
        }
    }

    const entry = {
        id: Date.now(),
        fecha,
        km,
        litros,
        consumo: consumo ? parseFloat(consumo.toFixed(2)) : null,
        precio,
        coste: (precio && litros) ? parseFloat((precio * litros).toFixed(2)) : null,
        lleno
    };

    data.push(entry);
    saveData(data);

    // Limpiar formulario
    document.getElementById('km').value = '';
    document.getElementById('litros').value = '';
    document.getElementById('precio').value = '';
    setCurrentDate();
    showConsumption(consumo);

    loadData();
    alert('Repostaje guardado ✓');
}

// DATOS - LOCALSTROAGE
function getAllData() {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? JSON.parse(data) : [];
}

function saveData(data) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    markDirty();
}

function recalculateConsumptions(data) {
    for (let i = 1; i < data.length; i++) {
        const current = data[i];
        const previous = data[i - 1];

        const kmDiff = current.km - previous.km;
        if (kmDiff > 0 && previous.litros > 0) {
            current.consumo = parseFloat(((previous.litros * 100) / kmDiff).toFixed(2));
        } else {
            current.consumo = null;
        }
    }
    return data;
}

function loadData() {
    const data = getAllData();
    displayHistory(data);
    updateKmPlaceholder(data);
    updateMainStats();
}

function updateKmPlaceholder(data) {
    const kmInput = document.getElementById('km');
    if (data.length > 0) {
        const lastKm = data[data.length - 1].km;
        kmInput.placeholder = lastKm;
    } else {
        kmInput.placeholder = '--';
    }
}

// MOSTRAR HISTÓRICO
function displayHistory(data) {
    const historyList = document.getElementById('historyList');

    if (data.length === 0) {
        historyList.innerHTML = '<li class="empty-message">Sin repostajes aún</li>';
        return;
    }

    // Últimos 10 en orden inverso
    const recent = data.slice(-10).reverse();
    historyList.innerHTML = recent.map(entry => `
        <li class="history-item" data-id="${entry.id}">
            <div class="history-item-delete-bg" role="button" aria-label="Borrar">${icon('trash', 20)}</div>
            <div class="history-item-wrapper">
                <div class="history-item-content">
                    <div class="history-info">
                        <div class="history-date">${formatDate(entry.fecha)}</div>
<div class="history-details">${entry.km} km • ${entry.litros} L${entry.precio ? ' • ' + entry.precio.toFixed(3) + ' €/L' : ''}${entry.coste ? ' • ' + entry.coste.toFixed(2) + ' €' : ''}</div>                            </div>
                    <div class="history-consumption">${entry.consumo ? entry.consumo.toFixed(2) + ' l/100km' : '-'}</div>
                </div>
            </div>
        </li>
    `).join('');

    // Añadir event listeners para swipe
    document.querySelectorAll('.history-item').forEach(item => {
        let startX = 0;
        let isSwiped = false;

        item.addEventListener('touchstart', (e) => {
            startX = e.touches[0].clientX;
            isSwiped = item.classList.contains('swiped');
        }, false);

        item.addEventListener('touchmove', (e) => {
            if (!isSwiped) {
                const currentX = e.touches[0].clientX;
                const diff = startX - currentX;

                if (diff > 50) {
                    item.classList.add('swiped');
                    isSwiped = true;
                }
            } else {
                const currentX = e.touches[0].clientX;
                const diff = startX - currentX;

                if (diff < 30) {
                    item.classList.remove('swiped');
                    isSwiped = false;
                }
            }
        }, false);

        item.addEventListener('touchend', (e) => {
            // No cerrar swipe si se tocó la papelera
            if (e.target.closest('.history-item-delete-bg')) return;
            const currentX = e.changedTouches[0].clientX;
            const diff = startX - currentX;

            if (diff < 30) {
                item.classList.remove('swiped');
            }
        }, false);

        item.querySelector('.history-item-delete-bg').addEventListener('touchstart', (e) => {
            e.stopPropagation();
        });
        item.querySelector('.history-item-delete-bg').addEventListener('touchend', (e) => {
            e.stopPropagation();
            e.preventDefault();
            if (confirm('¿Deseas eliminar este repostaje?')) {
                deleteEntry(item.dataset.id);
            }
        });
        item.querySelector('.history-item-delete-bg').addEventListener('click', (e) => {
            e.stopPropagation();
            if (confirm('¿Deseas eliminar este repostaje?')) {
                deleteEntry(item.dataset.id);
            }
        });

        // Click para editar
        item.querySelector('.history-item-content').addEventListener('click', () => {
            openEditModal(item.dataset.id);
        });
    });
}

function formatDate(dateStr) {
    const date = new Date(dateStr + 'T00:00:00');
    return date.toLocaleDateString('es-ES', { year: 'numeric', month: 'short', day: 'numeric' });
}

// EDITAR REPOSTAJE
let editingId = null;

function openEditModal(entryId) {
    const data = getAllData();
    const entry = data.find(d => d.id == entryId);
    if (!entry) return;

    editingId = entryId;
    document.getElementById('editFecha').value = entry.fecha;
    document.getElementById('editKm').value = entry.km;
    document.getElementById('editLitros').value = entry.litros;
    document.getElementById('editPrecio').value = entry.precio || '';
    document.getElementById('editLleno').checked = entry.lleno !== false;
    document.getElementById('editModal').classList.add('active');
}

function closeEditModal() {
    document.getElementById('editModal').classList.remove('active');
    editingId = null;
}

function saveEdit() {
    const fecha = document.getElementById('editFecha').value;
    const km = parseFloat(document.getElementById('editKm').value);
    const litros = parseFloat(document.getElementById('editLitros').value);
    const precio = parseFloat(document.getElementById('editPrecio').value) || null;
    const lleno = document.getElementById('editLleno').checked;

    if (!fecha || !km || !litros || km <= 0 || litros <= 0) {
        alert('Por favor, rellena todos los campos correctamente');
        return;
    }

    const data = getAllData();
    const index = data.findIndex(d => d.id == editingId);
    if (index === -1) return;

    data[index].fecha = fecha;
    data[index].km = km;
    data[index].litros = litros;
    data[index].precio = precio;
    data[index].coste = (precio && litros) ? parseFloat((precio * litros).toFixed(2)) : null;
    data[index].lleno = lleno;

    // Reordenar por fecha y km por si se cambió la fecha
    data.sort((a, b) => new Date(a.fecha) - new Date(b.fecha) || a.km - b.km);

    // Recalcular todos los consumos
    const recalculated = recalculateConsumptions(data);
    saveData(recalculated);

    closeEditModal();
    loadData();
    renderStats();
    alert('Repostaje actualizado ✓');
}

// Cerrar modal al hacer clic fuera
document.getElementById('editModal').addEventListener('click', (e) => {
    if (e.target === document.getElementById('editModal')) {
        closeEditModal();
    }
});

function deleteEntry(entryId) {
    const data = getAllData();
    const filteredData = data.filter(entry => entry.id != entryId);
    rememberDeleted([entryId]);

    // Recalcular consumos
    const recalculated = recalculateConsumptions(filteredData);
    saveData(recalculated);

    loadData();
    renderStats();
    alert('Repostaje eliminado ✓');
}

// PANTALLA CONFIGURACIÓN
function showSettings() {
    document.getElementById('mainScreen').classList.remove('active');
    document.getElementById('settingsScreen').classList.add('active');
    renderStats();
}

function showMain() {
    document.getElementById('settingsScreen').classList.remove('active');
    document.getElementById('helpScreen').classList.remove('active');
    document.getElementById('mainScreen').classList.add('active');
    updateSettingsButton();
}

// ESTADÍSTICAS

function filterDataByPeriod(data, period) {
    if (period === 'all') {
        return data;
    }

    const now = new Date();
    let cutoffDate = new Date();

    if (period === 'month') {
        cutoffDate.setMonth(cutoffDate.getMonth() - 1);
    } else if (period === '3months') {
        cutoffDate.setMonth(cutoffDate.getMonth() - 3);
    }

    return data.filter(d => new Date(d.fecha) >= cutoffDate);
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

function updateAlerts() {
    const data = getAllData();
    const alertContainer = document.getElementById('alertContainer');

    if (!alertContainer) {
        console.error('❌ alertContainer no encontrado');
        return;
    }

    const anomaly = detectAnomalies(data);

    if (anomaly) {
        const html = `<div class="alert-box ${anomaly.tipo}">${icon('alert', 18)}<span>${anomaly.mensaje}</span></div>`;
        alertContainer.innerHTML = html;
    } else {
        alertContainer.innerHTML = '';
    }
}

function renderStats() {
    const allData = getAllData();
    const data = filterDataByPeriod(allData, currentFilter);

    if (data.length === 0) {
        document.getElementById('statsContainer').innerHTML = '<div class="no-data-message">Sin datos en este período</div>';
        return;
    }

    // Calcular estadísticas
    const consumos = data.filter(d => d.consumo !== null).map(d => d.consumo);
    const promedio = consumos.length > 0 ? consumos.reduce((a, b) => a + b, 0) / consumos.length : 0;
    const maximo = consumos.length > 0 ? Math.max(...consumos) : 0;
    const minimo = consumos.length > 0 ? Math.min(...consumos) : 0;
    const totalLitros = data.reduce((sum, d) => sum + d.litros, 0);
    const totalKm = data.length > 1 ? data[data.length - 1].km - data[0].km : 0;
    const totalRepostajes = data.length;

    const statsHTML = `
        <div class="chart-title">Consumo (l/100km)</div>
        <div class="chart-container">
            <canvas id="consumptionChart"></canvas>
        </div>
        <div class="chart-container">
            <div class="chart-title">Gasto mensual</div>
            <canvas id="monthlySpendChart"></canvas>
        </div>
    `;

    document.getElementById('statsContainer').innerHTML = statsHTML;

    // Renderizar gráficas
    setTimeout(() => {
        renderChart(data);
        renderMonthlySpendChart(data);
    }, 100);
}

// Colores de las gráficas sacados del tema en uso
function chartTheme() {
    const root = document.documentElement;
    const theme = root.getAttribute('data-theme');
    const fg = cssVar(document.body, '--fg', '#888');
    const mut = cssVar(document.body, '--mut', '#888');
    const line = cssVar(document.body, '--line', 'rgba(128,128,128,.2)');
    const accent = cssVar(root, '--accent-gfx', '#6d7cff');
    const font = cssVar(document.body, '--font', 'system-ui').split(',')[0].replace(/['"]/g, '').trim();
    Chart.defaults.color = mut;
    Chart.defaults.font.family = font === 'var(--mono)' ? 'JetBrains Mono' : font;
    Chart.defaults.borderColor = line;
    return { fg, mut, line, accent, theme, radius: theme === 'consola' ? 2 : 8 };
}

function withAlpha(color, alpha) {
    if (/^#[0-9a-f]{6}$/i.test(color)) {
        const n = parseInt(color.slice(1), 16);
        return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
    }
    return color;
}

function renderChart(data) {
    const ctx = document.getElementById('consumptionChart');
    if (!ctx) return;
    const ct = chartTheme();

    const chartData = data.filter(d => d.consumo !== null).map(d => ({
        fecha: d.fecha,
        consumo: d.consumo
    }));

    if (chart) {
        chart.destroy();
    }

    chart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: chartData.map(d => formatDate(d.fecha)),
            datasets: [{
                label: 'Consumo (l/100km)',
                data: chartData.map(d => d.consumo),
                borderColor: ct.accent,
                backgroundColor: withAlpha(ct.accent, 0.14),
                borderWidth: 2.5,
                tension: ct.theme === 'consola' ? 0 : 0.4,
                fill: true,
                pointBackgroundColor: ct.accent,
                pointBorderColor: ct.accent,
                pointBorderWidth: 0,
                pointRadius: 4,
                pointHoverRadius: 6
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                }
            },
            scales: {
                x: { grid: { display: false } },
                y: {
                    beginAtZero: false,
                    grid: { color: ct.line },
                    ticks: {
                        callback: function (value) {
                            return value.toFixed(1);
                        }
                    }
                }
            }
        }
    });
}

function renderMonthlySpendChart(data) {
    const ctx = document.getElementById('monthlySpendChart');
    if (!ctx) return;
    const ct = chartTheme();

    // Agrupar gastos por mes
    const monthlyData = {};
    data.forEach(d => {
        if (d.coste && d.coste > 0) {
            const month = d.fecha.substring(0, 7); // "2026-03"
            monthlyData[month] = (monthlyData[month] || 0) + d.coste;
        }
    });

    const months = Object.keys(monthlyData).sort();
    if (months.length === 0) {
        ctx.parentElement.style.display = 'none';
        return;
    }

    const labels = months.map(m => {
        const [year, month] = m.split('-');
        const monthNames = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
        return monthNames[parseInt(month) - 1] + ' ' + year.substring(2);
    });
    const values = months.map(m => parseFloat(monthlyData[m].toFixed(2)));

    if (monthlyChart) {
        monthlyChart.destroy();
    }

    monthlyChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Gasto (€)',
                data: values,
                backgroundColor: withAlpha(ct.accent, 0.75),
                borderWidth: 0,
                borderRadius: ct.radius
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    callbacks: {
                        label: function(context) {
                            return context.parsed.y.toFixed(2) + ' €';
                        }
                    }
                }
            },
            scales: {
                x: { grid: { display: false } },
                y: {
                    beginAtZero: true,
                    grid: { color: ct.line },
                    ticks: {
                        callback: function(value) {
                            return value + ' €';
                        }
                    }
                }
            }
        }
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
            renderStats();
            alert(`${data.length} repostajes importados ✓`);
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
        renderStats();
        showMain();
        alert('Todos los datos han sido borrados');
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

        // Registrar el nuevo SW externo
        navigator.serviceWorker.register('./sw.js').then(reg => {
            // Forzar actualización si hay nueva versión
            reg.addEventListener('updatefound', () => {
                const newWorker = reg.installing;
                newWorker.addEventListener('statechange', () => {
                    if (newWorker.state === 'activated') {
                        window.location.reload();
                    }
                });
            });
        }).catch(() => {
            // Service Worker opcional
        });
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
                localStorage.setItem(STORAGE_KEY, JSON.stringify(recalculateConsumptions(server.items || [])));
                if (server.vehiculo) localStorage.setItem('fuelTrackerVehicleName', server.vehiculo);
                setSyncState({ version: server.version, last: new Date().toISOString() });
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
        loadVehicleName();
        loadData();
        if (document.getElementById('settingsScreen').classList.contains('active')) renderStats();
        renderSyncStatus();
        if (syncAgain) { syncAgain = false; setTimeout(syncNow, 300); }
    }
    if (manual && syncAvailable && !getSyncState().needLogin && !getSyncState().error) {
        alert('Sincronizado ✓');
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
