"""Fuel Tracker en la Raspberry Pi: sirve la app y guarda los repostajes en /data para que todos los
dispositivos vean lo mismo. Solo biblioteca estándar.

Datos: /data/datos.json  {"version": n, "items": [...], "vehiculo": "...", "actualizado": "..."}
Copias: /data/copias/datos-AAAA-MM-DD.json (una por día con cambios; se guardan las últimas 60)
Contraseña: variable FUEL_PASSWORD. Sin ella no se pide (solo para usar en casa)."""
import base64, hashlib, hmac, json, os, re, secrets, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlsplit

PORT = int(os.environ.get('PORT', '8080'))
DATA = os.environ.get('DATA_DIR', '/data')
PUBLIC = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'public')
PASSWORD = os.environ.get('FUEL_PASSWORD', '')
DATOS = os.path.join(DATA, 'datos.json')
COPIAS = os.path.join(DATA, 'copias')
SESION = 365 * 86400
MAX_BODY = 2 * 1024 * 1024
FALLOS, BLOQUEO = 5, 15 * 60

TIPOS = {'.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
         '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
         '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml',
         '.ico': 'image/x-icon'}

lock = threading.Lock()
fallos = {}  # ip -> (n, desde)


def ahora():
    return time.strftime('%Y-%m-%dT%H:%M:%S')


def clave():
    """Llave para firmar la cookie. Incluye la contraseña: si la cambias, se cierran todas las sesiones."""
    p = os.path.join(DATA, 'secreto')
    if not os.path.exists(p):
        with open(p, 'w') as f:
            f.write(secrets.token_hex(32))
        os.chmod(p, 0o600)
    with open(p) as f:
        return hashlib.sha256((f.read().strip() + '|' + PASSWORD).encode()).digest()


def firmar(exp):
    return f'{exp}.' + base64.urlsafe_b64encode(hmac.new(clave(), str(exp).encode(), 'sha256').digest()).decode().rstrip('=')


def sesion_valida(cookie):
    if not PASSWORD:
        return True
    m = re.search(r'(?:^|;\s*)fuel=([0-9]+\.[A-Za-z0-9_-]+)', cookie or '')
    if not m:
        return False
    exp = int(m.group(1).split('.')[0])
    return exp > time.time() and hmac.compare_digest(m.group(1), firmar(exp))


def leer():
    try:
        with open(DATOS) as f:
            return json.load(f)
    except FileNotFoundError:
        return {'version': 0, 'items': [], 'vehiculo': '', 'actualizado': ''}


def num(v, nulo=True):
    if v is None or v == '':
        if nulo:
            return None
        raise ValueError
    v = float(v)
    if v != v or abs(v) > 1e9:
        raise ValueError
    return v


def limpiar(items):
    if not isinstance(items, list) or len(items) > 20000:
        raise ValueError('Lista de repostajes no válida')
    out = []
    for it in items:
        if not isinstance(it, dict) or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(it.get('fecha', ''))):
            raise ValueError('Repostaje no válido')
        e = {'id': int(it['id']), 'fecha': it['fecha'], 'km': num(it.get('km'), False),
             'litros': num(it.get('litros'), False), 'consumo': num(it.get('consumo')),
             'precio': num(it.get('precio')), 'coste': num(it.get('coste'))}
        if 'lleno' in it:
            e['lleno'] = bool(it['lleno'])
        out.append(e)
    return out


def guardar(d):
    os.makedirs(COPIAS, exist_ok=True)
    tmp = DATOS + '.tmp'
    with open(tmp, 'w') as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    os.replace(tmp, DATOS)
    with open(os.path.join(COPIAS, f"datos-{time.strftime('%Y-%m-%d')}.json"), 'w') as f:
        json.dump(d, f, ensure_ascii=False, indent=1)
    viejas = sorted(x for x in os.listdir(COPIAS) if x.startswith('datos-'))[:-60]
    for x in viejas:
        os.remove(os.path.join(COPIAS, x))


LOGIN = """<!DOCTYPE html><html lang="es" data-theme="cristal" data-mode="dark"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="theme-color" content="#07080d">
<title>Fuel Tracker · Entrar</title><script src="look.js"></script>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Space+Grotesk:wght@500;600;700&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
<link rel="stylesheet" href="styles.css"></head><body>
<div class="blobs" aria-hidden="true"><i></i><i></i><i></i></div>
<main class="login"><form id="f" class="card">
<div class="header"><div class="brand"><span class="brand-ico" aria-hidden="true"><svg class="ico" width="22" height="22" viewBox="0 0 24 24"><path d="M3 22h12"/><path d="M4 9h10"/><path d="M14 22V4a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v18"/><path d="M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0V9.83a2 2 0 0 0-.59-1.42L18 5"/></svg></span>
<div class="brand-txt"><h1>Fuel Tracker</h1><div class="header-subtitle">Entra para ver tus repostajes</div></div></div></div>
<div class="form-group"><label for="p">Contraseña</label><input type="password" id="p" autocomplete="current-password" autofocus></div>
<button class="btn btn-primary">Entrar</button><p class="err" id="e" role="alert"></p></form></main><script>
document.getElementById('f').onsubmit=async ev=>{ev.preventDefault();const e=document.getElementById('e');e.textContent='';
try{const r=await fetch('api/login',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:document.getElementById('p').value})});
const j=await r.json();if(r.ok){location.href='./';}else{e.textContent=j.error||'No se pudo entrar';}}catch(x){e.textContent='Sin conexión con el servidor';}};
</script></body></html>"""


class H(BaseHTTPRequestHandler):
    server_version = 'FuelTracker'
    sys_version = ''

    def log_message(self, fmt, *args):
        if not self.path.startswith('/healthz'):
            print(f'{ahora()} {self.ip()} {fmt % args}', flush=True)

    def ip(self):
        return self.headers.get('CF-Connecting-IP') or self.headers.get('X-Real-IP') or self.client_address[0]

    def https(self):
        return self.headers.get('X-Forwarded-Proto') == 'https' or 'https' in (self.headers.get('Cf-Visitor') or '')

    def enviar(self, code, body, tipo='application/json; charset=utf-8', extra=None):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False)
        if isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header('Content-Type', tipo)
        self.send_header('Content-Length', str(len(body)))
        self.send_header('X-Content-Type-Options', 'nosniff')
        self.send_header('Referrer-Policy', 'same-origin')
        self.send_header('X-Frame-Options', 'DENY')
        for k, v in (extra or {}).items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(body)

    def cuerpo(self):
        n = int(self.headers.get('Content-Length') or 0)
        if n > MAX_BODY:
            raise ValueError('Demasiado grande')
        return json.loads(self.rfile.read(n) or b'{}')

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        path = urlsplit(self.path).path
        if path == '/healthz':
            return self.enviar(200, {'ok': True})
        if path == '/login':
            return self.enviar(200, LOGIN, 'text/html; charset=utf-8', {'Cache-Control': 'no-store'})
        if path == '/api/datos':
            if not sesion_valida(self.headers.get('Cookie')):
                return self.enviar(401, {'error': 'Inicia sesión'})
            with lock:
                d = leer()
            return self.enviar(200, d, extra={'Cache-Control': 'no-store'})
        if path.startswith('/api/'):
            return self.enviar(404, {'error': 'No existe'})
        # Archivos de la app (públicos: el código ya está en GitHub; los datos van por /api con sesión)
        nombre = 'fuel-tracker.html' if path in ('/', '') else path.lstrip('/')
        f = os.path.realpath(os.path.join(PUBLIC, nombre))
        if not f.startswith(PUBLIC + os.sep) or not os.path.isfile(f):
            return self.enviar(404, 'No existe', 'text/plain; charset=utf-8')
        with open(f, 'rb') as fh:
            body = fh.read()
        tipo = TIPOS.get(os.path.splitext(f)[1], 'application/octet-stream')
        return self.enviar(200, body, tipo, {'Cache-Control': 'no-cache'})

    def do_POST(self):
        path = urlsplit(self.path).path
        if path == '/api/login':
            ip = self.ip()
            n, desde = fallos.get(ip, (0, 0))
            if n >= FALLOS and time.time() - desde < BLOQUEO:
                return self.enviar(429, {'error': 'Demasiados intentos. Prueba dentro de 15 minutos.'})
            try:
                pw = str(self.cuerpo().get('password', ''))
            except Exception:
                return self.enviar(400, {'error': 'Petición no válida'})
            if PASSWORD and not hmac.compare_digest(pw.encode(), PASSWORD.encode()):
                fallos[ip] = (n + 1 if time.time() - desde < BLOQUEO else 1, time.time())
                time.sleep(1)
                return self.enviar(403, {'error': 'Contraseña incorrecta'})
            fallos.pop(ip, None)
            exp = int(time.time()) + SESION
            c = f'fuel={firmar(exp)}; Path=/; Max-Age={SESION}; HttpOnly; SameSite=Lax' + ('; Secure' if self.https() else '')
            return self.enviar(200, {'ok': True}, extra={'Set-Cookie': c})
        if path == '/api/logout':
            c = 'fuel=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax' + ('; Secure' if self.https() else '')
            return self.enviar(200, {'ok': True}, extra={'Set-Cookie': c})
        return self.enviar(404, {'error': 'No existe'})

    def do_PUT(self):
        if urlsplit(self.path).path != '/api/datos':
            return self.enviar(404, {'error': 'No existe'})
        if not sesion_valida(self.headers.get('Cookie')):
            return self.enviar(401, {'error': 'Inicia sesión'})
        try:
            b = self.cuerpo()
            items = limpiar(b.get('items'))
            base = int(b.get('base', -1))
            vehiculo = str(b.get('vehiculo') or '')[:80]
        except Exception as e:
            return self.enviar(400, {'error': f'Datos no válidos: {e}'})
        with lock:
            d = leer()
            if base != d['version']:
                return self.enviar(409, d)  # otro dispositivo guardó antes: el cliente mezcla y reintenta
            d = {'version': d['version'] + 1, 'items': items, 'vehiculo': vehiculo, 'actualizado': ahora()}
            guardar(d)
        return self.enviar(200, {'version': d['version'], 'actualizado': d['actualizado']})


if __name__ == '__main__':
    os.makedirs(DATA, exist_ok=True)
    clave()
    print(f'Fuel Tracker en el puerto {PORT} · contraseña {"activada" if PASSWORD else "DESACTIVADA"}', flush=True)
    ThreadingHTTPServer(('0.0.0.0', PORT), H).serve_forever()
