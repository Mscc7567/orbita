// Paneles en vivo del equipo: Órbita (web 3D), Órbita clásica o Windows Terminal para ver qué hace cada agente.
// Vista: por defecto la web; EQUIPO_VISTA=clasica o terminal elige otra. Si una falla, se usa la siguiente.
// Solo MUESTRA: los agentes corren como siempre y escriben además su salida en un registro (<carpeta>\.paneles\<agente>.log).
// Si el usuario cierra la ventana, la investigación sigue igual.
//
//   node panel.js abrir <carpeta> [agentes]       abre Órbita (usa Windows Terminal si falta el visor)
//   node panel.js correr <carpeta> <agente> [--stdin archivo] -- <programa> [args...]
//                                                 corre el programa, muestra su salida en consola Y la copia al panel;
//                                                 devuelve el mismo código de salida del programa
//   node panel.js nota <carpeta> <agente> "texto" añade una línea al panel (p. ej. lo que hace Claude)
//   node panel.js ver <archivo.log> <titulo>      (uso interno: lo que corre dentro de cada panel)
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const POR_DEFECTO = ['claude', 'codex', 'neon', 'luna', 'helium'];
// En una tarea simple (flujo de n8n) solo aparecen quienes participan
const porDefecto = () => { try { if (JSON.parse(fs.readFileSync(path.join(path.resolve(process.argv[3]), '.paneles', '.trabajo.json'), 'utf8')).tipo === 'flujo') return ['claude', 'codex']; } catch {} return POR_DEFECTO; };
const ROLES = {
  claude: 'Claude · coordina y verifica', codex: 'Codex (Sol) · busca y revisa código', helium: 'Helium · validación rápida / lector', hydrogen: 'Hydrogen · respaldo de Helium',
  neon: 'Neon · analiza y 2.º buscador', argon: 'Argon · (ya no disponible)',
  haiku: 'Haiku · lector', luna: 'Luna (GPT) · verifica hechos / lector',
  carbon: 'Carbon · auditor', astra: 'Astra (GPT) · auditor',
};
const COLOR = { claude: 208, codex: 39, helium: 222, hydrogen: 81, neon: 141, argon: 220, haiku: 173, luna: 75, carbon: 160, astra: 33 };
const hora = () => new Date().toTimeString().slice(0, 8);
const dirDe = (carpeta) => path.join(path.resolve(carpeta), '.paneles');
const logDe = (carpeta, agente) => path.join(dirDe(carpeta), agente.toLowerCase() + '.log');
function escribir(carpeta, agente, texto) {
  fs.mkdirSync(dirDe(carpeta), { recursive: true });
  fs.appendFileSync(logDe(carpeta, agente), texto);
}

function abrirTerminal(carpeta, agentes) {
  const ver = (a) => ['--title', ROLES[a] || a, 'node', __filename, 'ver', logDe(carpeta, a), a];
  // Disposición: Claude arriba a lo ancho; debajo, los demás en una cuadrícula de 2 columnas.
  const [primero, ...otros] = agentes;
  const wt = ['--size', '180,50', '-w', 'new', 'new-tab', ...ver(primero)];
  if (otros.length) {
    wt.push(';', 'split-pane', '-H', '-s', '0.78', ...ver(otros[0]));
    if (otros[1]) wt.push(';', 'split-pane', '-V', ...ver(otros[1]));
    if (otros[2]) wt.push(';', 'move-focus', 'left', ';', 'split-pane', '-H', ...ver(otros[2]));
    if (otros[3]) wt.push(';', 'move-focus', 'right', ';', 'split-pane', '-H', ...ver(otros[3]));
    for (const a of otros.slice(4)) wt.push(';', 'split-pane', '-H', ...ver(a));
  }
  const p = spawn('wt.exe', wt, { detached: true, stdio: 'ignore' });
  p.on('error', (e) => { console.error('No se pudo abrir Windows Terminal (wt.exe): ' + e.message); process.exit(1); });
  p.unref();
  console.log(`Paneles abiertos: ${agentes.join(', ')} · registros en ${dirDe(carpeta)}`);
}

// Órbita web: un servidor local por carpeta (se apaga solo al cerrar la ventana) y Edge en modo aplicación.
// Los dos se lanzan con Start-Process para que sobrevivan al comando que los abre. Devuelve false si no se pudo.
async function abrirWeb(carpeta) {
  const servidor = path.join(__dirname, 'orbita-web', 'servidor.js');
  const edge = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'].map((v) => process.env[v] && path.join(process.env[v], 'Microsoft', 'Edge', 'Application', 'msedge.exe')).find((p) => p && fs.existsSync(p));
  if (!edge || !fs.existsSync(servidor)) { console.error('Órbita web no disponible' + (edge ? '' : ' (falta Microsoft Edge)') + ': uso la clásica'); return false; }
  const aviso = path.join(dirDe(carpeta), '.orbita-web.json');
  const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
  const lanzar = (exe, args, oculto) => new Promise((fin) => {
    const orden = `Start-Process -FilePath ${q(exe)} ${oculto ? '-WindowStyle Hidden ' : ''}-ArgumentList ${q(args.map((a) => '"' + a + '"').join(' '))}`;
    const p = spawn('powershell', ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(orden, 'utf16le').toString('base64')], { stdio: 'ignore', windowsHide: true });
    p.on('close', (c) => fin(c === 0)); p.on('error', () => fin(false));
  });
  const vivo = async () => {
    try {
      const { puerto } = JSON.parse(fs.readFileSync(aviso, 'utf8'));
      const r = await (await fetch(`http://127.0.0.1:${puerto}/api/vivo`, { signal: AbortSignal.timeout(1500) })).json();
      return path.resolve(r.carpeta).toLowerCase() === path.resolve(carpeta).toLowerCase() ? { puerto, clientes: r.clientes } : null;
    } catch { return null; }
  };
  const esperar = async (cond, ms) => { const t = Date.now(); for (;;) { const r = await cond(); if (r) return r; if (Date.now() - t > ms) return null; await new Promise((s) => setTimeout(s, 250)); } };
  let v = await vivo();
  if (v?.clientes) { console.log(`Órbita ya estaba abierta para esta carpeta · http://127.0.0.1:${v.puerto}`); return true; }
  if (!v) {
    if (!await lanzar(process.execPath, [servidor, path.resolve(carpeta)], true)) return false;
    v = await esperar(vivo, 10000);
    if (!v) { console.error('Órbita web no respondió: uso la clásica'); return false; }
  }
  await lanzar(edge, [`--app=http://127.0.0.1:${v.puerto}/`, '--window-size=1480,900'], false);
  const abierta = await esperar(async () => { const x = await vivo(); return x && x.clientes ? x : null; }, 15000);
  if (!abierta) { console.error('La ventana de Órbita web no llegó a conectarse: uso la clásica'); return false; }
  console.log(`Órbita abierta · http://127.0.0.1:${v.puerto} · registros en ${dirDe(carpeta)}`);
  return true;
}

const [cmd, ...resto] = process.argv.slice(2);

if (cmd === 'abrir') {
  const carpeta = resto[0];
  if (!carpeta) { console.error('Uso: node panel.js abrir <carpeta> [agentes]'); process.exit(2); }
  const agentes = (resto[1] ? resto[1].split(',') : porDefecto()).map((a) => a.trim().toLowerCase()).filter(Boolean);
  for (const a of agentes) if (!fs.existsSync(logDe(carpeta, a))) escribir(carpeta, a, '');
  const visor = path.join(__dirname, 'Orbita-Equipo.ps1');
  const vista = process.env.EQUIPO_VISTA || 'web';
  if (vista === 'web') abrirWeb(carpeta).then((ok) => { if (!ok) abrirClasica(); });
  else abrirClasica();
  function abrirClasica() {
  if (fs.existsSync(visor) && vista !== 'terminal') {
    // La ventana se lanza con Start-Process como proceso INDEPENDIENTE: si fuera hija de este comando,
    // se cerraría al terminar el comando que la abrió (pasaba al abrirla desde Claude). Probado el 13-dic-2026.
    const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    const senal = path.join(dirDe(carpeta), `.orbita-lista-${process.pid}`);
    const errLog = path.join(dirDe(carpeta), `.orbita-errores-${process.pid}.txt`);
    fs.rmSync(senal, { force: true });
    // Un archivo de errores por ventana: el de una Órbita abierta está en uso y no se puede borrar.
    for (const f of fs.readdirSync(dirDe(carpeta))) if (f.startsWith('.orbita-errores')) { try { fs.rmSync(path.join(dirDe(carpeta), f), { force: true }); } catch { /* ventana abierta */ } }
    const comillas = (s) => "'" + String(s).replace(/'/g, "''") + "'";
    // -WindowStyle Hidden va DENTRO (oculta solo la consola). Puesto en Start-Process ocultaría también la ventana de Órbita.
    const argumentos = ['-NoProfile', '-WindowStyle', 'Hidden', '-STA', '-ExecutionPolicy', 'RemoteSigned', '-File', visor,
      '-Carpeta', path.resolve(carpeta), '-Agentes', agentes.join(','), '-Senal', senal]
      .map((a) => (/^-?[A-Za-z]+$/.test(a) ? a : '"' + a + '"'));
    const script = `Start-Process -FilePath ${comillas(powershell)} ` +
      `-RedirectStandardError ${comillas(errLog)} -ArgumentList ${comillas(argumentos.join(' '))}`;
    // Sin tuberías: si la ventana heredara una, este comando no terminaría nunca. Los errores van a errLog.
    const lanzador = spawn(powershell, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')],
      { stdio: 'ignore', windowsHide: true });
    const errorLanzador = '';
    let resuelto = false;
    function respaldar(motivo) {
      if (resuelto) return;
      resuelto = true;
      clearInterval(sondeo);
      console.error('No se pudo iniciar Órbita: ' + motivo);
      abrirTerminal(carpeta, agentes);
    }
    const inicio = Date.now();
    const sondeo = setInterval(() => {
      if (fs.existsSync(senal)) {
        resuelto = true;
        clearInterval(sondeo);
        fs.rmSync(senal, { force: true });
        console.log(`Órbita abierta: ${agentes.join(', ')} · registros en ${dirDe(carpeta)}`);
        lanzador.unref();
        return;
      }
      const errores = fs.existsSync(errLog) ? fs.readFileSync(errLog, 'utf8').trim() : '';
      if (errores) respaldar(errores.slice(-1500));
      else if (Date.now() - inicio > 25000) respaldar('la ventana tardó demasiado en abrir' + (errorLanzador ? ': ' + errorLanzador : ''));
    }, 300);
    lanzador.once('error', (error) => respaldar(error.message));
  } else {
    abrirTerminal(carpeta, agentes);
  }
  }
} else if (cmd === 'nota') {
  const [carpeta, agente, ...txt] = resto;
  if (!carpeta || !agente || !txt.length) { console.error('Uso: node panel.js nota <carpeta> <agente> "texto"'); process.exit(2); }
  escribir(carpeta, agente, `[${hora()}] ${txt.join(' ')}\n`);
} else if (cmd === 'correr') {
  const sep = resto.indexOf('--');
  if (sep < 2 || sep === resto.length - 1) { console.error('Uso: node panel.js correr <carpeta> <agente> [--stdin archivo] -- <programa> [args...]'); process.exit(2); }
  const [carpeta, agente, ...opciones] = resto.slice(0, sep);
  const [prog, ...args] = resto.slice(sep + 1);
  const iStdin = opciones.indexOf('--stdin');
  const stdinFile = iStdin >= 0 ? opciones[iStdin + 1] : null;
  const t0 = Date.now();
  escribir(carpeta, agente, `\n▶ ${hora()} empieza: ${path.basename(prog)} ${args.filter((a) => a.length < 80).join(' ')}\n`);
  // .cmd/.bat (p. ej. codex de npm) necesitan shell en Windows; un .exe o node van directo.
  const shell = /\.(cmd|bat)$/i.test(prog);
  const child = spawn(prog, args, { stdio: [stdinFile ? 'pipe' : 'ignore', 'pipe', 'pipe'], shell, windowsHide: true });
  if (stdinFile) fs.createReadStream(stdinFile).pipe(child.stdin);
  const copiar = (dest) => (chunk) => { dest.write(chunk); escribir(carpeta, agente, chunk); };
  child.stdout.on('data', copiar(process.stdout));
  child.stderr.on('data', copiar(process.stderr));
  child.on('error', (e) => { escribir(carpeta, agente, `■ ${hora()} no arrancó: ${e.message}\n`); console.error(e.message); process.exit(1); });
  child.on('close', (code) => {
    const s = ((Date.now() - t0) / 1000).toFixed(0);
    escribir(carpeta, agente, `\n■ ${hora()} terminó ${code === 0 ? 'bien' : 'con código ' + code} (${s} s)\n`);
    process.exit(code ?? 1);
  });
} else if (cmd === 'trabajo') {
  // Qué se está haciendo, para que Órbita muestre la escena que corresponde. Sin esto, se detecta por los archivos de la carpeta.
  const TIPOS = ['investigacion', 'flujo', 'simulacion', 'entrenamiento', 'auto'];
  const iT = resto.indexOf('--total'), total = iT >= 0 ? Number(resto[iT + 1]) : null;
  const [carpeta, tipo, archivo] = iT >= 0 ? resto.filter((_, i) => i !== iT && i !== iT + 1) : resto;
  if (!carpeta || !TIPOS.includes(tipo) || (iT >= 0 && !(total > 0))) { console.error('Uso: node panel.js trabajo <carpeta> <' + TIPOS.join('|') + '> [archivo que crece] [--total épocas]'); process.exit(2); }
  const f = path.join(dirDe(carpeta), '.trabajo.json');
  if (tipo === 'auto') fs.rmSync(f, { force: true });
  else { fs.mkdirSync(dirDe(carpeta), { recursive: true }); fs.writeFileSync(f, JSON.stringify({ tipo, ...(archivo ? { archivo: path.resolve(archivo) } : {}), ...(total ? { total } : {}) })); }
  if (archivo && !fs.existsSync(archivo)) console.error('Aviso: ese archivo aún no existe; Órbita lo mostrará cuando aparezca.');
  console.log('Tipo de trabajo: ' + tipo + (archivo ? ' · ' + path.basename(archivo) : ''));
} else if (cmd === 'ver') {
  const [log, agente = ''] = resto;
  const c = COLOR[agente] ?? 250;
  const titulo = ROLES[agente] || agente;
  process.stdout.write(`\x1b[1;38;5;${c}m━━ ${titulo} ━━\x1b[0m\n\x1b[2m(esperando trabajo… esta ventana solo muestra; cerrarla no detiene nada)\x1b[0m\n`);
  let pos = 0, desde = 0, ultimo = Date.now(), estado = false;
  const leer = () => {
    let st; try { st = fs.statSync(log); } catch { return; }
    if (st.size < pos) pos = 0; // el registro se reinició
    if (st.size === pos) return;
    const buf = Buffer.alloc(st.size - pos);
    const fd = fs.openSync(log, 'r'); fs.readSync(fd, buf, 0, buf.length, pos); fs.closeSync(fd);
    pos = st.size;
    let txt = buf.toString('utf8')
      .replace(/^▶.*$/gm, (l) => `\x1b[1;38;5;${c}m${l}\x1b[0m`)
      .replace(/^■.*bien.*$/gm, (l) => `\x1b[1;32m${l}\x1b[0m`)
      .replace(/^■.*$/gm, (l) => (/bien/.test(l) ? l : `\x1b[1;31m${l}\x1b[0m`));
    if (estado) { process.stdout.write('\r\x1b[2K'); estado = false; }
    process.stdout.write(txt);
    if (/^▶/m.test(txt)) desde = Date.now();
    if (/^■/m.test(txt)) desde = 0;
    ultimo = Date.now();
  };
  leer();
  setInterval(leer, 500);
  // Mientras trabaja sin escribir nada (p. ej. Neon piensa), una línea de estado con el tiempo transcurrido.
  setInterval(() => {
    if (!desde || Date.now() - ultimo < 4000) return;
    const s = Math.round((Date.now() - desde) / 1000);
    process.stdout.write(`\r\x1b[2K\x1b[2m⏳ trabajando… ${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s\x1b[0m`);
    estado = true;
  }, 1000);
} else {
  console.error('Comandos: abrir, correr, nota, trabajo (ver es interno). Lee la cabecera de panel.js.');
  process.exit(2);
}
