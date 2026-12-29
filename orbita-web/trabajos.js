// Lee el archivo del trabajo en curso (solo lectura) y lo resume para Órbita: Fluent (.trn), Mechanical (solve.out),
// entrenamientos (CSV, JSONL o trainer_state.json) y flujos de n8n (.json). Los archivos que crecen se leen por partes.
const fs = require('fs');
const path = require('path');
const num = (x) => { const s = String(x ?? '').trim(); if (/^[-+]?nan$/i.test(s)) return NaN; if (/^[-+]?inf(inity)?$/i.test(s)) return Infinity; return s === '' ? undefined : Number(s); };
const fin = (x) => (Number.isFinite(x) ? x : null); // NaN e infinito viajan como null; el aviso se da aparte
const meter = (l, x, max) => { l.push(x); if (l.length > max) l.shift(); };
function avisar(e, texto, grave) { const t = texto.replace(/\s+/g, ' ').trim().replace(/^(.{240}).+$/, '$1…'); if (!t) return; const v = e.avisos.find((a) => a.t === t); if (v) v.n++; else if (e.avisos.length < 40) e.avisos.push({ t, n: 1, grave: !!grave }); }

/* Fluent: una "cresta" por paso de tiempo (o por cada 50 iteraciones si es estacionario). */
const fluent = {
  nuevo: () => ({ vars: [], orden: null, crit: {}, pasosOk: 0, pasos: null, maxIter: null, crestas: [], act: null, ult: null, iter: 0, paso: 0, tiempo: null, conv: 0, avisos: [], fin: false, transitorio: false }),
  linea(e, l) {
    let m;
    if ((m = /^\s*(\d+)\s+((?:[-+]?(?:\d[\d.]*(?:[eE][-+]?\d+)?|nan|inf)\s+)+)(\d+:\d\d:\d\d)\s+(\d+)\s*$/i.exec(l)) && e.vars.length) {
      const v = m[2].trim().split(/\s+/).map(num).slice(0, e.vars.length); if (v.length < e.vars.length) return;
      if (+m[1] === e.iter && !e.act) return; // Fluent repite la última iteración del paso anterior al empezar el siguiente
      e.fin = false; e.iter = +m[1]; e.ult = v.map(fin); if (v.some((x) => !Number.isFinite(x))) avisar(e, 'Residuo no numérico (NaN o infinito)', true);
      if (!e.act || (!e.transitorio && e.act.v.length >= 50)) { e.act = { id: e.transitorio ? e.paso + 1 : e.iter, v: [], ok: false }; meter(e.crestas, e.act, 44); }
      meter(e.act.v, e.ult, 120); return;
    }
    if ((m = /^\s*iter\s+(\S.*?)\s+time\/iter\s*$/.exec(l))) { e.vars = m[1].split(/\s+/); if (e.orden?.length === e.vars.length) { e.crit = Object.fromEntries(e.vars.map((n, i) => [n, e.orden[i]])); e.orden = null; } return; }
    if (/^!\s*\d+\s+solution is converged/.test(l)) { e.conv++; if (e.act) e.act.ok = true; return; }
    if ((m = /Flow time = ([-+\d.eE]+)\s*s?, time step = (\d+)/.exec(l))) { e.transitorio = true; e.tiempo = +m[1]; e.paso = +m[2]; if (e.act) { e.act.id = e.paso; if (e.act.ok) e.pasosOk++; } e.act = null; return; }
    if ((m = /convergence-criteria((?:\s+[\d.]+(?:[eE][-+]?\d+)?)+)/.exec(l))) { e.orden = m[1].trim().split(/\s+/).map(Number); return; } // se atan al nombre en la primera cabecera con igual número de columnas: después Fluent puede dejar de resolver algunas
    if ((m = /number-of-time-steps\s+(\d+)/.exec(l))) { e.pasos = +m[1]; e.transitorio = true; return; }
    if ((m = /max-iterations-per-time-step\s+(\d+)/.exec(l))) { e.maxIter = +m[1]; return; }
    if (/^Transcript closed|Auto-Transcript Stop/.test(l)) { e.fin = true; return; }
    if ((m = /^\s*reversed flow (?:in|on) \d+ faces?(.*)/i.exec(l))) return avisar(e, 'Flujo inverso' + m[1]);
    if (/^>|^\s*;/.test(l)) return;
    if (/divergence detected|floating point exception/i.test(l)) avisar(e, l, true); else if (/^\s*Error\b/i.test(l)) avisar(e, l, true); else if (/^\s*Warning\b/i.test(l)) avisar(e, l);
  },
  salida: (e) => ({ solver: 'Fluent', vars: e.vars.map((n, i) => ({ n, v: e.ult?.[i] ?? null, crit: e.crit[n] ?? null, ok: e.crit[n] != null && e.ult?.[i] != null && e.ult[i] <= e.crit[n] })), crestas: e.crestas.map((c) => ({ id: c.id, ok: c.ok, v: c.v.map((f) => f.map((x) => (x == null ? null : +x.toPrecision(3)))) })), unidad: e.transitorio ? 'paso' : 'bloque', iter: e.iter, paso: e.transitorio ? e.paso : null, pasos: e.pasos, tiempo: e.tiempo, conv: e.transitorio ? e.pasosOk : e.conv, avisos: e.avisos, fin: e.fin, relativo: false }),
};
/* Mechanical (MAPDL): valor dividido por su criterio; por debajo de 1 converge. Una cresta por subpaso. */
const mapdl = {
  nuevo: () => ({ vars: {}, crestas: [], act: null, fila: {}, iter: 0, sub: 0, carga: 0, tiempo: null, tfin: null, conv: 0, bis: 0, ec: null, avisos: [], espera: null, fin: false, seg: null }),
  linea(e, l) {
    let m;
    if (e.espera) { if (l.trim()) { e.espera.t += ' ' + l.trim(); e.espera.k++; } if (!l.trim() || e.espera.k > 2) { if (e.espera.t) avisar(e, e.espera.t, e.espera.g); e.espera = null; } if (!/\*\*\*/.test(l)) return; }
    if ((m = /^\s*(\w+)\s+CONVERGENCE VALUE\s*=\s*([-+.\dE]+)\s+CRITERION=\s*([-+.\dE]+)/i.exec(l))) {
      const [, n] = m, v = +m[2], c = +m[3]; e.vars[n] = { v, crit: c, ok: /CONVERGED/.test(l) }; e.fila[n] = c > 0 ? v / c : null; e.fin = false;
      if (!e.act) { e.act = { id: e.sub + 1, v: [], ok: false }; meter(e.crestas, e.act, 44); } return;
    }
    const volcar = () => { if (e.act && Object.keys(e.fila).length) { meter(e.act.v, e.fila, 120); e.fila = {}; } };
    if (/EQUIL ITER\s+\d+\s+COMPLETED/.test(l)) { e.iter++; volcar(); return; }
    if (/SOLUTION CONVERGED AFTER/.test(l)) { volcar(); e.conv++; if (e.act) e.act.ok = true; return; }
    if ((m = /LOAD STEP\s+(\d+)\s+SUBSTEP\s+(\d+)\s+COMPLETED\.\s+CUM ITER =\s*(\d+)/.exec(l))) { volcar(); e.carga = +m[1]; e.sub = +m[2]; e.iter = +m[3]; e.act = null; return; }
    if ((m = /\*\*\* TIME =\s*([\d.E+-]+)/.exec(l))) { e.tiempo = +m[1]; return; }
    if ((m = /TIME AT END OF THE LOAD STEP[ .]*([\d.E+-]+)/.exec(l))) { e.tfin = +m[1]; return; }
    if ((m = /Number of equations\s*=\s*([\d,]+)/.exec(l))) { e.ec = +m[1].replace(/,/g, ''); return; }
    if (/BISECT/.test(l) && !/SET|OPTION/i.test(l)) { e.bis++; e.act = null; e.fila = {}; }
    if ((m = /^\s*\*\*\* (WARNING|ERROR) \*\*\*/.exec(l))) { e.espera = { t: '', k: 0, g: m[1] === 'ERROR' }; return; }
    if ((m = /^\s*\*(WARNING|ERROR)\*:\s*(.*)/.exec(l))) { avisar(e, m[2], m[1] === 'ERROR'); return; }
    if ((m = /Elapsed Time \(sec\)\s*=\s*([\d.]+)/.exec(l))) { e.seg = +m[1]; e.fin = true; }
  },
  salida(e) {
    const ns = Object.keys(e.vars);
    return { solver: 'Mechanical', vars: ns.map((n) => ({ n: { FORCE: 'Fuerza', DISP: 'Desplazamiento', MOMENT: 'Momento', HEAT: 'Calor', TEMP: 'Temperatura' }[n] || n, ...e.vars[n] })), crestas: e.crestas.map((c) => ({ id: c.id, ok: c.ok, v: c.v.map((f) => ns.map((n) => (f[n] == null ? null : +f[n].toPrecision(3)))) })), unidad: 'subpaso', iter: e.iter, paso: e.sub || null, pasos: null, carga: e.carga, tiempo: e.tiempo, tfin: e.tfin, conv: e.conv, bis: e.bis, ec: e.ec, avisos: e.avisos, fin: e.fin, seg: e.seg, relativo: true, lineal: e.fin && !ns.length };
  },
};
/* Entrenamiento: cualquier tabla con una columna de época o paso y al menos una pérdida. */
const EJE = /^(epoch|época|epoca|step|global_step|iter(ation)?|paso)$/i;
function resumirTabla(filas, avisos) {
  const eje = Object.keys(filas[0] || {}).find((k) => /^(epoch|época|epoca)$/i.test(k)) || Object.keys(filas[0] || {}).find((k) => EJE.test(k));
  const series = {};
  filas.forEach((f, i) => { const x = eje ? num(f[eje]) : i + 1; for (const k in f) { if (EJE.test(k)) continue; const v = num(f[k]); if (v === undefined || typeof v !== 'number' || (Number.isNaN(v) && !/^[-+]?nan$/i.test(String(f[k]).trim()))) continue; if (!Number.isFinite(v)) { if (/loss|p[eé]rdida/i.test(k)) avisar({ avisos }, `${k} dejó de ser un número (NaN o infinito)`, true); continue; } (series[k] ??= []).push([fin(x) ?? i + 1, v]); } });
  return { eje: eje || 'fila', series };
}
function entrenamiento(texto, ext) {
  const avisos = []; let filas = [];
  if (ext === '.json') { const j = JSON.parse(texto); filas = j.log_history || (Array.isArray(j) ? j : []); if (j.max_steps > 0 || j.num_train_epochs) filas.total = j.num_train_epochs || null; }
  else if (ext === '.jsonl') for (const l of texto.split('\n')) { try { if (l.trim()) filas.push(JSON.parse(l)); } catch { /* línea a medio escribir */ } }
  else {
    const ls = texto.split(/\r?\n/); if (!texto.endsWith('\n')) ls.pop(); // la última puede estar a medio escribir
    const sep = (ls[0] || '').includes('\t') ? '\t' : (ls[0] || '').includes(';') ? ';' : ',', cab = (ls[0] || '').split(sep).map((x) => x.trim().replace(/^"|"$/g, ''));
    for (const l of ls.slice(1)) if (l.trim()) { const c = l.split(sep); filas.push(Object.fromEntries(cab.map((k, i) => [k, c[i]]))); }
  }
  const { eje, series } = resumirTabla(filas, avisos), ks = Object.keys(series);
  const val = ks.find((k) => /(val|valid|eval|test).*(loss|p[eé]rdida)/i.test(k)), tr = ks.find((k) => k !== val && /(loss|p[eé]rdida)/i.test(k) && !/(val|valid|eval|test)/i.test(k));
  if (!tr && !val) return null;
  const guia = series[val || tr], mejor = guia.reduce((a, b) => (b[1] < a[1] ? b : a)), ultimo = guia[guia.length - 1];
  const menos = (s) => { if (s.length <= 400) return s; const k = Math.ceil(s.length / 400); return s.filter((_, i) => i % k === 0 || i === s.length - 1); };
  // Hechos, no diagnóstico: la validación empeora mientras el entrenamiento sigue bajando
  if (val && tr && series[tr].length > 1) {
    const sin = guia.filter((p) => p[0] > mejor[0]).length, u = guia[guia.length - 1][1], sube = (u - mejor[1]) / Math.abs(mejor[1] || 1), en = series[tr].filter((p) => p[0] <= mejor[0]).pop();
    if (sin >= 5 && sube >= 0.02 && en && series[tr][series[tr].length - 1][1] < en[1]) avisos.push({ t: `Posible sobreajuste: ${val.trim()} subió ${(sube * 100).toFixed(1).replace('.', ',')} % desde su mejor valor (${/^[eé]p/i.test(eje) ? 'época' : eje} ${mejor[0]}), mientras ${tr.trim()} sigue bajando`, n: 1 });
  }
  return { solver: 'Entrenamiento', eje, tr, val, mejor, ultimo, sinMejora: guia.filter((p) => p[0] > mejor[0]).length, total: filas.total || null, puntos: guia.length, series: Object.fromEntries(ks.slice(0, 14).map((k) => [k, menos(series[k])])), avisos };
}
/* Flujo de n8n: nodos, conexiones y comprobaciones que se pueden hacer sin ejecutarlo. */
function flujoN8n(j, ejec) {
  if (Array.isArray(j)) j = j[0]; if (j?.data?.nodes) j = j.data;
  if (!Array.isArray(j?.nodes) || typeof j.connections !== 'object') return null;
  const nodos = j.nodes.filter((n) => !/stickyNote/i.test(n.type || '')).map((n) => ({ n: String(n.name), tipo: String(n.type || '').split('.').pop().replace(/Trigger$/, ' (disparador)'), x: Number(n.position?.[0]) || 0, y: Number(n.position?.[1]) || 0, off: !!n.disabled, disp: /trigger|webhook|cron|schedule|\.start$/i.test(n.type || '') && !/respondToWebhook/i.test(n.type || '') }));
  const ids = new Map(nodos.map((n, i) => [n.n, i])), uniones = [], avisos = [], toca = new Set();
  for (const [de, tipos] of Object.entries(j.connections || {})) for (const [t, salidas] of Object.entries(tipos || {})) (salidas || []).forEach((s) => (s || []).forEach((c) => { const a = ids.get(de), b = ids.get(c.node); if (a === undefined || b === undefined) return avisar({ avisos }, `Conexión rota: ${de} → ${c.node} (uno de los dos no existe)`, true); uniones.push([a, b, t === 'main' ? 0 : 1]); toca.add(a); toca.add(b); }));
  if (nodos.length && !nodos.some((n) => n.disp && !n.off)) avisar({ avisos }, 'No tiene un disparador activo: no arrancará solo', true);
  if (nodos.length > 1) nodos.forEach((n, i) => { if (!toca.has(i)) avisar({ avisos }, `Nodo suelto, sin conexiones: ${n.n}`); });
  nodos.forEach((n) => { if (n.off) avisar({ avisos }, `Nodo desactivado: ${n.n}`); });
  if (ids.size < nodos.length) avisar({ avisos }, 'Hay nodos con el mismo nombre', true);
  // Solo se nombra el nodo; la clave nunca sale de aquí.
  for (const n of j.nodes) if (/bearer\s+[\w.-]{16,}|\bsk-[\w-]{16,}|\bAIza[\w-]{20,}|\bghp_\w{20,}/i.test(JSON.stringify(n.parameters || {}))) avisar({ avisos }, `Posible clave escrita a mano en: ${n.name}. Usar credenciales de n8n`, true);
  const run = ejec?.data?.resultData?.runData || ejec?.resultData?.runData;
  if (run) nodos.forEach((n) => { const r = run[n.n]?.at(-1); if (r) { n.est = r.error ? 'error' : 'listo'; n.ms = r.executionTime ?? null; if (r.error) avisar({ avisos }, `Falló ${n.n}: ${r.error.message || 'sin detalle'}`, true); } });
  return { solver: 'n8n', nombre: j.name || '', activo: j.active === true, nodos: nodos.slice(0, 80), uniones: uniones.slice(0, 200), ejecutado: !!run, avisos };
}

/* ── Elección del archivo y lectura por partes ── */
const TIPOS = ['investigacion', 'flujo', 'simulacion', 'entrenamiento', 'auditoria'];
const memoria = new Map();
function porPartes(ruta, L) {
  const st = fs.statSync(ruta); let m = memoria.get(ruta);
  if (!m || st.size < m.pos || m.L !== L) { m = { L, pos: 0, resto: '', e: L.nuevo(), sal: null }; memoria.set(ruta, m); }
  if (st.size > m.pos) {
    const fd = fs.openSync(ruta, 'r');
    try { while (m.pos < st.size) { const b = Buffer.alloc(Math.min(4e6, st.size - m.pos)); const n = fs.readSync(fd, b, 0, b.length, m.pos); if (!n) break; m.pos += n; const ls = (m.resto + b.toString('latin1', 0, n)).split(/\r?\n/); m.resto = ls.pop(); for (const l of ls) L.linea(m.e, l); } } finally { fs.closeSync(fd); }
    m.sal = null;
  }
  return { ...(m.sal ??= L.salida(m.e)), mt: Math.round(st.mtimeMs) };
}
function entero(ruta, f, extra = '', clave = ruta) {
  const st = fs.statSync(ruta), firma = `${st.size}:${st.mtimeMs}:${extra}`, m = memoria.get(clave);
  if (m?.firma === firma) return m.sal;
  if (st.size > 40e6) return null;
  let sal; try { sal = f(fs.readFileSync(ruta, 'utf8').replace(/^\ufeff/, '')); } catch { return m?.sal || null; } // a medio guardar: se conserva lo anterior
  if (sal) sal.mt = Math.round(st.mtimeMs);
  memoria.set(clave, { firma, sal }); return sal;
}
const NOMBRES = [[/\.trn$/i, 'simulacion'], [/^solve\.out$/i, 'simulacion'], [/^(results|metrics|training_log|history|log_history|entrenamiento|metricas).*\.(csv|jsonl)$|^trainer_state\.json$/i, 'entrenamiento']];
let hallado = null, halladoEn = 0;
function buscar(proyecto) { // hasta 6 niveles: Workbench guarda solve.out en dp0\SYS\MECH
  if (Date.now() - halladoEn < 10000) return hallado;
  halladoEn = Date.now(); let mejor = null, vistos = 0;
  const entrar = (d, n) => {
    let xs; try { xs = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const x of xs) {
      if (++vistos > 6000 || /^[.~]|^(node_modules|__pycache__|auditoria|anterior-.*|venv|site-packages)$/i.test(x.name)) continue;
      const r = path.join(d, x.name); if (x.isDirectory()) { if (n < 6) entrar(r, n + 1); continue; }
      let t = NOMBRES.find(([re]) => re.test(x.name))?.[1];
      if (!t && n < 3 && /\.json$/i.test(x.name)) { try { const st = fs.statSync(r); if (st.size < 3e6) { const c = entero(r, (s) => ({ n8n: !!flujoN8n(JSON.parse(s)) }), '', '?' + r); if (c?.n8n) t = 'flujo'; } } catch { /* no es JSON */ } }
      if (t) try { const mt = fs.statSync(r).mtimeMs; if (!mejor || mt > mejor.mt) mejor = { tipo: t, archivo: r, mt }; } catch { /* se movió */ }
    }
  };
  entrar(proyecto, 0); return (hallado = mejor);
}
function trabajo(proyecto, paneles) {
  let pedido = null; try { pedido = JSON.parse(fs.readFileSync(path.join(paneles, '.trabajo.json'), 'utf8')); } catch { /* sin indicación: se detecta */ }
  const h = pedido?.archivo ? { tipo: pedido.tipo, archivo: pedido.archivo } : pedido?.tipo === 'investigacion' ? null : buscar(proyecto);
  const tipo = pedido?.tipo || h?.tipo || 'investigacion', r = { tipo, archivo: null, d: null };
  if (!h || (pedido?.tipo && h.tipo && h.tipo !== pedido.tipo)) return r;
  r.archivo = path.basename(h.archivo);
  try {
    const ext = path.extname(h.archivo).toLowerCase();
    if (tipo === 'simulacion') r.d = porPartes(h.archivo, /\.trn$/i.test(h.archivo) || /transcript/i.test(r.archivo) ? fluent : mapdl);
    else if (tipo === 'entrenamiento') { r.d = entero(h.archivo, (s) => entrenamiento(s, ext)); if (r.d && pedido?.total) r.d.total = pedido.total; }
    else if (tipo === 'flujo') {
      const dir = path.dirname(h.archivo), ej = fs.readdirSync(dir).filter((f) => /^(ejecucion|execution).*\.json$/i.test(f)).map((f) => path.join(dir, f)).sort((a, b) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs)[0];
      r.d = entero(h.archivo + '', (s) => flujoN8n(JSON.parse(s), ej ? JSON.parse(fs.readFileSync(ej, 'utf8')) : null), 'f' + (ej ? fs.statSync(ej).mtimeMs : ''));
    }
  } catch (e) { r.error = e.code === 'ENOENT' ? 'El archivo indicado no existe todavía' : e.message; }
  return r;
}
module.exports = { trabajo, TIPOS, _p: { fluent, mapdl, entrenamiento, flujoN8n } };
