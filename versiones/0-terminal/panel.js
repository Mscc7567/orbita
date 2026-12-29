// Paneles en vivo del equipo en Windows Terminal: una ventana con un panel por agente, para que el usuario vea qué hace cada uno.
// Solo MUESTRA: los agentes corren como siempre y escriben además su salida en un registro (<carpeta>\.paneles\<agente>.log).
// Si el usuario cierra la ventana, la investigación sigue igual.
//
//   node panel.js abrir <carpeta> [agentes]       abre la ventana (por defecto: claude,codex,hydrogen,neon,argon)
//   node panel.js correr <carpeta> <agente> [--stdin archivo] -- <programa> [args...]
//                                                 corre el programa, muestra su salida en consola Y la copia al panel;
//                                                 devuelve el mismo código de salida del programa
//   node panel.js nota <carpeta> <agente> "texto" añade una línea al panel (p. ej. lo que hace Claude)
//   node panel.js ver <archivo.log> <titulo>      (uso interno: lo que corre dentro de cada panel)
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');

const POR_DEFECTO = ['claude', 'codex', 'neon', 'luna', 'hydrogen'];
const ROLES = {
  claude: 'Claude · coordina y verifica', codex: 'Codex (Sol) · busca y revisa código', hydrogen: 'Hydrogen · validación rápida / lector',
  neon: 'Neon · analiza y 2.º buscador', argon: 'Argon · (ya no disponible)',
  haiku: 'Haiku · lector', luna: 'Luna (GPT) · verifica hechos / lector',
  carbon: 'Carbon · auditor', astra: 'Astra (GPT) · auditor',
};
const COLOR = { claude: 208, codex: 39, hydrogen: 81, neon: 141, argon: 220, haiku: 173, luna: 75, carbon: 160, astra: 33 };
const hora = () => new Date().toTimeString().slice(0, 8);
const dirDe = (carpeta) => path.join(path.resolve(carpeta), '.paneles');
const logDe = (carpeta, agente) => path.join(dirDe(carpeta), agente.toLowerCase() + '.log');
function escribir(carpeta, agente, texto) {
  fs.mkdirSync(dirDe(carpeta), { recursive: true });
  fs.appendFileSync(logDe(carpeta, agente), texto);
}

const [cmd, ...resto] = process.argv.slice(2);

if (cmd === 'abrir') {
  const carpeta = resto[0];
  if (!carpeta) { console.error('Uso: node panel.js abrir <carpeta> [agentes]'); process.exit(2); }
  const agentes = (resto[1] ? resto[1].split(',') : POR_DEFECTO).map((a) => a.trim().toLowerCase()).filter(Boolean);
  for (const a of agentes) if (!fs.existsSync(logDe(carpeta, a))) escribir(carpeta, a, '');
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
  console.error('Comandos: abrir, correr, nota (ver es interno). Lee la cabecera de panel.js.');
  process.exit(2);
}
