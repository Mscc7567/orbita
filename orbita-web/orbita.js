'use strict';
// Terminal viva del equipo. Todo número sale de los registros o de estado.md / registro.md: si un dato no existe, su panel no aparece.
const $ = (id) => document.getElementById(id);
const COLOR = { claude: '#ff9468', gemini: '#6ea6ff', chatgpt: '#3fe0ad' };
const GRAV = { 'crítica': '#ff5470', alta: '#ff9a4d', media: '#ffdc6b', baja: '#86c5ff' };
const DATO = { verificado: ['Verificados', '#3fe0ad'], calculado: ['Calculados', '#6ea6ff'], aprobado: ['Supuestos aprobados', '#b69cff'], dudoso: ['Dudosos', '#ffdc6b'], pendiente: ['Pendientes', '#ff9a4d'], falso: ['Falsos', '#ff5470'], otro: ['Sin clasificar', '#69738a'] };
const ESTADO = { curso: ['Trabajando', '#ffffff'], listo: ['Listo', '#3fe0ad'], error: ['Falló', '#ff5470'], cola: ['En cola', '#ffc266'], espera: ['En espera', '#8f9ab0'], nota: ['Coordinando', '#e9edf5'], hallazgo: ['Hallazgo', '#ffdc6b'] };
const SUCESO = { inicio: ['empieza', '#e9edf5'], listo: ['terminó', '#3fe0ad'], error: ['falló', '#ff5470'], nota: ['nota', '#8f9ab0'], cola: ['en cola', '#ffc266'], hallazgo: ['hallazgo', '#ffdc6b'], veredicto: ['veredicto', '#b69cff'] };
const ETAPAS = ['Acuerdo', 'Registro', 'Búsqueda', 'Fuentes', 'Análisis', 'Simulación', 'Informe', 'Validación'];
const GLIFO = { claude: 0, codex: 1, luna: 2, astra: 3, neon: 4, helium: 5, carbon: 6, hydrogen: 7, haiku: 8 };
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
const SERIE = ['#ffc266', '#6ea6ff', '#3fe0ad', '#ff8fb8', '#b69cff', '#7ee0ff', '#ffdc6b', '#ff9468'];
const TIPO = { flujo: 'Flujo de n8n', simulacion: 'Simulación', entrenamiento: 'Entrenamiento', investigacion: '' };
// Escena que toca: vórtice (investigación y auditoría), crestas (simulación), curvas (entrenamiento) o nodos (flujo).
const escena = () => { const t = D.trabajo; if (D.auditoria || !t?.d) return 'vortice'; return t.tipo === 'flujo' ? 'flujo' : t.tipo === 'entrenamiento' ? 'curvas' : t.tipo === 'simulacion' && t.d.crestas.length ? 'crestas' : 'vortice'; };
const corto = (x) => (x == null ? '—' : x !== 0 && (Math.abs(x) < 0.001 || Math.abs(x) >= 1e6) ? x.toExponential(1) : String(+x.toPrecision(4))).replace('.', ',');
let D = null, elegido = null;
const nuevo = (t, p = {}, ...h) => { const e = document.createElement(t); for (const [k, v] of Object.entries(p)) { if (k === 'clase') e.className = v; else if (k === 'c' || k === 'e') e.style.setProperty('--' + k, v); else e[k] = v; } e.append(...h.filter((x) => x != null)); return e; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const dos = (n) => String(n).padStart(2, '0');
const reloj = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return s >= 3600 ? `${Math.floor(s / 3600)}:${dos(Math.floor(s / 60) % 60)}:${dos(s % 60)}` : `${dos(Math.floor(s / 60))}:${dos(s % 60)}`; };
const hora = (t) => { const d = new Date(t); return `${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`; };
const color = (a) => (a.gravedad ? (a.veredicto === 'descartado' ? '#69738a' : GRAV[a.gravedad]) : COLOR[a.familia]);
const situacion = (a) => (a.gravedad ? `${a.gravedad}${a.veredicto ? ', ' + a.veredicto : ', sin verificar'}` : a.estado === 'curso' ? reloj(Date.now() - a.desde) : ESTADO[a.estado][0]);
const tono = (a) => (a.gravedad ? color(a) : ESTADO[a.estado][1]);
const instancias = (m) => D.agentes.filter((a) => a.modelo === m && a.n);
const dura = (s) => (s.fin || Date.now()) - s.ini;

/* ───────── Paneles ───────── */
const panel = (titulo, nota, clase, ...h) => nuevo('section', { clase: 'panel ' + clase }, nuevo('h2', {}, titulo, nota ? nuevo('span', { textContent: nota }) : null), ...h);
const NS = 'http://www.w3.org/2000/svg';
const svg = (w, h, ...hijos) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('preserveAspectRatio', 'none'); s.append(...hijos); return s; };
const trazo = (d, a) => { const p = document.createElementNS(NS, 'path'); p.setAttribute('d', d); for (const k in a) p.setAttribute(k, a[k]); p.setAttribute('vector-effect', 'non-scaling-stroke'); return p; };
function celdas(lista) { const c = nuevo('div', { clase: 'celdas' }); const l = lista.length; c.style.setProperty('--lado', l <= 40 ? '19px' : l <= 120 ? '12px' : '8px'); c.append(...lista.map(([col, t]) => nuevo('i', { c: col, title: t }))); return c; }
const cuenta = (l) => nuevo('div', { clase: 'cuenta' }, ...l.filter((x) => x[0]).flatMap(([n, t, c]) => [nuevo('i', { c }), nuevo('span', { textContent: t }), nuevo('b', { textContent: n })]));
const muestras = []; // KB escritos por el equipo en cada segundo desde que se abrió la ventana
function simultaneos() {
  const c = []; for (const a of D.agentes) for (const s of a.segmentos) c.push([s.ini, 1], [s.fin || Date.now(), -1]);
  if (!c.length) return null;
  c.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const ini = c[0][0], fin = Math.max(c[c.length - 1][0], ini + 1000); let n = 0, pico = 0; const p = [[0, 0]];
  for (const [t, d] of c) { const x = (t - ini) / (fin - ini) * 100; p.push([x, n]); n += d; pico = Math.max(pico, n); p.push([x, n]); }
  return { p, pico, ahora: D.agentes.filter((a) => a.desde).length };
}
const lista = (l) => nuevo('ul', { clase: 'faltas' }, ...l.map(([c, t]) => nuevo('li', { c, textContent: t, title: t })));
function faltas() {
  const l = [], d = D.trabajo?.d;
  for (const a of D.agentes) if (a.estado === 'error') l.push(['#ff5470', `${a.nombre} falló: ${a.tarea || 'sin detalle'}`]);
  for (const v of d?.avisos || []) if (v.grave) l.push(['#ff5470', v.t]);
  for (const s of D.supuestos?.pend || []) l.push(['#ffc266', 'Supuesto sin aprobar: ' + s]);
  for (const [k, c, t] of [['falso', '#ff5470', 'Falso: '], ['pendiente', '#ff9a4d', 'Pendiente: '], ['dudoso', '#ffdc6b', 'Dudoso: ']]) for (const f of D.datos?.filas || []) if (f[0] === k) l.push([c, t + f[1]]);
  if (D.auditoria) for (const a of D.agentes) if (a.gravedad && !a.veredicto && /crítica|alta/.test(a.gravedad)) l.push([color(a), 'Sin verificar: ' + a.tarea]);
  const menores = D.auditoria ? D.agentes.filter((a) => a.gravedad && !a.veredicto && /media|baja/.test(a.gravedad)) : [];
  if (menores.length) l.push(['#ffdc6b', menores.length === 1 ? 'Sin verificar: ' + menores[0].tarea : `Sin verificar: ${menores.length} hallazgos de gravedad media o baja`]);
  return l;
}
const tabla = (cab, filas) => { const t = nuevo('table', {}, nuevo('tr', {}, ...cab.map((c) => nuevo('th', { textContent: c })))); t.append(...filas.map((f) => nuevo('tr', {}, ...f.map((c) => (c instanceof Node ? nuevo('td', {}, c) : nuevo('td', { textContent: c })))))); return t; };
const marca = (t, c) => { const b = nuevo('b', { textContent: t }); b.style.color = c; return b; };
const progreso = (f) => { const i = nuevo('i'); i.style.width = Math.min(100, f * 100) + '%'; return nuevo('div', { clase: 'avance' }, i); };
let ritmo = null; // pasos por segundo observados desde que se abrió la ventana
function delTrabajo() {
  const t = D.trabajo, d = t?.d, r = []; if (D.auditoria || !t || t.tipo === 'investigacion') return r;
  if (!d) { r.push(panel(TIPO[t.tipo], '', '', nuevo('p', { clase: 'gris', textContent: t.error || (t.archivo ? 'Esperando datos en ' + t.archivo : 'Todavía no hay un archivo que mostrar en la carpeta.') }))); return r; }
  const quieto2 = Date.now() - d.mt > 120000 && !d.fin ? `sin cambios hace ${reloj(Date.now() - d.mt)}` : t.archivo;
  if (t.tipo === 'simulacion') {
    const h = [];
    if (d.pasos && d.paso != null) {
      if (!ritmo || d.paso < ritmo.p) ritmo = { p: d.paso, t: Date.now() };
      const v = (d.paso - ritmo.p) / (Date.now() - ritmo.t) * 1000, falta = d.pasos - d.paso;
      h.push(nuevo('p', { clase: 'gran' }, `${(d.paso / d.pasos * 100).toFixed(1).replace('.', ',')} %`, nuevo('small', { textContent: ` paso ${d.paso} de ${d.pasos}` })), progreso(d.paso / d.pasos));
      if (falta > 0 && v > 0 && d.paso - ritmo.p >= 3) h.push(nuevo('p', { textContent: `Faltan unos ${reloj(falta / v * 1000)} al ritmo actual` }));
    } else if (d.tfin && d.tiempo != null) h.push(nuevo('p', { clase: 'gran' }, `${(d.tiempo / d.tfin * 100).toFixed(0)} %`, nuevo('small', { textContent: ' del tiempo de carga' })), progreso(d.tiempo / d.tfin));
    h.push(nuevo('p', { clase: 'gris', textContent: [d.iter ? `${d.iter} iteraciones` : 'Preparando: aún sin iteraciones', d.tiempo != null && `t = ${corto(d.tiempo)} s`, d.ec && `${d.ec.toLocaleString('es')} ecuaciones`, d.bis ? `${d.bis} bisecciones` : '', d.fin && 'terminó'].filter(Boolean).join(', ') }));
    r.push(panel(d.solver, quieto2, '', ...h));
    if (d.lineal) r.push(panel('Convergencia', '', '', nuevo('p', { clase: 'gris', textContent: 'Análisis lineal: el solver no itera, así que no hay curva que mostrar. Falta la convergencia de malla, que se comprueba aparte.' })));
    else if (d.vars.length) r.push(panel('Residuos', d.paso != null ? `${d.conv} de ${d.paso} convergidos` : '', '', tabla(['', 'valor', 'criterio', ''], d.vars.map((v, i) => [marca(v.n, SERIE[i % 8]), corto(v.v), corto(v.crit), v.crit == null ? '' : marca(v.ok ? '✓' : '✗', v.ok ? '#3fe0ad' : '#ffc266')]))));
  } else if (t.tipo === 'entrenamiento') {
    const ks = Object.keys(d.series), u = (k) => d.series[k][d.series[k].length - 1][1], n = d.ultimo[0];
    const h = d.total ? [nuevo('p', { clase: 'gran' }, `${Math.min(100, n / d.total * 100).toFixed(0)} %`, nuevo('small', { textContent: ` ${ejeEs(d.eje)} ${n} de ${d.total}` })), progreso(n / d.total)] : [nuevo('p', { clase: 'gran' }, String(n), nuevo('small', { textContent: ' ' + ejeEs(d.eje) }))];
    h.push(nuevo('p', { textContent: `Mejor ${d.val || d.tr}: ${corto(d.mejor[1])} en ${d.mejor[0]}` }));
    if (d.sinMejora) h.push(nuevo('p', { clase: d.sinMejora >= 5 ? 'ojo' : 'gris', textContent: `${d.sinMejora} ${d.sinMejora === 1 ? 'registro' : 'registros'} sin mejorar` }));
    r.push(panel('Entrenamiento', quieto2, '', ...h));
    r.push(panel('Métricas', 'última y extremos', '', tabla(['', 'última', 'mín', 'máx'], ks.slice(0, 10).map((k) => { const v = d.series[k].map((p) => p[1]); return [marca(k.trim(), k === d.tr ? '#ffc266' : k === d.val ? '#6ea6ff' : '#c6cede'), corto(u(k)), corto(Math.min(...v)), corto(Math.max(...v))]; }))));
  } else {
    r.push(panel(d.nombre || 'Flujo de n8n', quieto2 === t.archivo ? t.archivo : '', '', nuevo('p', { clase: 'gran' }, String(d.nodos.length), nuevo('small', { textContent: ` nodos, ${d.uniones.length} conexiones` })), nuevo('p', { clase: 'gris', textContent: d.ejecutado ? 'Con los resultados de la última ejecución exportada' : 'Diseño revisado sin ejecutar' })));
  }
  const av = (d.avisos || []).filter((a) => !a.grave || t.tipo === 'flujo');
  if (d.avisos) r.push(panel(t.tipo === 'flujo' ? 'Revisión del flujo' : 'Avisos', String(d.avisos.length), d.avisos.length ? 'rueda' : '', d.avisos.length ? lista((t.tipo === 'flujo' ? av : d.avisos).map((a) => [a.grave ? '#ff5470' : '#ffc266', a.t + (a.n > 1 ? ` (${a.n} veces)` : '')])) : nuevo('p', { clase: 'gris', textContent: t.tipo === 'flujo' ? 'Sin conexiones rotas, nodos sueltos ni claves a la vista.' : 'Ninguno hasta ahora.' })));
  return r;
}
function lados() {
  const A = [], B = [], e = D.estado, d = D.datos, h = D.agentes.filter((a) => a.gravedad);
  if (e?.espera.length) A.push(panel(e.espera.length === 1 ? 'Te espera 1 respuesta' : `Te esperan ${e.espera.length} respuestas`, '', 'espera', nuevo('ul', {}, ...e.espera.map((t) => nuevo('li', { textContent: t })))));
  A.push(...delTrabajo());
  if (D.auditoria) {
    const n = (g) => h.filter((a) => a.gravedad === g && a.veredicto !== 'descartado').length, v = h.filter((a) => a.veredicto).length;
    A.push(panel('Hallazgos', `${v} de ${h.length} revisados`, '', nuevo('p', { clase: 'gran' }, String(h.length), nuevo('small', { textContent: ' encontrados' })), celdas(h.map((a) => [color(a), `${a.nombre}: ${a.tarea}`])),
      cuenta([[n('crítica'), 'Críticos', GRAV['crítica']], [n('alta'), 'Altos', GRAV.alta], [n('media'), 'Medios', GRAV.media], [n('baja'), 'Bajos', GRAV.baja], [h.length - n('crítica') - n('alta') - n('media') - n('baja'), 'Descartados', '#69738a']])));
  } else if (d) {
    const f = d.verificado + d.calculado + d.aprobado;
    A.push(panel('Registro de datos', `${d.total} datos`, '', nuevo('p', { clase: 'gran' }, `${(f / d.total * 100).toFixed(1).replace('.', ',')} %`, nuevo('small', { textContent: ' firmes' })), celdas(d.filas.map(([k, t]) => [DATO[k][1], `${t} (${DATO[k][0].toLowerCase()})`])),
      cuenta(Object.entries(DATO).map(([k, [t, c]]) => [d[k], t, c])), nuevo('p', { clase: 'formula', textContent: `F = (${d.verificado} + ${d.calculado} + ${d.aprobado}) / ${d.total} = ${(f / d.total).toFixed(3).replace('.', ',')}`, title: 'Verificados + calculados + supuestos aprobados, entre el total' })));
  }
  const fl = faltas(), hay = D.datos || D.supuestos || fl.length;
  if (hay) B.push(panel('Qué falta para terminar', fl.length ? String(fl.length) : '', 'rueda crece2', fl.length ? lista(fl) : nuevo('p', { clase: 'gris', textContent: 'Nada pendiente a la vista.' })));
  const s = simultaneos();
  if (s) {
    const y = (n) => 38 - n / s.pico * 34, linea = s.p.map(([x, n], i) => `${i ? 'L' : 'M'}${x.toFixed(2)} ${y(n).toFixed(1)}`).join('');
    B.push(panel('Agentes a la vez', `ahora ${s.ahora}, máximo ${s.pico}`, 'crece', svg(100, 40, trazo(linea + 'L100 40L0 40Z', { fill: 'rgba(182,156,255,.2)' }), trazo(linea, { fill: 'none', stroke: '#b69cff', 'stroke-width': 1.5 }))));
  }
  const pico = Math.max(...muestras, 0.01), ult = muestras[muestras.length - 1] || 0;
  if (!hay || innerHeight > 940) B.push(panel('Salida en vivo', `${ult.toFixed(1).replace('.', ',')} KB/s`, 'crece', svg(180, 40, trazo('M0 39.5H180', { stroke: '#2a3144' }), trazo(muestras.map((m, i) => (m ? `M${(90 - muestras.length + i) * 2 + 1} 40V${(40 - m / pico * 36).toFixed(1)}` : '')).join('') || 'M0 40', { stroke: '#ffc266', 'stroke-width': 1.6 }))));
  const por = {};
  for (const a of D.agentes) for (const g of a.segmentos) { const k = por[a.modelo] ??= { t: 0, n: a.n ? a.nombre.replace(/-\d+$/, '') : a.nombre, f: a.familia }; k.t += dura(g); }
  const o = Object.values(por).sort((a, b) => b.t - a.t), mx = o[0]?.t || 1;
  if (o.length) B.push(panel('Trabajo por modelo', 'tiempo total', '', nuevo('ul', { clase: 'barras' }, ...o.map((k) => { const i = nuevo('i', { c: COLOR[k.f] }); i.style.width = k.t / mx * 100 + '%'; return nuevo('li', {}, nuevo('span', { textContent: k.n }), i, nuevo('span', { textContent: reloj(k.t) })); }))));
  $('datosA').replaceChildren(...A); $('datosB').replaceChildren(...B);
}
let modulos = new Map();
// Solo líneas enteras: la que no cabe completa se oculta en vez de salir cortada
function recortar() { for (const m of modulos.values()) { const c = m.children[4], n = Math.floor((c.clientHeight + 1) / 16.7); [...c.children].forEach((x, i, l) => { x.hidden = i < l.length - n; }); } }
function hacerModulos() {
  const padres = D.agentes.filter((a) => !a.n), vistos = new Set();
  for (const a of padres) {
    vistos.add(a.id);
    let m = modulos.get(a.id);
    if (!m) { m = nuevo('button', { clase: 'mod', onclick: () => abrir(a.id) }, nuevo('b', { textContent: a.nombre, title: a.rol }), nuevo('span', { clase: 'hueco' }), nuevo('strong'), nuevo('em'), nuevo('code'), nuevo('span', { clase: 'tar' })); m.style.setProperty('--c', COLOR[a.familia]); modulos.set(a.id, m); }
    const donde = $(D.auditoria ? (a.modelo === 'carbon' ? 'modB' : 'modA') : a.familia === 'gemini' ? 'modB' : 'modA');
    if (m.parentNode !== donde) donde.append(m);
    const ins = instancias(a.modelo), act = ins.filter((i) => i.desde).length, malos = ins.filter((i) => i.estado === 'error').length;
    m.classList.toggle('vivo', !!a.desde || act > 0); m.classList.toggle('fallo', a.estado === 'error'); m.style.setProperty('--e', act && !a.desde ? '#fff' : tono(a));
    const [, , st, em, cod, tar] = m.children;
    st.textContent = D.auditoria && ins.length ? `${ins.length} ${ins.length === 1 ? 'hallazgo' : 'hallazgos'}` : act && !a.desde ? `${act} ${act === 1 ? 'lote activo' : 'lotes activos'}` : ins.length && !D.auditoria && ['nota', 'espera'].includes(a.estado) ? (malos ? `${malos} ${malos === 1 ? 'lote falló' : 'lotes fallaron'}` : 'Listo') : situacion(a);
    if (st.textContent === 'Listo') m.style.setProperty('--e', '#3fe0ad'); else if (malos && /fall/.test(st.textContent)) m.style.setProperty('--e', '#ff5470');
    em.textContent = em.title = a.tarea || a.nota || a.rol;
    cod.replaceChildren(...[...a.ultimas, ...(D.auditoria ? [] : ins.filter((i) => i.desde && i.ultimas.length).map((i) => `${i.nombre}: ${i.ultimas[i.ultimas.length - 1]}`))].slice(-6).map((l) => nuevo('span', { textContent: l, title: l })));
    const t = [...a.segmentos, ...ins.flatMap((i) => i.segmentos)].sort((x, y) => x.ini - y.ini).slice(-18), mx = Math.max(1, ...t.map(dura));
    tar.replaceChildren(...t.map((s) => { const i = nuevo('i', { clase: s.fin === null ? 'act' : s.ok ? '' : 'mal', title: `${s.tarea}: ${reloj(dura(s))}` }); i.style.height = Math.max(10, dura(s) / mx * 100) + '%'; return i; }));
  }
  for (const [id, m] of modulos) if (!vistos.has(id)) { m.remove(); modulos.delete(id); }
}
// La carpeta: primero lo que se está usando, luego lo que acaba de cambiar.
let tejas = new Map();
// El hallazgo dice en qué archivo está; el nombre debe aparecer entero (no "informe.md" dentro de "mi_informe.md")
const citado = (donde, nombre) => { const t = (donde || '').toLowerCase(), n = nombre.toLowerCase(), i = t.indexOf(n); return i >= 0 && !/[\p{L}\d_-]/u.test(t[i - 1] || ' ') && !/[\p{L}\d_-]/u.test(t[i + n.length] || ' '); };
function carpeta() {
  const us = new Map(); for (const a of D.agentes) for (const [r, e] of a.usa || []) (us.get(r) || us.set(r, []).get(r)).push([a, e]);
  const activo = (r) => us.get(r)?.some(([a, e]) => a.desde && e !== 'asignado');
  const orden = [...D.archivos].sort((a, b) => us.has(b.ruta) - us.has(a.ruta) || b.mt - a.mt).slice(0, 24).sort((a, b) => us.has(b.ruta) - us.has(a.ruta) || a.ruta.localeCompare(b.ruta));
  $('carpeta').hidden = !D.totalArchivos; $('carpetaNombre').textContent = D.nombre; $('carpetaNota').textContent = `${D.totalArchivos} archivos${us.size ? ', ' + (D.auditoria ? us.size + ' en la auditoría' : us.size + ' en uso') : ''}`;
  tejas = new Map();
  $('archivos').replaceChildren(...orden.map((f) => { const u = us.get(f.ruta), nuevoAhora = Date.now() - f.mt < 12000, ya = u?.find(([a, e]) => e === 'ahora' && a.desde), l = nuevo('li', { clase: ya ? 'usa ahora' : u && activo(f.ruta) ? 'usa' : u ? 'dado' : nuevoAhora ? 'cambio' : '', title: `${f.ruta}\n${(f.tam / 1024).toFixed(1)} KB, modificado ${hora(f.mt)}${u ? '\n' + u.map(([a, e]) => `${a.nombre}: ${{ ahora: 'lo tiene abierto', leido: 'ya lo abrió', asignado: 'lo recibió' }[e]}`).join('\n') : ''}` }, nuevo('b', { textContent: (f.nombre.split('.').pop() || '?').slice(0, 5) }), nuevo('span', { textContent: f.nombre.replace(/\.[^.]+$/, '') })); if (u) { l.style.setProperty('--c', COLOR[(ya || u[0])[0].familia]); l.append(nuevo('em', {}, ...u.slice(0, 4).map(([a, e]) => { const q = nuevo('i'); q.style.background = e === 'asignado' ? 'transparent' : COLOR[a.familia]; q.style.borderColor = COLOR[a.familia]; return q; }))); } const hz = D.agentes.filter((a) => a.gravedad && a.veredicto !== 'descartado' && citado(a.detalle?.['Dónde'], f.nombre)); if (hz.length) { const p = ['crítica', 'alta', 'media', 'baja'].find((g) => hz.some((a) => a.gravedad === g)); const s = nuevo('strong', { textContent: hz.length }); s.style.background = GRAV[p]; l.append(s); l.title += `\n${hz.length === 1 ? '1 hallazgo' : hz.length + ' hallazgos'}: ` + hz.map((a) => `${a.nombre} (${a.gravedad})`).join(', '); } tejas.set(f.ruta, l); return l; }));
}
let visto = 0;
function pintar() {
  const { estado: e, agentes } = D;
  document.title = `Órbita: ${D.nombre}`;
  $('nombre').textContent = e?.tema || D.nombre;
  $('modo').textContent = D.auditoria ? 'Auditoría independiente' : [TIPO[D.trabajo?.tipo], e?.modo && `Modo ${e.modo.toLowerCase()}`, e?.mando && `al mando: ${e.mando}`].filter(Boolean).join(', ') || D.nombre;
  const seg = agentes.flatMap((a) => a.segmentos), ini = Math.min(...seg.map((s) => s.ini)), fin = seg.some((s) => s.fin === null) ? Date.now() : Math.max(...seg.map((s) => s.fin));
  const c = [['Activos', agentes.filter((a) => a.desde).length, '#fff'], ['Tareas hechas', seg.filter((s) => s.ok).length, '#3fe0ad'], ['Fallos', seg.filter((s) => s.ok === false && s.fin).length, '#ff5470']];
  if (seg.length) c.push(['Duración', reloj(fin - ini), '']);
  c.push(['Hora', hora(Date.now()), '']);
  $('cifras').replaceChildren(...c.map(([t, v, col]) => { const d = nuevo('div', {}, nuevo('dt', { textContent: t }), nuevo('dd', { textContent: v })); if (col && v) d.style.setProperty('--c', col); return d; }));
  $('etapas').replaceChildren(...(D.auditoria || e?.etapa == null || (['flujo', 'entrenamiento'].includes(D.trabajo?.tipo) && !e.etapas.length) ? [] : (e.etapas.length ? e.etapas : ETAPAS).map((n, i) => { const no = e.omitidas?.includes(n.toLowerCase()) && i !== e.etapa; return nuevo('li', { clase: no ? 'omitida' : i < e.etapa ? 'hecha' : i === e.etapa ? 'ahora' : '', textContent: n, title: no ? n + ': no se hizo en este trabajo' : n }); })));
  $('cintaLista').replaceChildren(...D.eventos.slice(0, 14).map((v) => { const l = nuevo('li', { clase: visto && v.t > visto ? 'nuevo' : '' }, `${hora(v.t)} `, nuevo('b', { textContent: v.nombre }), ` ${SUCESO[v.tipo][0]}: ${v.txt.slice(0, 60)}`); l.style.setProperty('--c', COLOR[v.familia]); return l; }));
  $('sucLista').replaceChildren(...D.eventos.map((v) => { const l = nuevo('li', { title: v.txt }, nuevo('time', { textContent: hora(v.t) }), nuevo('b', { textContent: v.nombre }), nuevo('i', { textContent: SUCESO[v.tipo][0] }), nuevo('span', { textContent: v.txt })); l.style.setProperty('--c', COLOR[v.familia]); l.style.setProperty('--e', SUCESO[v.tipo][1]); return l; }));
  $('sucNota').textContent = `${D.eventos.length} más recientes`; visto = D.eventos[0]?.t || 1;
  hacerModulos(); document.body.classList.toggle('sinB', !$('modB').childElementCount); carpeta(); lados(); tiempo(); preparar();
  if (elegido && $('ficha').open) ficha();
}
function tiempo() {
  const con = D.agentes.filter((a) => a.segmentos.length);
  if (!con.length) { $('carriles').textContent = 'Empieza con la primera tarea.'; return; }
  const vivo = con.some((a) => a.desde), ini = Math.min(...con.flatMap((a) => a.segmentos.map((s) => s.ini)));
  const fin = Math.max(vivo ? Date.now() : 0, ...con.flatMap((a) => a.segmentos.map((s) => s.fin || s.ini + 1000)), ini + 60000), largo = fin - ini;
  const horas = nuevo('div', { clase: 'horas' });
  for (let i = 0; i <= 4; i++) { const m = nuevo('span', { textContent: hora(ini + largo * i / 4).slice(0, 5) }); m.style.left = i * 25 + '%'; horas.append(m); }
  $('carriles').replaceChildren(nuevo('div', { clase: 'fila' }, nuevo('span'), horas), ...con.map((a) => nuevo('div', { clase: 'fila', c: color(a) }, nuevo('span', { textContent: a.nombre }), nuevo('div', { clase: 'pista' }, ...a.segmentos.map((s) => { const t = nuevo('div', { clase: 'tramo' + (s.fin === null ? ' vivo' : s.ok ? '' : ' mal'), textContent: s.tarea, title: `${s.tarea}\n${hora(s.ini)}, ${reloj(dura(s))}` }); t.style.left = (s.ini - ini) / largo * 100 + '%'; t.style.width = ((s.fin || fin) - s.ini) / largo * 100 + '%'; return t; })))));
  $('lineaNota').textContent = `${con.length} agentes`;
}
let textoRegistro = '';
async function ficha() {
  const a = D.agentes.find((x) => x.id === elegido); if (!a) return;
  $('ficha').style.setProperty('--c', color(a)); $('fichaNombre').textContent = a.nombre; $('fichaEstado').textContent = `${a.rol}: ${situacion(a)}`;
  const datos = a.gravedad ? [['Hallazgo', a.tarea], ...Object.entries(a.detalle)] : [['Tarea', a.tarea || a.nota || 'Sin tarea todavía'], ['Tareas hechas', String(a.segmentos.filter((s) => s.ok).length)]];
  $('fichaDatos').replaceChildren(...datos.flatMap(([k, v]) => [nuevo('dt', { textContent: k }), nuevo('dd', { textContent: v })]));
  try { textoRegistro = await (await fetch('/api/registro?id=' + encodeURIComponent(a.id))).text(); } catch { return; }
  mostrarRegistro();
}
function mostrarRegistro() {
  const r = $('registro'), abajo = r.scrollTop + r.clientHeight >= r.scrollHeight - 30;
  r.textContent = ($('hitos').checked ? textoRegistro.split('\n').filter((l) => /^(▶|■|\[\d\d:)/.test(l)).join('\n') : textoRegistro).trim() || 'Este agente todavía no ha escrito nada.';
  if (abajo) r.scrollTop = r.scrollHeight;
}
function abrir(id) { elegido = id; ficha(); if (!$('ficha').open) $('ficha').showModal(); }
$('cerrar').onclick = () => $('ficha').close(); $('hitos').onchange = mostrarRegistro; $('ficha').onclick = (e) => { if (e.target === $('ficha')) $('ficha').close(); };

/* ───────── Escena: hilos de luz desde cada módulo hasta el núcleo ───────── */
const gl = $('cielo').getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
const COLOR_F = `#version 300 es
precision highp float;in vec4 v;out vec4 o;void main(){o=vec4(v.rgb*v.a,0);}`;
// Cada hilo: un cable del módulo al borde del disco y luego un brazo que se abre en abanico y cae en espiral.
const HILO_V = `#version 300 es
precision highp float;layout(location=0)in vec4 a;layout(location=1)in vec4 b;layout(location=2)in vec4 c;layout(location=3)in vec4 d;uniform vec2 tam;uniform float t;out vec4 v;
void main(){float s=float(gl_VertexID)/55.;bool cab=distance(a.xy,a.zw)>1.;float k=cab?.24:0.;vec2 p;float al;vec3 col=c.rgb;float g=d.x*2.-1.;g=sign(g)*pow(abs(g),1.25);
 if(s<k){float u=s/k;p=vec2(mix(a.x,a.z,u),mix(a.y,a.w,smoothstep(0.,1.,u))+g*(7.*(1.-u)+2.5));al=.2+.12*d.z;}
 else{float u=(s-k)/(1.-k);vec2 q=a.zw-b.xy;float r0=length(q),an=atan(q.y,q.x),f=sin(3.1416*pow(u,.72));
  float r=mix(r0,b.z,pow(u,1.12))+r0*f*(.16*(d.y-.5)+.045*sin(u*11.+d.y*30.-t*.45)+.05*sin(u*5.+g*4.+t*.21));
  an+=b.w*(.25*u+1.75*u*u)+g*f*(.42+.5*d.y)*d.w+f*(.10*sin(u*8.+d.x*13.+t*.33)+.07*sin(u*17.-d.y*21.+t*.27));
  p=b.xy+r*vec2(cos(an),sin(an));al=(.3+.7*pow(u,1.6))*smoothstep(1.,.93,u);col=mix(col,vec3(1),pow(u,3.)*.6+.12*d.y);}
 float w=fract(s*1.15-t*(.10+.12*d.y)+d.x*7.+d.y*3.);float pul=smoothstep(.12,0.,w);
 al*=c.a*(.55+.9*d.y);col+=pul*.35*d.z;al*=1.+pul*5.*d.z;
 gl_Position=vec4(p.x/tam.x*2.-1.,1.-p.y/tam.y*2.,0,1);v=vec4(col,al);}`;
const LINEA_V = `#version 300 es
layout(location=0)in vec2 p;layout(location=1)in vec4 c;uniform vec2 tam;out vec4 v;void main(){gl_Position=vec4(p.x/tam.x*2.-1.,1.-p.y/tam.y*2.,0,1);v=c;}`;
const GLIFO_V = `#version 300 es
precision highp float;uniform vec2 tam;uniform vec4 lugar;uniform vec4 col;uniform float t;uniform int tipo;out vec4 v;
float h(float n){return fract(sin(n*91.7)*4375.5);}
void main(){int id=gl_VertexID;float n=float(id),u=n/479.,T=6.28318;vec3 p;
 if(tipo==0){float cap=floor(u*3.),w=fract(u*3.)*T;float r=(.22+.78*pow(abs(cos(w*5.5)),2.5))*(1.-.22*cap);p=vec3(cos(w)*r,sin(w)*r,(cap-1.)*.28);}
 else if(tipo==1){float f=u*3.14159,w=u*T*15.;p=vec3(sin(f)*cos(w),cos(f),sin(f)*sin(w));}
 else if(tipo==2){float m=floor(u*12.),w=fract(u*12.)*3.14159;if(mod(m,2.)>.5)w=3.14159-w;float f=m/11.*2.5;p=vec3(sin(w)*cos(f),cos(w),sin(w)*sin(f));}
 else if(tipo==3){float q=floor(n/2.);float z=1.-2.*(q+.5)/240.,w=q*2.39996;p=mod(n,2.)<.5?vec3(0):vec3(sqrt(1.-z*z)*cos(w),z,sqrt(1.-z*z)*sin(w))*(.45+.55*h(q));}
 else if(tipo==4){float w=u*T*3.;p=vec3(sin(w/3.)+2.*sin(w*2./3.),cos(w/3.)-2.*cos(w*2./3.),-sin(w))/3.;p+=.05*vec3(sin(w*20.),cos(w*20.),0);}
 else if(tipo==5||tipo==7){float K=tipo==5?3.:1.,m=min(K,floor(u*(K+1.))),w=fract(u*(K+1.))*T;if(m>=K){p=vec3(sin(w*.5)*cos(w*9.),cos(w*.5),sin(w*.5)*sin(w*9.))*.24;}else{float g=m*T/6.+.4;vec3 e=vec3(cos(w),sin(w)*.34,sin(w)*.6);p=vec3(e.x*cos(g)-e.y*sin(g),e.x*sin(g)+e.y*cos(g),e.z);}}
 else if(tipo==6){int o[16]=int[16](0,1,3,2,0,4,5,1,5,7,3,7,6,2,6,4);float cap=floor(u*3.),w=min(fract(u*3.)*15.,14.99);int i=int(w);int A=o[i],B=o[i+1];vec3 x=vec3(A&1,(A>>1)&1,(A>>2)&1),y=vec3(B&1,(B>>1)&1,(B>>2)&1);p=(mix(x,y,fract(w))*2.-1.)*.6*(1.-.3*cap);}
 else{float w=u*T*3.;p=vec3(sin(w),sin(w*2.)*.5,cos(w)*.3+.12*sin(w*8.));}
 float A=t*lugar.w+float(tipo),B=.42;p.xz=mat2(cos(A),-sin(A),sin(A),cos(A))*p.xz;p.yz=mat2(cos(B),-sin(B),sin(B),cos(B))*p.yz;
 vec2 q=lugar.xy+p.xy*lugar.z*(1.+p.z*.12);gl_Position=vec4(q.x/tam.x*2.-1.,1.-q.y/tam.y*2.,0,1);v=vec4(mix(col.rgb,vec3(1),max(0.,p.z)*.45),col.a*(.35+.65*(p.z*.5+.5)));}`;
const PUNTO_V = `#version 300 es
layout(location=0)in vec3 p;layout(location=1)in vec4 c;layout(location=2)in float k;uniform vec2 tam;uniform float dpr;out vec4 v;out float q;void main(){gl_Position=vec4(p.x/tam.x*2.-1.,1.-p.y/tam.y*2.,0,1);gl_PointSize=p.z*dpr;v=c;q=k;}`;
// q: 0 destello · 1 nodo · 2 rombo · 3 núcleo oscuro · 4 hoja (un archivo viajando)
const PUNTO_F = `#version 300 es
precision highp float;in vec4 v;in float q;uniform float t;out vec4 o;
void main(){vec2 u=gl_PointCoord*2.-1.;float d=length(u),a=atan(u.y,u.x);if(d>1.)discard;float e=fwidth(d);
 if(q<.5){o=vec4(v.rgb*pow(1.-d,2.6)*v.a,0);return;}
 if(q<1.5){float n=smoothstep(.36+e,.36-e,d);o=vec4(v.rgb*(n+pow(1.-d,3.)*.7)*v.a,n*.9*v.a);return;}
 if(q<2.5){float r=abs(u.x)+abs(u.y),n=smoothstep(.56+e,.56-e,r);o=vec4(v.rgb*(n*(u.x>0.?.65:1.)+pow(1.-d,3.)*.8)*v.a,n*v.a);return;}
 if(q>3.5){vec2 z=abs(u);float n=step(z.x,.34)*step(z.y,.46)*(1.-step(.5,u.x-u.y));float r=step(z.x,.2)*step(.5,fract((u.y+.46)*5.4))*step(-.2,u.y);o=vec4(v.rgb*(n*(1.-r*.75)+pow(1.-d,3.)*.6)*v.a,n*v.a);return;}
 float R=.5,n=smoothstep(R+e,R-e,d);float an=smoothstep(.045,0.,abs(d-R-.015))*(.75+.5*sin(a*3.-t*1.2)*sin(a*7.+t*.7));float ha=exp(-max(0.,d-R)*9.)*smoothstep(1.,.65,d)*(1.-n);
 float bo=n*pow(d/R,7.)*.5;o=vec4(v.rgb*(an*1.3+ha*.6+bo)+vec3(1)*an*.35,n*.93);}`;
function programa(vs, fs) { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p)); const u = {}; return { p, u: (n) => (u[n] ??= gl.getUniformLocation(p, n)) }; }
const MAXH = 3200, MAXL = 36000, MAXP = 900, bH = new Float32Array(MAXH * 16), bL = new Float32Array(MAXL * 6), bP = new Float32Array(MAXP * 8);
let P = null, V, calidad = 1, W = 0, H = 0, dpr = 1, nH = 0, nL = 0, nP = 0;
function iniciar() {
  P = { h: programa(HILO_V, COLOR_F), l: programa(LINEA_V, COLOR_F), g: programa(GLIFO_V, COLOR_F), p: programa(PUNTO_V, PUNTO_F) };
  const vao = (datos, paso, attrs, div) => { const v = gl.createVertexArray(), b = gl.createBuffer(); gl.bindVertexArray(v); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, datos.byteLength, gl.DYNAMIC_DRAW); let o = 0; attrs.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, paso * 4, o * 4); if (div) gl.vertexAttribDivisor(i, 1); o += n; }); return { v, b }; };
  V = { h: vao(bH, 16, [4, 4, 4, 4], true), l: vao(bL, 6, [2, 4]), p: vao(bP, 8, [3, 4, 1]), g: { v: gl.createVertexArray() } }; W = 0;
}
const azar = (n) => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
let pozos = [], brazos = [], nodos = [], fichas = new Map();
// Recalcula posiciones desde el diseño real de la página (al cambiar datos, tamaño o desplazamiento).
function preparar() {
  recortar();
  if (!D) return;
  const c = $('centro').getBoundingClientRect(), etq = $('etapas').childElementCount ? 42 : 8, _s = $('carpeta').style.setProperty('--sube', etq + 'px'), alto = $('carpeta').offsetHeight, pie = alto ? alto + etq + 26 : etq, ch = c.height - pie, cy = c.top + ch / 2;
  const d = D.datos, h = D.agentes.filter((a) => a.gravedad);
  const esc = escena(); marco = { x: c.left + 64, y: c.top + 46, w: c.width - 128, h: ch - 66, esc };
  if (esc !== 'vortice') pozos = [];
  else if (D.auditoria) {
    const R = Math.min(c.width / 4.15, ch / 2) * 0.93, dy = 0;
    pozos = [['astra', c.left + c.width * 0.255], ['carbon', c.left + c.width * 0.745]].filter(([m]) => D.agentes.some((a) => a.modelo === m)).map(([m, x]) => { const n = h.filter((a) => a.modelo === m).length; return { m, x, y: cy + dy, R, rc: R * (0.2 + Math.min(12, n) * 0.012), col: rgb(COLOR[m === 'carbon' ? 'gemini' : 'chatgpt']), n: String(n), t: n === 1 ? 'hallazgo' : 'hallazgos', f: h.length ? h.filter((a) => a.modelo === m && a.veredicto).length / Math.max(1, n) : 0 }; });
  } else {
    const R = Math.min(c.width, ch) / 2 * 0.93, f = d ? (d.verificado + d.calculado + d.aprobado) / d.total : 0, act = D.agentes.filter((a) => a.desde).length;
    pozos = [{ x: c.left + c.width / 2, y: cy, R, rc: R * 0.235, col: rgb('#ffc266'), f, n: d ? String(d.verificado + d.calculado + d.aprobado) : String(act), t: d ? `de ${d.total} firmes` : 'activos' }];
  }
  brazos = []; nodos = []; const F = [];
  const total = Math.max(1, ...D.agentes.map((a) => a.segmentos.reduce((s, g) => s + dura(g), 0)));
  for (const a of D.agentes.filter((x) => !x.n)) {
    const m = modulos.get(a.id); if (!m) continue;
    const r = m.getBoundingClientRect(), izq = m.parentNode.id === 'modA', oz = m.querySelector('.hueco').getBoundingClientRect();
    const destinos = D.auditoria && a.modelo === 'claude' ? pozos : [pozos.find((q) => q.m === a.modelo) || pozos[0]];
    const ins = instancias(a.modelo), trabajo = a.segmentos.reduce((s, g) => s + dura(g), 0) / total;
    const tope = $('carpeta').offsetHeight ? $('carpeta').getBoundingClientRect().top - 46 : 1e9, y0 = Math.max(r.top + 24, Math.min(r.top + r.height / 2, tope));
    if (!pozos.length) brazos.push({ a, x0: izq ? r.right : r.left, y0, x1: izq ? marco.x - 56 : marco.x + marco.w + 56, y1: Math.max(marco.y + 20, Math.min(marco.y + marco.h - 20, y0)), z: null, col: rgb(a.estado === 'error' ? '#ff5470' : COLOR[a.familia]), act: !!a.desde || ins.some((i) => i.desde), n: 0 });
    else for (const z of destinos) {
      const yy = (y0 - z.y) / Math.max(1, c.height / 2), ang = (izq ? Math.PI : 0) + (izq ? -1 : 1) * Math.max(-1, Math.min(1, yy)) * 1.02;
      const px = z.x + Math.cos(ang) * z.R, py = z.y + Math.sin(ang) * z.R, vivo = !!a.desde, util = a.segmentos.length > 0 || a.estado === 'nota';
      brazos.push({ a, x0: izq ? r.right : r.left, y0, x1: px, y1: py, z, col: rgb(a.estado === 'error' ? '#ff5470' : COLOR[a.familia]), act: vivo, n: vivo ? 200 : util ? 80 + 70 * trabajo : 20, al: vivo ? 0.21 : util ? 0.11 : 0.08, ab: 1 });
      if (!D.auditoria) { // cada instancia es un nodo del borde, junto a su modelo
        const v = [...ins].sort((x, y) => (y.desde ? 1 : 0) - (x.desde ? 1 : 0) || x.n - y.n).slice(0, 10);
        v.forEach((l, j) => {
          const g = ang + (j % 2 ? 1 : -1) * (Math.floor(j / 2) + 1) * 0.2, x = z.x + Math.cos(g) * z.R, y = z.y + Math.sin(g) * z.R, fallo = l.estado === 'error';
          brazos.push({ a: l, x0: x, y0: y, x1: x, y1: y, z, col: rgb(fallo ? '#ff5470' : COLOR[l.familia]), act: !!l.desde, n: l.desde ? 90 : l.segmentos.length ? 24 : 0, al: l.desde ? 0.18 : 0.09, ab: 0.6 });
          nodos.push({ x, y, col: rgb(fallo ? '#ff5470' : COLOR[l.familia]), tam: l.desde ? 26 : 17, k: 1, act: !!l.desde });
          if (l.desde || fallo) F.push({ a: l, x, y, izq });
        });
      }
    }
    m._glifo = { x: oz.left + oz.width / 2, y: oz.top + oz.height / 2 + 2, r: Math.min(oz.width, oz.height) * 0.52, tipo: GLIFO[a.modelo], col: rgb(COLOR[a.familia]), act: !!a.desde || ins.some((i) => i.desde), ver: oz.width > 20 };
  }
  // Constelación: un punto por dato del registro, o por hallazgo alrededor de su auditor.
  const red = [];
  if (D.auditoria) for (const z of pozos) h.filter((a) => a.modelo === z.m).forEach((a, j, l) => { const g = -1.2 + j * 6.283 / Math.max(3, l.length), rr = z.R * (j % 2 ? 0.74 : 0.6), x = z.x + Math.cos(g) * rr, y = z.y + Math.sin(g) * rr; red.push({ x, y, col: rgb(color(a)), z }); nodos.push({ x, y, col: rgb(color(a)), tam: a.veredicto === 'descartado' ? 20 : 34, k: 2, act: !a.veredicto }); F.push({ a, x, y, izq: Math.cos(g) < 0 }); });
  else if (d && pozos.length) { const z = pozos[0], n = Math.min(260, d.filas.length); for (let i = 0; i < n; i++) { const g = i * 2.39996 + 0.7, rr = z.R * (0.36 + 0.5 * Math.sqrt((i + 0.5) / n)), x = z.x + Math.cos(g) * rr, y = z.y + Math.sin(g) * rr, col = rgb(DATO[d.filas[i][0]][1]); red.push({ x, y, col, z }); nodos.push({ x, y, col, tam: n > 100 ? 9 : 15, k: 1 }); } }
  enlaces = [];
  red.forEach((p, i) => red.map((q, j) => [Math.hypot(p.x - q.x, p.y - q.y), j]).filter(([, j]) => j !== i && red[j].z === p.z).sort((x, y) => x[0] - y[0]).slice(0, 3).forEach(([, j]) => { if (j > i || true) enlaces.push([p, red[j]]); }));
  // Etiquetas
  const vis = new Set(), o = $('marcas').getBoundingClientRect();
  for (const f of F) {
    vis.add(f.a.id); let e = fichas.get(f.a.id);
    if (!e) { e = nuevo('button', { clase: 'ficha', onclick: () => abrir(f.a.id) }, nuevo('b'), ' ', nuevo('span')); $('marcas').append(e); fichas.set(f.a.id, e); }
    e.classList.toggle('rombo', !!f.a.gravedad); e.style.setProperty('--c', color(f.a)); e.style.setProperty('--e', tono(f.a)); e.children[0].textContent = f.a.nombre; e.children[1].textContent = f.a.gravedad ? '' : situacion(f.a); e.title = f.a.tarea;
    const w = e.offsetWidth, x = f.a.gravedad ? f.x - o.left - w / 2 : f.izq ? f.x - o.left - w - 13 : f.x - o.left + 13;
    e.style.transform = `translate(${Math.max(4, Math.min(o.width - w - 4, x)).toFixed(0)}px,${Math.max(4, f.y - o.top + (f.a.gravedad ? 13 : -10)).toFixed(0)}px)`;
  }
  const poner = (id, clase, x, y, texto, extra) => { vis.add(id); let e = fichas.get(id); if (!e) { e = nuevo(extra?.boton ? 'div' : 'span'); $('marcas').append(e); fichas.set(id, e); } e.className = clase; if (e.textContent !== texto) e.textContent = texto; if (extra?.w) e.style.width = extra.w + 'px'; if (clase === 'ficha' && !extra?.der && !extra?.cen) x = Math.min(x, o.right - e.offsetWidth - 5); e.title = extra?.t || ''; e.style.setProperty('--c', extra?.c || '#8f9ab0'); e.style.transform = `translate(${(x - o.left).toFixed(0)}px,${(y - o.top).toFixed(0)}px)${extra?.der ? ' translateX(-100%)' : extra?.cen ? ' translateX(-50%)' : ''}`; };
  if (esc === 'crestas') armarCrestas(poner); else if (esc === 'curvas') armarCurvas(poner); else if (esc === 'flujo') armarFlujo(poner);
  pozos.forEach((z, i) => { const id = '·' + i; vis.add(id); let e = fichas.get(id); if (!e) { e = nuevo('div', { clase: 'nucleo' }, nuevo('span'), nuevo('small')); $('marcas').append(e); fichas.set(id, e); } e.children[0].textContent = z.n; e.children[1].textContent = z.rc < 38 ? (D.auditoria ? '' : z.t.split(' ').pop()) : z.t; e.classList.toggle('chico', z.rc < 38); e.style.transform = `translate(${(z.x - o.left).toFixed(0)}px,${(z.y - o.top - (z.rc < 38 ? (D.auditoria ? 12 : 17) : 25)).toFixed(0)}px)`; });
  for (const [id, e] of fichas) if (!vis.has(id)) { e.remove(); fichas.delete(id); }
  haces = [];
  for (const a of D.agentes) for (const [r, est] of a.desde || D.auditoria ? a.usa || [] : []) { // en una auditoría los cables quedan al terminar: muestran qué revisó cada uno
    const l = tejas.get(r), propio = brazos.find((x) => x.a.id === a.id), b = propio || brazos.find((x) => x.a.id === a.modelo); if (!l || !b || !l.offsetWidth) continue;
    const q = l.getBoundingClientRect(); if (q.top > $('archivos').getBoundingClientRect().bottom - 8) continue;
    haces.push({ x0: q.left + q.width / 2, y0: q.top, x1: b.x0, y1: b.y0, mod: !a.n || !propio, est, lee: !!a.desde, col: rgb(COLOR[a.familia]) });
  }
  // Hilos
  nH = 0;
  for (const b of brazos) if (b.z) { const n = Math.round(b.n * calidad); for (let i = 0; i < n && nH < MAXH; i++) { const s1 = azar(i * 1.37 + b.x0), s2 = azar(i * 2.91 + b.y0 + 5); bH.set([b.x0, b.y0, b.x1, b.y1, b.z.x, b.z.y, b.z.rc * 1.05, b.z.m === 'astra' ? -1 : 1, ...b.col, b.al / Math.sqrt(calidad), s1, s2, b.act ? 1 : 0.12, b.ab], nH++ * 16); } }
  sucio = true;
}
let enlaces = [], haces = [], sucio = true, marco = {}, fijas = [], cabezas = [], tubos = [];
// Segmentos calculados una vez por cambio de datos; en cada cuadro solo se copian.
const seg2 = (x0, y0, x1, y1, c, a, a2 = a) => fijas.push(x0, y0, ...c, a, x1, y1, ...c, a2);
const gruesa = (p, c, a) => { for (let i = 1; i < p.length; i++) for (const [o, k] of [[0, 1], [0.8, 0.7], [-0.8, 0.7], [2, 0.25], [-2, 0.25]]) seg2(p[i - 1][0], p[i - 1][1] + o, p[i][0], p[i][1] + o, c, a * k); };
const GRIS = [0.5, 0.57, 0.72], BLANCO = [1, 1, 1];
/* Simulación: cada cresta es un paso; al frente el actual. Altura = cuántas veces supera su criterio (escala logarítmica). */
function armarCrestas(poner) {
  fijas = []; cabezas = []; tubos = [];
  const d = D.trabajo.d, m = marco, C = d.crestas.filter((c) => c.v.length), n = C.length, crit = d.vars.map((v) => (d.relativo ? 1 : v.crit)), rel = crit.every((x) => x);
  const val = (f, k) => (f[k] == null || f[k] <= 0 ? null : Math.log10(rel ? f[k] / crit[k] : f[k]));
  const peor = (f) => { let q = null; for (let k = 0; k < d.vars.length; k++) { const x = val(f, k); if (x != null && (q == null || x > q)) q = x; } return q; };
  const todo = C.flatMap((c) => c.v.map(peor)).filter((x) => x != null), prop = C[n - 1]?.v.flatMap((f) => d.vars.map((_, k) => val(f, k))).filter((x) => x != null) || [];
  if (!todo.length) return;
  let hi = Math.max(...todo, 0.5), lo = Math.min(...todo, ...prop, rel ? -0.5 : Infinity); lo = Math.max(lo, hi - 14); const largo = Math.max(2, ...C.map((c) => c.v.length));
  const P3 = (i, v, z) => { const u = i / (largo - 1), e = 1 - 0.34 * z; return [m.x + m.w * (0.5 + (u - 0.5) * e), m.y + m.h * (1 - 0.40 * z) - (v - lo) / (hi - lo) * m.h * 0.56 * e]; };
  for (let g = Math.ceil(lo), s = Math.max(1, Math.ceil((hi - lo) / 6)); g <= hi; g += s) { const a = P3(0, g, 0), b = P3(0, g, 1), c = P3(largo - 1, g, 1), e = P3(largo - 1, g, 0); seg2(...a, ...b, GRIS, 0.16, 0.07); seg2(...b, ...c, GRIS, 0.07); seg2(...c, ...e, GRIS, 0.07, 0.16); poner('e' + g, 'eje', a[0] - 6, a[1] - 8, g === 0 ? '1' : '10' + [...String(g)].map((x) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[x] || '⁻').join(''), { der: true }); }
  C.forEach((c, i) => {
    const z = (n - 1 - i) / Math.max(12, n - 1), frente = i === n - 1; if (frente) return;
    const col = c.ok ? [0.25, 0.88, 0.68] : [1, 0.6, 0.3], p = c.v.map((f, j) => [j, peor(f)]).filter((q) => q[1] != null).map(([j, v]) => P3(j, v, z));
    for (let j = 1; j < p.length; j++) { const f = 0.16 + 0.55 * (1 - z) ** 2; seg2(...p[j - 1], ...p[j], col, f); }
    for (const q of p) seg2(q[0], q[1], q[0], P3(0, lo, z)[1], col, 0.10 * (1 - z), 0);
    if (p.length === 1) cabezas.push([...p[0], 9, col]);
  });
  const f = C[n - 1]; let usados = [];
  d.vars.forEach((v, k) => {
    const col = rgb(SERIE[k % 8]), p = f.v.map((q, j) => [j, val(q, k)]).filter((q) => q[1] != null).map(([j, y]) => P3(j, Math.max(lo, y), 0)); if (!p.length) return;
    gruesa(p, col, 0.8); for (let j = 1; j < p.length; j++) for (let s = 0; s < 6; s++) { const x = p[j - 1][0] + (p[j][0] - p[j - 1][0]) * s / 6, y = p[j - 1][1] + (p[j][1] - p[j - 1][1]) * s / 6; seg2(x, y, x, m.y + m.h, col, 0.16, 0); }
    const u = p[p.length - 1]; cabezas.push([...u, 30, col]); let y = u[1] - 9; while (usados.some((w) => Math.abs(w - y) < 18)) y += 18; usados.push(y);
    poner('v' + k, 'ficha', Math.min(u[0] + 12, m.x + m.w - 60), y, `${v.n} ${corto(v.v)}`, { c: SERIE[k % 8] });
  });
  if (rel) { const a = P3(0, 0, 0), b = P3(largo - 1, 0, 0); for (let i = 0; i < 60; i += 2) gruesa([[a[0] + (b[0] - a[0]) * i / 60, a[1]], [a[0] + (b[0] - a[0]) * (i + 1) / 60, a[1]]], BLANCO, 0.6); poner('crit', 'eje claro', a[0] + 10, a[1] + 6, 'criterio: por debajo, converge'); }
  poner('tit', 'titulo', m.x - 50, m.y - 36, rel ? 'Residuo, en veces su criterio' : 'Residuo'); poner('sub', 'eje', m.x + m.w + 50, m.y - 32, `últimos ${n} ${d.unidad}s; al frente, el ${f.id}`, { der: true });
  poner('ejex', 'eje', m.x + m.w / 2, m.y + m.h + 5, `iteración dentro del ${d.unidad}`, { cen: true });
}
/* Entrenamiento: pérdida de entrenamiento y validación; el área entre ambas es la brecha. */
const ejeEs = (e) => (/^epoch$/i.test(e) ? 'época' : e);
function armarCurvas(poner) {
  fijas = []; cabezas = []; tubos = [];
  const d = D.trabajo.d, m = marco, S = [[d.tr, '#ffc266'], [d.val, '#6ea6ff']].filter(([k]) => k && d.series[k]), pts = S.flatMap(([k]) => d.series[k]); if (!pts.length) return;
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs, d.total || 0, x0 + 1), min = Math.min(...ys), max = Math.max(...ys), log = min > 0 && max / min > 30;
  const T = (v) => (log ? Math.log10(v) : v), a = T(min), b = T(max), pad = (b - a || 1) * 0.06, X = (x) => m.x + (x - x0) / (x1 - x0) * m.w, Y = (v) => m.y + m.h - (T(v) - a + pad) / (b - a + 2 * pad || 1) * m.h;
  for (let i = 0; i <= 5; i++) { const t = a + (b - a) * i / 5, v = log ? 10 ** t : t, y = Y(v), x = x0 + (x1 - x0) * i / 5; seg2(m.x, y, m.x + m.w, y, GRIS, 0.13); poner('e' + i, 'eje', m.x - 7, y - 8, corto(+v.toPrecision(3)), { der: true }); seg2(X(x), m.y, X(x), m.y + m.h, GRIS, 0.07); poner('x' + i, 'eje', X(x), m.y + m.h + 5, String(Math.round(x)), { cen: true }); }
  if (S.length === 2) { const en = (s, x) => { let i = s.findIndex((p) => p[0] >= x); if (i < 0) return null; if (i === 0) return s[0][0] === x ? s[0][1] : null; const [p, q] = [s[i - 1], s[i]]; return p[1] + (q[1] - p[1]) * (x - p[0]) / (q[0] - p[0]); }; const fin2 = Math.max(...xs), paso = (fin2 - x0) / Math.min(1400, m.w) || 1; for (let x = x0; x <= fin2; x += paso) { const p = en(d.series[d.tr], x), q = en(d.series[d.val], x); if (p != null && q != null) seg2(X(x), Y(p), X(x), Y(q), q > p ? [1, 0.45, 0.5] : [0.3, 0.8, 0.7], Math.min(0.55, 0.28 * Math.max(0.7, X(x0 + paso) - X(x0)))); } }
  let ant = null;
  for (const [k, c] of S) { const p = d.series[k].map(([x, v]) => [X(x), Y(v)]), u = p[p.length - 1]; gruesa(p, rgb(c), 0.85); cabezas.push([...u, 36, rgb(c)]); let y = u[1] - 10; if (ant != null && Math.abs(ant - y) < 20) y = ant + (y >= ant ? 20 : -20); ant = y; const der = u[0] > m.x + m.w * 0.75; poner('s' + k, 'ficha', der ? u[0] - 14 : u[0] + 14, y, `${k.trim()} ${corto(d.series[k].at(-1)[1])}`, { c, der }); }
  const bx = X(d.mejor[0]), by = Y(d.mejor[1]); for (let y = m.y; y < m.y + m.h; y += 9) seg2(bx, y, bx, y + 4, [0.25, 0.88, 0.68], 0.7); cabezas.push([bx, by, 24, [0.25, 0.88, 0.68]]); poner('mejor', 'ficha', bx, m.y + 4, `mejor: ${ejeEs(d.eje)} ${d.mejor[0]}`, { c: '#3fe0ad', cen: bx > m.x + 90 && bx < m.x + m.w - 90, der: bx >= m.x + m.w - 90 });
  poner('tit', 'titulo', m.x - 50, m.y - 36, 'Pérdida por ' + ejeEs(d.eje)); poner('sub', 'eje', m.x + m.w + 50, m.y - 32, (log ? 'escala logarítmica' : '') + (S.length === 2 ? (log ? '; ' : '') + 'el área es la brecha con validación' : ''), { der: true });
}
/* Flujo de n8n: los nodos en la misma posición que en su lienzo. */
function armarFlujo(poner) {
  fijas = []; cabezas = []; tubos = [];
  const d = D.trabajo.d, m = marco, N = d.nodos; if (!N.length) return;
  const x = N.map((n) => n.x), y = N.map((n) => n.y), ax = Math.min(...x), bx = Math.max(...x), ay = Math.min(...y), by = Math.max(...y);
  const anc = Math.max(64, Math.min(168, m.w / (new Set(x.map((v) => Math.round(v / 90))).size) - 16)), alto = 46, sx = Math.min(1.4, (m.w - anc) / Math.max(1, bx - ax)), sy = Math.min(1.1, (m.h - alto) / Math.max(1, by - ay)), ox = m.x + (m.w - (bx - ax) * sx) / 2, oy = m.y + (m.h - (by - ay) * sy) / 2;
  const p = N.map((n) => [ox + (n.x - ax) * sx, oy + (n.y - ay) * sy]), col = (n) => (n.off ? '#69738a' : n.est === 'error' ? '#ff5470' : n.est === 'listo' ? '#3fe0ad' : n.disp ? '#ffc266' : '#6ea6ff');
  N.forEach((n, i) => { const dos = n.n.length * 7.6 > anc - 22; poner('n' + i, 'nodo' + (n.off || (d.ejecutado && !n.est) ? ' off' : '') + (dos ? ' dos' : ''), p[i][0] - anc / 2, p[i][1] - alto / 2, dos ? n.n : n.n + '\n' + n.tipo, { w: anc, c: col(n), t: `${n.n}\n${n.tipo}${n.ms != null ? '\n' + n.ms + ' ms' : ''}` }); cabezas.push([...p[i], 130, rgb(col(n)), 0.35]); });
  for (const [a, b, t] of d.uniones) { const v = t && Math.abs(p[a][1] - p[b][1]) > alto, q = v ? [p[a][0], p[a][1] + (p[b][1] > p[a][1] ? alto / 2 : -alto / 2)] : [p[a][0] + anc / 2, p[a][1]], w = v ? [p[b][0], p[b][1] + (p[b][1] > p[a][1] ? -alto / 2 : alto / 2)] : [p[b][0] - anc / 2, p[b][1]], k = v ? 0 : Math.max(30, Math.abs(w[0] - q[0]) / 2), l = []; for (let i = 0; i <= 20; i++) { const u = i / 20, r = 1 - u; l.push([r * r * r * q[0] + 3 * r * r * u * (q[0] + k) + 3 * r * u * u * (w[0] - k) + u * u * u * w[0], (r * r * r + 3 * r * r * u) * q[1] + (3 * r * u * u + u * u * u) * w[1]]); } const paso = !d.ejecutado || (N[a].est && N[b].est); gruesa(l, paso ? rgb(col(N[a])) : GRIS, !paso ? 0.22 : t ? 0.35 : 0.6); if (paso) tubos.push([l, rgb(col(N[a]))]); }
  poner('tit', 'titulo', m.x - 50, m.y - 36, d.nombre || 'Flujo de n8n'); poner('sub', 'eje', m.x + m.w + 50, m.y - 32, d.ejecutado ? 'verde: funcionó; rojo: falló; apagado: no se ejecutó' : 'amarillo: disparador', { der: true });
}
const linea = (x0, y0, x1, y1, c, a, a2 = a) => { if (nL + 2 > MAXL) return; bL.set([x0, y0, ...c, a, x1, y1, ...c, a2], nL * 6); nL += 2; };
const punto = (x, y, s, c, a, k) => { if (nP < MAXP) bP.set([x, y, s, ...c, a, k], nP++ * 8); };
let impulsos = [];
function dibujar(t) {
  if (!D || !P) return;
  dpr = Math.min(devicePixelRatio || 1, 1.25) * (calidad < 0.7 ? 0.8 : 1);
  const w = innerWidth, h = innerHeight, cw = Math.round(w * dpr), ch = Math.round(h * dpr);
  if (cw !== W || ch !== H) { W = $('cielo').width = cw; H = $('cielo').height = ch; }
  gl.viewport(0, 0, W, H); gl.clearColor(0.027, 0.031, 0.051, 1); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  nL = 0; nP = 0;
  const gris = [0.5, 0.57, 0.72];
  for (const z of pozos) {
    punto(z.x, z.y, z.R * 2.3, z.col, 0.09, 0);
    for (const [r, n, a] of [[1, 128, 0.32], [0.965, 128, 0.12], [1.045, 128, 0.13]]) for (let i = 0; i < n; i++) { const g = i / n * 6.2832, q = (i + 1) / n * 6.2832; linea(z.x + Math.cos(g) * r * z.R, z.y + Math.sin(g) * r * z.R, z.x + Math.cos(q) * r * z.R, z.y + Math.sin(q) * r * z.R, gris, a); }
    // El anillo graduado se enciende según la fracción de datos firmes (o de hallazgos revisados).
    for (let i = 0; i < 180; i++) { const g = i / 180 * 6.2832 - 1.5708, on = i / 180 < z.f, l = i % 15 ? 0.985 : 0.965; linea(z.x + Math.cos(g) * z.R, z.y + Math.sin(g) * z.R, z.x + Math.cos(g) * z.R * l, z.y + Math.sin(g) * z.R * l, on ? z.col : gris, on ? 0.95 : 0.28); }
    const g0 = t * 0.12; for (let i = 0; i < 40; i++) { const g = g0 + i * 0.02, q = g + 0.02; for (const f of [0, 3.1416]) linea(z.x + Math.cos(g + f) * z.R * 1.045, z.y + Math.sin(g + f) * z.R * 1.045, z.x + Math.cos(q + f) * z.R * 1.045, z.y + Math.sin(q + f) * z.R * 1.045, z.col, i / 40 * 0.8); }
  }
  if (marco.esc !== 'vortice') {
    if (nL * 6 + fijas.length <= bL.length) { bL.set(fijas, nL * 6); nL += fijas.length / 6; }
    for (const [x, y, s, col, a] of cabezas) punto(x, y, s * (a ? 1 : 1 + 0.12 * Math.sin(t * 3 + x)), col, a || 1, a ? 0 : 1);
    tubos.forEach(([l, col], i) => { const u = (t * 0.3 + i * 0.37) % 1 * (l.length - 1), k = Math.floor(u), f = u - k; if (l[k + 1]) punto(l[k][0] + (l[k + 1][0] - l[k][0]) * f, l[k][1] + (l[k + 1][1] - l[k][1]) * f, 18, col, 1, 0); });
    for (const b of brazos) if (!b.z) { for (let o = -4; o <= 4; o++) { let p = [b.x0, b.y0 + o * 1.6]; for (let i = 1; i <= 18; i++) { const u = i / 18, s = u * u * (3 - 2 * u), q = [b.x0 + (b.x1 - b.x0) * u, b.y0 + o * 1.6 * (1 - u * 0.7) + (b.y1 - b.y0) * s], w = b.act ? 0.35 + 0.5 * Math.max(0, Math.sin((u * 2 - t * 0.9 + o * 0.13) * 6.28)) : 0.16; linea(...p, ...q, b.col, w); p = q; } } }
  }
  for (const [p, q] of enlaces) linea(p.x, p.y, q.x, q.y, p.col, 0.3, 0.08);
  for (const b of brazos) if (b.a && !b.a.n) punto(b.x1, b.y1, b.act ? 30 : 18, b.col, b.act ? 1 : 0.7, 1);
  haces.forEach((f, i) => { // del archivo al agente que lo está usando
    const lado = Math.sign(f.x1 - f.x0) || 1, k0 = f.est === 'ahora' ? 1 : f.est === 'leido' ? 0.45 : 0.22, cx1 = f.mod ? f.x0 + (f.x1 - f.x0) * 0.8 : f.x0, cy1 = f.y0 - (f.mod ? 34 : 70), cx2 = f.mod ? f.x1 - lado * 38 : f.x1, cy2 = f.mod ? f.y1 + (f.y0 - f.y1) * 0.5 : f.y1 + 60; // rodea el centro en vez de cruzarlo
    const en = (u) => { const v = 1 - u, a = v * v * v, b = 3 * v * v * u, c = 3 * v * u * u, d = u * u * u; return [a * f.x0 + b * cx1 + c * cx2 + d * f.x1, a * f.y0 + b * cy1 + c * cy2 + d * f.y1]; };
    for (const o of [-1, 0, 1]) { let p = en(0); for (let k = 1; k <= 28; k++) { const q = en(k / 28); linea(p[0] + o, p[1], q[0] + o, q[1], f.col, (o ? 0.25 : 0.7) * k0); p = q; } }
    if (f.lee && f.est !== 'asignado') for (let k = 0; k < (f.est === 'ahora' ? 4 : 1); k++) { const u = (t * 0.28 + k / 3 + i * 0.13) % 1, q = en(u); punto(q[0], q[1], 26, f.col, Math.min(1, Math.sin(u * 3.1416) * 2), 4); }
  });
  impulsos = impulsos.filter((i) => t - i.t < 1.6); // un destello viaja por el cable cada vez que ese agente escribe
  for (const i of impulsos) { const b = brazos.find((x) => x.a.id === i.id); if (!b) continue; const u = (t - i.t) / 1.6, e = 1 - (1 - u) ** 2, m = Math.hypot(b.x1 - b.x0, b.y1 - b.y0) > 1 ? Math.min(1, e * 2.2) : 1, k = Math.max(0, (e - 0.45) / 0.55), s = m * m * (3 - 2 * m); if (!b.z) { punto(b.x0 + (b.x1 - b.x0) * e, b.y0 + (b.y1 - b.y0) * e * e * (3 - 2 * e), 40, b.col, 1.4 * (1 - u), 0); continue; } const x = b.x0 + (b.x1 - b.x0) * m, y = b.y0 + (b.y1 - b.y0) * s; punto(x + (b.z.x - x) * k, y + (b.z.y - y) * k, 46 * (1 - u * 0.4), b.col, 1.4 * (1 - u), 0); }
  const uni = (p) => { gl.useProgram(p.p); gl.uniform2f(p.u('tam'), w, h); if (p !== P.l) gl.uniform1f(p.u('t'), t); };
  const c = $('centro').getBoundingClientRect();
  uni(P.h); gl.bindVertexArray(V.h.v); if (sucio) { gl.bindBuffer(gl.ARRAY_BUFFER, V.h.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bH, 0, nH * 16); sucio = false; }
  gl.drawArraysInstanced(gl.LINE_STRIP, 0, 56, nH);
  for (const z of pozos) punto(z.x, z.y, z.rc * 4, z.col, 1, 3);
  for (const n of nodos) punto(n.x, n.y, n.tam * (n.act ? 1.1 + 0.14 * Math.sin(t * 3 + n.x) : 1), n.col, n.act === false ? 0.85 : 1, n.k);
  uni(P.l); gl.bindVertexArray(V.l.v); gl.bindBuffer(gl.ARRAY_BUFFER, V.l.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bL, 0, nL * 6); gl.drawArrays(gl.LINES, 0, nL);
  uni(P.p); gl.uniform1f(P.p.u('dpr'), dpr); gl.bindVertexArray(V.p.v); gl.bindBuffer(gl.ARRAY_BUFFER, V.p.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, bP, 0, nP * 8); gl.drawArrays(gl.POINTS, 0, nP);
  uni(P.g); gl.bindVertexArray(V.g.v);
  for (const m of modulos.values()) { const g = m._glifo; if (!g?.ver || g.y < -40 || g.y > h + 40) continue; gl.uniform4f(P.g.u('lugar'), g.x, g.y, g.r, 0.35); gl.uniform4f(P.g.u('col'), ...g.col, g.act ? 0.95 : 0.5); gl.uniform1i(P.g.u('tipo'), g.tipo); gl.drawArrays(gl.LINE_STRIP, 0, 480); }
}
/* Presupuesto: 30 cuadros por segundo con tareas activas, 15 en reposo, 8 en ahorro o si la ventana no está al frente.
   Minimizada u oculta no dibuja. Si la tarjeta tarda, baja sola la cantidad de hilos y la resolución. */
let ultimo = 0, lentos = 0, ahorro = false, sync = null, tSync = 0; const T0 = performance.now(), medidor = { cuadros: 0, calidad: () => calidad, hilos: () => nH };
window.__orbita = medidor;
function cuadros() { if (quieto.matches) return 0; if (ahorro || !document.hasFocus()) return 8; return D?.agentes.some((a) => a.desde) ? 30 : 15; }
function bucle(ahora) {
  requestAnimationFrame(bucle);
  const fps = cuadros(); if (!fps || document.hidden || ahora - ultimo < 1000 / fps - 4) return;
  ultimo = ahora;
  if (sync) {
    if (gl.clientWaitSync(sync, 0, 0) === gl.TIMEOUT_EXPIRED) { if (++lentos > 5 && calidad > 0.35) { calidad -= 0.15; lentos = 0; preparar(); } if (performance.now() - tSync < 400) return; } else lentos = Math.max(0, lentos - 0.25);
    gl.deleteSync(sync); sync = null;
  }
  dibujar((ahora - T0) / 1000); medidor.cuadros++; sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); tSync = performance.now();
}
const fijo = () => { preparar(); if (quieto.matches) dibujar(20); };
if (gl) {
  try { iniciar(); requestAnimationFrame(bucle); } catch (e) { console.error(e); P = null; }
  $('cielo').addEventListener('webglcontextlost', (e) => { e.preventDefault(); P = null; });
  $('cielo').addEventListener('webglcontextrestored', () => { sync = null; iniciar(); preparar(); });
}
addEventListener('resize', fijo); document.body.addEventListener('scroll', fijo, { passive: true }); addEventListener('scroll', fijo, { passive: true }); quieto.addEventListener('change', fijo);
function alternar(id, f) { const b = $(id); b.onclick = () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', v); f(v); fijo(); }; }
alternar('cine', (v) => document.body.classList.toggle('escena', v)); alternar('ahorro', (v) => { ahorro = v; calidad = v ? 0.5 : 1; });
addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey || $('ficha').open) return; if (e.key === 'c') $('cine').click(); if (e.key === 'a') $('ahorro').click(); });
const tams = new Map(); let escrito = 0;
const flujo = new EventSource('/api/flujo');
flujo.onmessage = (e) => {
  $('corte').hidden = true; D = JSON.parse(e.data);
  for (const a of D.agentes) { const antes = tams.get(a.id); if (antes !== undefined && a.tam > antes) { escrito += a.tam - antes; if (!document.hidden) impulsos.push({ id: a.id, t: (performance.now() - T0) / 1000 }); } tams.set(a.id, a.tam); }
  impulsos = impulsos.slice(-40); pintar(); if (quieto.matches) dibujar(20);
};
flujo.onerror = () => { $('corte').hidden = false; };
let seg = 0;
setInterval(() => { // relojes y gráfico de salida: avanzan sin pedir datos
  muestras.push(escrito / 1024); escrito = 0; if (muestras.length > 90) muestras.shift();
  if (!D || document.hidden) return;
  const cif = $('cifras').lastElementChild?.querySelector('dd'); if (cif) cif.textContent = hora(Date.now());
  for (const [id, f] of fichas) { const a = D.agentes.find((x) => x.id === id); if (a?.desde) f.children[1].textContent = situacion(a); }
  for (const a of D.agentes) if (a.desde && !a.n) { const m = modulos.get(a.id); if (m && !D.auditoria) m.children[2].textContent = situacion(a); }
  if (++seg % 2 === 0) lados(); if (seg % 6 === 0) { carpeta(); preparar(); } if (seg % 5 === 0 && D.agentes.some((a) => a.desde)) { tiempo(); }
}, 1000);
document.fonts?.ready.then(fijo);
