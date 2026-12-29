// Órbita (vista web): lee los registros de <carpeta>\.paneles y los archivos del proyecto, y los envía en vivo a la ventana.
//   node servidor.js <carpeta> [puerto]     Solo escucha en esta PC. Se apaga solo 90 s después de cerrar la ventana.
// Solo LEE el proyecto. Lo único que escribe es .paneles\.orbita-web.json (puerto y proceso), y lo borra al salir.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { trabajo } = require('./trabajos.js');

const carpeta = path.resolve(process.argv[2] || '.');
const paneles = path.join(carpeta, '.paneles');
if (!fs.existsSync(paneles)) { console.error('No hay registros en ' + paneles); process.exit(2); }
const marca = path.join(paneles, '.auditoria');
const esAuditoria = fs.existsSync(marca);
const proyecto = esAuditoria && path.basename(carpeta).toLowerCase() === 'auditoria' ? path.dirname(carpeta) : carpeta;
const aviso = path.join(paneles, '.orbita-web.json');

const MODELOS = {
  claude: ['Claude', 'Coordina y verifica', 'claude'], codex: ['Sol', 'Busca y programa', 'chatgpt'],
  luna: ['Luna', 'Verifica hechos', 'chatgpt'], astra: ['Astra', 'Audita', 'chatgpt'], neon: ['Neon', 'Analiza', 'gemini'],
  helium: ['Helium', 'Lee y valida', 'gemini'], hydrogen: ['Hydrogen', 'Respaldo', 'gemini'], carbon: ['Carbon', 'Audita', 'gemini'],
  haiku: ['Haiku', 'Lee', 'claude'],
};
const ID = new RegExp(`^(${Object.keys(MODELOS).join('|')})(?:-(\\d{1,4}))?$`);
const ANSI = /\x1b\[[0-?]*[ -/]*[@-~]/g;
const MARCA = /^(?:▶ (\d\d:\d\d:\d\d) empieza:\s*(.*)|■ (\d\d:\d\d:\d\d) (terminó bien|terminó con código \S+|no arrancó).*|\[(\d\d:\d\d:\d\d)\]\s*(.*))$/;
const MAX = 3e6; // de un registro enorme se lee solo el final

function leerCola(ruta, max) {
  const st = fs.statSync(ruta);
  const n = Math.min(st.size, max);
  const buf = Buffer.alloc(n);
  const fd = fs.openSync(ruta, 'r');
  try { fs.readSync(fd, buf, 0, n, st.size - n); } finally { fs.closeSync(fd); }
  return buf.toString('utf8').replace(ANSI, '');
}
const cache = new Map();
function analizar(id, ruta) {
  const st = fs.statSync(ruta);
  const previo = cache.get(id);
  if (previo && previo.tam === st.size && previo.mt === st.mtimeMs) return previo.dato;
  // Los registros guardan la hora sin fecha: se parte del día de creación y se suma un día si la hora retrocede.
  const dia = new Date(st.birthtimeMs || st.mtimeMs); dia.setHours(0, 0, 0, 0);
  let base = dia.getTime(), ultimo = 0;
  const instante = (h) => {
    const [a, b, c] = h.split(':').map(Number);
    let t = base + ((a * 60 + b) * 60 + c) * 1000;
    if (ultimo && t < ultimo - 6 * 3600e3) { base += 86400e3; t += 86400e3; }
    ultimo = t; return t;
  };
  const d = { segmentos: [], ultimas: [], tarea: '', nota: '', cola: false, gravedad: null, veredicto: null, detalle: {}, eventos: [], tam: st.size, texto: '', ordenes: '', asignados: '' };
  const ev = (t, tipo, txt) => { d.eventos.push({ t, tipo, txt: String(txt).slice(0, 140) }); if (d.eventos.length > 30) d.eventos.shift(); };
  let encargo = null;
  for (const cruda of leerCola(ruta, MAX).split('\n')) {
    const l = cruda.replace(/\r$/, '').trimEnd();
    if (!l.trim()) continue;
    const m = MARCA.exec(l);
    if (m && m[1]) { d.texto = ''; d.ordenes = ''; d.asignados += ' ' + l.toLowerCase(); }
    if (/-(command|c|lc)\s.* in [a-z]:\\/i.test(l)) d.ordenes = (d.ordenes + '\n' + l.replace(/ in [a-z]:\\.*$/i, '').toLowerCase()).slice(-24000); // Codex escribe cada comando que ejecuta
    d.texto = (d.texto + '\n' + l.toLowerCase()).slice(-24000);
    if (!m) {
      const c = /^(Dónde|Evidencia|Comprobar): (.*)$/.exec(l);
      if (d.gravedad && c) d.detalle[c[1]] = c[2];
      const orden = /-(?:Command|lc?|c)\s+'?(.+?)'?\s+in\s+[A-Za-z]:\\/i.exec(l); // de Codex se muestra el comando, no la ruta de PowerShell
      if (l.trim() !== 'exec') d.ultimas.push((orden ? orden[1] : l.trim()).slice(0, 220)); if (d.ultimas.length > 6) d.ultimas.shift();
    } else if (m[1]) {
      d.segmentos.push({ ini: instante(m[1]), fin: null, ok: null, tarea: (encargo || m[2]).slice(0, 160) });
      d.tarea = encargo || m[2]; ev(ultimo, 'inicio', d.tarea); encargo = null; d.cola = false; d.ultimas = [];
    } else if (m[3]) {
      const abierto = d.segmentos.find((s) => s.fin === null);
      if (abierto) { abierto.fin = instante(m[3]); abierto.ok = m[4] === 'terminó bien'; ev(abierto.fin, abierto.ok ? 'listo' : 'error', abierto.tarea); }
    } else {
      const t = instante(m[5]); const texto = m[6];
      const h = /^Hallazgo · (crítica|alta|media|baja) · (.*)$/.exec(texto);
      const v = /^Veredicto · (\S+) · (.*)$/.exec(texto);
      if (h) { d.gravedad = h[1]; d.tarea = h[2]; ev(t, 'hallazgo', h[2]); } else if (v) { d.veredicto = v[1]; d.detalle.Veredicto = v[2]; ev(t, 'veredicto', v[1] + ': ' + v[2]); }
      else if (texto.startsWith('Documentos · ')) d.asignados = texto.toLowerCase();
      else if (texto.startsWith('Encargo · ')) encargo = texto.slice(10);
      else { d.cola = texto.startsWith('En cola · '); d.nota = d.cola ? texto.slice(10) : texto; d.notaEn = t; if (d.cola) d.tarea = d.nota; ev(t, d.cola ? 'cola' : 'nota', d.nota); }
    }
  }
  d.segmentos = d.segmentos.slice(-60);
  cache.set(id, { tam: st.size, mt: st.mtimeMs, dato: d });
  d.mt = Math.round(st.mtimeMs);
  return d;
}

const texto = (nombre) => { try { return fs.readFileSync(path.join(proyecto, nombre), 'utf8'); } catch { return null; } };
const real = (s) => { const t = (s || '').trim(); return !t || /^<.*>$/.test(t) ? '' : t; }; // las plantillas sin llenar no cuentan
function leerEstado() {
  const s = texto('estado.md');
  if (s === null) return null;
  const campo = (re) => real((re.exec(s) || [])[1]);
  const seccion = (n) => (new RegExp(`^## ${n}\\s*\\n([\\s\\S]*?)(?=^## |$(?![\\s\\S]))`, 'm').exec(s) || [])[1] || '';
  const paso = campo(/^- Paso del flujo:\s*(.*)$/m);
  return {
    tema: campo(/^- Tema:\s*(.*)$/m), modo: campo(/^- Modo:\s*(.*)$/m), etapas: campo(/^- Etapas:\s*(.*)$/m).split(/\s*[,·;]\s*/).filter(Boolean).slice(0, 10), omitidas: campo(/^- Etapas omitidas:\s*(.*)$/m).toLowerCase().split(/\s*[,·;]\s*/).filter(Boolean), mando: campo(/^mando:\s*(.*)$/m),
    paso, etapa: /^\d/.test(paso) ? Math.min(7, parseInt(paso, 10)) : null, situacion: campo(/^- Estado:\s*(.*)$/m),
    espera: seccion('Esperando al usuario').split('\n').map((l) => real(l.replace(/^\s*[-*]\s*/, ''))).filter((l) => l && !/^(nada|ningun[oa]|—|-)\.?$/i.test(l)).slice(0, 8),
  };
}
function leerDatos() {
  const s = texto('registro.md');
  if (s === null) return null;
  const n = { verificado: 0, calculado: 0, aprobado: 0, dudoso: 0, pendiente: 0, falso: 0, otro: 0 };
  let col = -1, colDato = 1;
  const filas = [];
  const suma = (k, c) => { n[k]++; if (filas.length < 400) filas.push([k, (c[colDato] || c[0] || '').replace(/[*`_]/g, '').slice(0, 110)]); };
  for (const l of s.split('\n')) {
    if (!l.trim().startsWith('|')) { col = -1; continue; }
    const c = l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((x) => x.trim());
    if (c.every((x) => /^:?-+:?$/.test(x))) continue;
    if (col < 0) { col = c.findIndex((x) => /^estado/i.test(x)); if (col < 0) col = -2; const q = c.findIndex((x) => /dato|afirmaci|par[áa]metro|descripci/i.test(x)); colDato = q < 0 ? Math.min(1, c.length - 1) : q; continue; }
    if (col < 0) continue;
    const e = (c[col] || '').toLowerCase();
    if (!e) continue;
    if (/❌|falso|no encontrado/.test(e)) suma('falso', c);
    else if (/⏳|pendiente|sin aprobar/.test(e)) suma('pendiente', c);
    else if (/⚠|dudoso/.test(e)) suma('dudoso', c);
    else if (/calculado/.test(e)) suma('calculado', c);
    else if (/aprobado/.test(e)) suma('aprobado', c);
    else if (/✅|verificado/.test(e)) suma('verificado', c);
    else suma('otro', c);
  }
  const total = Object.values(n).reduce((a, b) => a + b, 0);
  return total ? { ...n, total, filas } : null;
}

// Archivos de la carpeta del proyecto (dos niveles). Solo nombre, tamaño y fecha: no se lee su contenido.
let archivosVistos = [], archivosEn = 0;
function listarArchivos() {
  if (Date.now() - archivosEn < 3000) return archivosVistos;
  archivosEn = Date.now(); const lista = [];
  const entrar = (dir, rel, nivel) => {
    let xs = []; try { xs = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const x of xs.slice(0, 400)) {
      if (/^[.~]|^(node_modules|__pycache__|anterior-.*)$/i.test(x.name) || lista.length >= 300) continue;
      if (x.isDirectory()) { if (nivel < 2) entrar(path.join(dir, x.name), rel + x.name + '/', nivel + 1); continue; }
      if (!x.isFile()) continue;
      try { const st = fs.statSync(path.join(dir, x.name)); lista.push({ ruta: rel + x.name, nombre: x.name, tam: st.size, mt: Math.round(st.mtimeMs) }); } catch { /* se movió */ }
    }
  };
  entrar(proyecto, '', 0);
  return (archivosVistos = lista.sort((a, b) => b.mt - a.mt));
}
// Un agente "usa" un archivo si lo nombra en el registro de su tarea actual.
function enUso(texto, lista) {
  const r = [];
  for (const f of lista) { const n = f.nombre.toLowerCase(), i = n.length > 4 ? texto.lastIndexOf(n) : -1; if (i >= 0 && !/[\w-]/.test(texto[i - 1] || ' ')) r.push([i, f.ruta]); }
  return r.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
}

// supuestos.md (ficha de validar-simulacion): cuántos faltan aprobar.
function leerSupuestos() {
  const s = texto('supuestos.md'); if (s === null) return null;
  let total = 0, col = -1; const pend = [];
  for (const l of s.split('\n')) {
    if (!l.trim().startsWith('|')) { col = -1; continue; }
    const c = l.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((x) => x.trim());
    if (c.every((x) => /^:?-+:?$/.test(x))) continue;
    if (col === -1) { col = c.findIndex((x) => /^estado/i.test(x)); if (col < 0) col = -2; continue; }
    if (col < 0 || !c[col]) continue;
    total++; if (!/✅|aprobado/i.test(c[col]) || /⏳|pendiente|sin aprobar|no aprobado/i.test(c[col])) pend.push((c[1] || c[0]).replace(/[*`_]/g, '').slice(0, 90));
  }
  return total ? { total, pend } : null;
}

function foto() {
  const agentes = [];
  const vistos = new Set();
  let archivos = [];
  try { archivos = fs.readdirSync(paneles).filter((f) => f.endsWith('.log')); } catch { /* carpeta movida */ }
  for (const f of archivos) {
    const id = f.slice(0, -4).toLowerCase();
    const m = ID.exec(id);
    if (!m) continue;
    try { agentes.push({ id, modelo: m[1], n: m[2] ? Number(m[2]) : null, ...analizar(id, path.join(paneles, f)) }); vistos.add(id); } catch { /* se lee en la próxima vuelta */ }
  }
  for (const a of [...agentes]) if (!vistos.has(a.modelo)) { vistos.add(a.modelo); agentes.push({ id: a.modelo, modelo: a.modelo, n: null, segmentos: [], ultimas: [], tarea: '', nota: '', cola: false, gravedad: null, veredicto: null, detalle: {}, eventos: [], tam: 0, mt: 0 }); }
  const orden = Object.keys(MODELOS);
  agentes.sort((a, b) => orden.indexOf(a.modelo) - orden.indexOf(b.modelo) || (a.n || 0) - (b.n || 0));
  for (const a of agentes) {
    const [nombre, rol, familia] = MODELOS[a.modelo];
    Object.assign(a, { nombre: a.n ? `${nombre}-${a.n}` : nombre, rol, familia });
    const vivo = a.segmentos.find((s) => s.fin === null);
    const fin = a.segmentos[a.segmentos.length - 1];
    a.estado = a.gravedad ? 'hallazgo' : vivo ? 'curso' : a.cola ? 'cola' : fin ? (fin.ok ? 'listo' : 'error') : a.nota ? 'nota' : 'espera';
    a.desde = vivo ? vivo.ini : null;
  }
  const lista = listarArchivos();
  for (const a of agentes) {
    // [ruta, estado]: ahora = lo último que abrió; leido = lo abrió antes; asignado = se le entregó, sin constancia de cuándo lo mira.
    const abiertos = a.desde || esAuditoria ? enUso(a.ordenes || (esAuditoria ? '' : (a.tarea + '\n' + (a.texto || '')).toLowerCase()), lista) : [];
    const dados = a.gravedad ? [] : a.desde || esAuditoria ? enUso(a.asignados || '', lista).filter((r) => !abiertos.includes(r)) : [];
    a.usa = [...abiertos.map((r, i) => [r, i === 0 && a.desde ? 'ahora' : 'leido']), ...dados.map((r) => [r, 'asignado'])].slice(0, esAuditoria ? 24 : 4);
    delete a.texto; delete a.ordenes; delete a.asignados;
  }
  const eventos = agentes.flatMap((a) => a.eventos.map((e) => ({ ...e, id: a.id, nombre: a.nombre, familia: a.familia }))).sort((a, b) => b.t - a.t).slice(0, 40);
  for (const a of agentes) delete a.eventos;
  let nombre = path.basename(proyecto);
  if (esAuditoria) { try { nombre = fs.readFileSync(marca, 'utf8').trim() || nombre; } catch { /* sin marca */ } }
  return { nombre, auditoria: esAuditoria, agentes, eventos, archivos: lista.slice(0, 60), totalArchivos: lista.length, estado: leerEstado(), datos: leerDatos(), supuestos: leerSupuestos(), trabajo: esAuditoria ? { tipo: 'auditoria' } : trabajo(proyecto, paneles) };
}

const clientes = new Set();
let ultimaFoto = '', sinNadie = Date.now();
const puertoPedido = Number(process.argv[3]) || 0;
const servidor = http.createServer((req, res) => {
  const puerto = servidor.address().port;
  const locales = [`localhost:${puerto}`, `127.0.0.1:${puerto}`];
  const cab = { 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
  const fin = (c, t, cuerpo) => { res.writeHead(c, { ...cab, 'Content-Type': t + '; charset=utf-8' }); res.end(cuerpo); };
  if (!locales.includes(req.headers.host) || req.method !== 'GET') return fin(403, 'text/plain', 'Solo local');
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname === '/') {
    cab['Content-Security-Policy'] = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src data:";
    return fin(200, 'text/html', fs.readFileSync(path.join(__dirname, 'index.html')));
  }
  if (url.pathname === '/orbita.js') return fin(200, 'text/javascript', fs.readFileSync(path.join(__dirname, 'orbita.js')));
  if (url.pathname === '/orbita.css') return fin(200, 'text/css', fs.readFileSync(path.join(__dirname, 'orbita.css')));
  if (url.pathname === '/api/vivo') return fin(200, 'application/json', JSON.stringify({ carpeta, clientes: clientes.size, pid: process.pid }));
  if (url.pathname === '/api/registro') {
    const id = url.searchParams.get('id') || '';
    if (!ID.test(id)) return fin(400, 'text/plain', 'Agente no válido');
    try { return fin(200, 'text/plain', leerCola(path.join(paneles, id + '.log'), 120000)); } catch { return fin(200, 'text/plain', ''); }
  }
  if (url.pathname === '/api/flujo') {
    res.writeHead(200, { ...cab, 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' });
    ultimaFoto = JSON.stringify(foto());
    res.write(`data: ${ultimaFoto}\n\n`);
    clientes.add(res);
    req.on('close', () => { clientes.delete(res); sinNadie = Date.now(); });
    return;
  }
  fin(404, 'text/plain', 'No existe');
});
const limpiar = () => { try { if (JSON.parse(fs.readFileSync(aviso, 'utf8')).pid === process.pid) fs.rmSync(aviso); } catch { /* ya no está */ } };
servidor.listen(puertoPedido, '127.0.0.1', () => {
  const { port } = servidor.address();
  fs.writeFileSync(aviso, JSON.stringify({ puerto: port, pid: process.pid }));
  console.log(`Órbita en http://127.0.0.1:${port}`);
});
servidor.on('error', (e) => { console.error(e.message); process.exit(1); });
let vuelta = 0;
setInterval(() => {
  if (!clientes.size) { if (Date.now() - sinNadie > 90000) { limpiar(); process.exit(0); } return; }
  const nueva = JSON.stringify(foto());
  const latido = ++vuelta % 25 === 0;
  if (nueva !== ultimaFoto) { ultimaFoto = nueva; for (const c of clientes) c.write(`data: ${nueva}\n\n`); }
  else if (latido) for (const c of clientes) c.write(': sigo\n\n');
}, 800);
process.on('SIGINT', () => { limpiar(); process.exit(0); });
