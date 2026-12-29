'use strict';
const $ = (id) => document.getElementById(id);
const COLOR = { claude: '#f0906a', gemini: '#6aa8ff', chatgpt: '#3fcfa6' };
const GRAV = { 'crítica': '#ff5c6e', alta: '#ff9f52', media: '#ffd966', baja: '#7dbeff' };
const ESTADO = { curso: ['Trabajando', '#7fd8ff'], listo: ['Listo', '#6fdcae'], error: ['Falló', '#ff6b78'], cola: ['En cola', '#ffb765'], espera: ['En espera', '#9db0c6'], nota: ['Coordinando', '#7fd8ff'], hallazgo: ['Hallazgo', '#ffd966'] };
const ETAPAS = ['Acuerdo', 'Registro', 'Búsqueda', 'Fuentes', 'Análisis', 'Simulación', 'Informe', 'Validación'];
const quieto = matchMedia('(prefers-reduced-motion: reduce)');
let D = null, elegido = null;
const nuevo = (t, props = {}, ...hijos) => { const e = document.createElement(t); for (const [k, v] of Object.entries(props)) { if (k === 'clase') e.className = v; else if (k === 'c' || k === 'e') e.style.setProperty('--' + k, v); else e[k] = v; } e.append(...hijos.filter((h) => h !== null && h !== undefined)); return e; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const reloj = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); const p = (n) => String(n).padStart(2, '0'); return s >= 3600 ? `${Math.floor(s / 3600)}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${p(Math.floor(s / 60))}:${p(s % 60)}`; };
const color = (a) => (a.gravedad ? (a.veredicto === 'descartado' ? '#7a869a' : GRAV[a.gravedad]) : COLOR[a.familia]);
const situacion = (a) => (a.gravedad ? `${a.gravedad}${a.veredicto ? ', ' + a.veredicto : ', sin verificar'}` : a.estado === 'curso' ? reloj(Date.now() - a.desde) : ESTADO[a.estado][0]);
const tonoEstado = (a) => (a.gravedad ? color(a) : ESTADO[a.estado][1]);

/* ───────── Sala de control ───────── */
function caja(titulo, ...hijos) { return nuevo('div', { clase: 'caja' }, nuevo('h2', { textContent: titulo }), ...hijos); }
function reparto(grande, sufijo, partes) {
  const barra = nuevo('div', { clase: 'barra' }), cuenta = nuevo('div', { clase: 'cuenta' });
  for (const [n, nombre, c] of partes) {
    if (!n) continue;
    const i = nuevo('i'); i.style.background = c; i.style.flex = n; barra.append(i);
    const p = nuevo('i'); p.style.background = c; cuenta.append(p, nuevo('span', { textContent: nombre }), nuevo('b', { textContent: n }));
  }
  return [nuevo('p', { clase: 'gran' }, String(grande), nuevo('small', { textContent: ' ' + sufijo })), barra, cuenta];
}
function pintar() {
  const { estado: e, datos: d, agentes } = D;
  document.title = `Órbita: ${D.nombre}`;
  $('nombre').textContent = e?.tema || D.nombre;
  $('modo').textContent = D.auditoria ? 'Auditoría independiente' : [e?.modo && `Modo ${e.modo.toLowerCase()}`, e?.mando && `al mando: ${e.mando}`].filter(Boolean).join(' · ') || D.nombre;
  $('etapas').replaceChildren(...(D.auditoria || e?.etapa == null ? [] : ETAPAS.map((n, i) => nuevo('li', { clase: i < e.etapa ? 'hecha' : i === e.etapa ? 'ahora' : '', textContent: n, title: n }))));
  const izq = [];
  if (e?.espera.length) { const c = caja(e.espera.length === 1 ? 'Te espera 1 respuesta' : `Te esperan ${e.espera.length} respuestas`, nuevo('ul', {}, ...e.espera.map((t) => nuevo('li', { textContent: t })))); c.classList.add('espera'); izq.push(c); }
  const h = agentes.filter((a) => a.gravedad);
  if (D.auditoria) {
    const n = (g) => h.filter((a) => a.gravedad === g && a.veredicto !== 'descartado').length;
    izq.push(caja('Hallazgos', ...reparto(h.length, `encontrados, ${h.filter((a) => !a.veredicto).length} sin verificar`, [[n('crítica'), 'Críticos', GRAV['crítica']], [n('alta'), 'Altos', GRAV.alta], [n('media'), 'Medios', GRAV.media], [n('baja'), 'Bajos', GRAV.baja], [h.filter((a) => a.veredicto === 'descartado').length, 'Descartados', '#7a869a']])));
  } else if (d) {
    const firmes = d.verificado + d.calculado + d.aprobado;
    izq.push(caja('Datos del registro', ...reparto(firmes, `de ${d.total} firmes`, [[d.verificado, 'Verificados', '#6fdcae'], [d.calculado, 'Calculados', '#7fd8ff'], [d.aprobado, 'Supuestos aprobados', '#b9a6ff'], [d.dudoso, 'Dudosos', '#ffd966'], [d.pendiente, 'Pendientes', '#ff9f52'], [d.falso, 'Falsos', '#ff6b78'], [d.otro, 'Sin clasificar', '#7a869a']])));
  }
  $('izq').replaceChildren(...izq);
  $('tituloDer').textContent = D.auditoria ? 'Auditores y hallazgos' : 'Equipo';
  const rango = { 'crítica': 0, alta: 1, media: 2, baja: 3 };
  const lista = D.auditoria ? [...agentes.filter((a) => !a.gravedad && !a.n), ...h.sort((a, b) => (a.veredicto === 'descartado') - (b.veredicto === 'descartado') || rango[a.gravedad] - rango[b.gravedad])] : [...agentes].sort((a, b) => ['curso', 'error'].indexOf(b.estado) - ['curso', 'error'].indexOf(a.estado));
  const foco = document.activeElement?.dataset?.id;
  $('equipo').replaceChildren(...lista.map((a) => {
    const b = nuevo('button', { onclick: () => abrir(a.id) }, nuevo('i'), nuevo('b', { textContent: a.nombre }), nuevo('span', { textContent: situacion(a) }), nuevo('em', { textContent: a.estado === 'curso' && a.ultimas.length ? a.ultimas[a.ultimas.length - 1] : a.tarea || a.nota || a.rol }));
    b.style.setProperty('--c', color(a)); b.style.setProperty('--e', tonoEstado(a)); b.dataset.id = a.id; return nuevo('li', {}, b);
  }));
  if (foco) $('equipo').querySelector(`[data-id="${foco}"]`)?.focus({ preventScroll: true });
  tiempo(); document.documentElement.style.setProperty('--pie', $('linea').offsetHeight + 28 + 'px'); preparar();
  if (elegido && $('ficha').open) ficha();
}
function tiempo() {
  const con = D.agentes.filter((a) => a.segmentos.length);
  if (!con.length) { $('carriles').replaceChildren(nuevo('p', { textContent: 'La línea de tiempo empieza con la primera tarea.' })); return; }
  const vivo = con.some((a) => a.desde);
  const ini = Math.min(...con.flatMap((a) => a.segmentos.map((s) => s.ini)));
  const fin = Math.max(vivo ? Date.now() : 0, ...con.flatMap((a) => a.segmentos.map((s) => s.fin || s.ini + 1000)), ini + 60000), largo = fin - ini;
  const filas = con.map((a) => {
    const pista = nuevo('div', { clase: 'pista' });
    for (const s of a.segmentos) {
      const t = nuevo('div', { clase: 'tramo' + (s.fin === null ? ' vivo' : s.ok ? '' : ' mal'), textContent: s.tarea, title: `${s.tarea}\n${new Date(s.ini).toLocaleTimeString()} · ${reloj((s.fin || Date.now()) - s.ini)}` });
      t.style.left = (s.ini - ini) / largo * 100 + '%'; t.style.width = ((s.fin || fin) - s.ini) / largo * 100 + '%'; pista.append(t);
    }
    const f = nuevo('div', { clase: 'fila' }, nuevo('span', { textContent: a.nombre }), pista); f.style.setProperty('--c', color(a)); return f;
  });
  const marcas = nuevo('div', { clase: 'marcas' });
  for (let i = 0; i <= 4; i++) { const m = nuevo('span', { textContent: new Date(ini + largo * i / 4).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) }); m.style.left = i * 25 + '%'; marcas.append(m); }
  $('carriles').replaceChildren(nuevo('div', { clase: 'fila' }, nuevo('span'), marcas), ...filas);
}
let textoRegistro = '';
async function ficha() {
  const a = D.agentes.find((x) => x.id === elegido); if (!a) return;
  $('ficha').style.setProperty('--c', color(a));
  $('fichaNombre').textContent = a.nombre; $('fichaEstado').textContent = `${a.rol} · ${situacion(a)}`;
  const datos = a.gravedad ? [['Hallazgo', a.tarea], ...Object.entries(a.detalle)] : [['Tarea', a.tarea || a.nota || 'Sin tarea todavía'], ['Tareas hechas', String(a.segmentos.filter((s) => s.fin !== null && s.ok).length)]];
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
$('cerrar').onclick = () => $('ficha').close(); $('hitos').onchange = mostrarRegistro;
$('ficha').onclick = (e) => { if (e.target === $('ficha')) $('ficha').close(); };

/* ───────── Escena ───────── */
const gl = $('cielo').getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'low-power' });
const CUADRO = `#version 300 es
in vec2 p;void main(){gl_Position=vec4(p,0,1);}`;
// Trazado de rayos alrededor de 1 o 2 agujeros negros (Schwarzschild): la luz se curva y el disco de atrás se ve por encima.
const AGUJERO = `#version 300 es
precision highp float;out vec4 o;
uniform vec2 centro;uniform float esc,t,fuerza,ext;uniform vec3 ro,dx,dy,dz;uniform int n;uniform vec4 masa[2];uniform vec3 tinte[2];uniform float giro[2],vel[2];
float h1(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float h2(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float ru(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float r3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 cielo(vec3 d){vec3 c=vec3(.008,.014,.028);float a=r3(d*2.2+3.),b=r3(d*5.+a*2.);
 c+=vec3(.012,.04,.085)*pow(a,2.)*b*1.8+vec3(.05,.022,.012)*pow(r3(d*3.1-7.),4.)*1.4;
 for(int k=0;k<2;k++){float s=k==0?70.:150.;vec3 q=d*s,i=floor(q),f=fract(q)-.5;float z=h1(i+float(k)*9.);if(z>.985){vec3 j=vec3(h1(i+1.),h1(i+2.),h1(i+3.))-.5;float e=length(f-j*.6);c+=mix(vec3(.65,.8,1.),vec3(1.,.86,.7),h1(i+5.))*smoothstep(.16,0.,e)*(z-.985)*62.*(.75+.25*sin(t*.9+z*900.));}}
 return c;}
vec4 disco(vec2 q,float rad,float m,vec3 tin,vec3 rd,float g,float v){
 float x=rad/m;float ang=atan(q.y,q.x),w=v*2.6/pow(x,1.5),s=0.;
 for(int k=0;k<2;k++){float f=fract(t*.045+float(k)*.5),a=ang+w*(f-.5)*22.;vec2 u=vec2(cos(a),sin(a));s+=(1.-abs(2.*f-1.))*(.62*ru(vec2(x*5.2,0.)+u*1.7+7.)+.38*ru(vec2(x*15.,3.)+u*4.));}
 float borde=smoothstep(2.5,3.1,x)*smoothstep(ext,ext*.55,x);
 float dens=borde*(.18+1.25*pow(s,1.7));
 vec2 tan=normalize(vec2(-q.y,q.x));float dop=1./(1.+.52*dot(vec3(tan.x,0.,tan.y),rd)*sqrt(3./x));
 float calor=pow(2.9/x,1.65);vec3 c=mix(tin*vec3(.75,.5,.38),tin,smoothstep(.12,.5,calor));c=mix(c,mix(tin,vec3(1.,.95,.86),n>1?.45:.85),smoothstep(.5,1.1,calor));
 return vec4(c*calor*dens*pow(dop,2.8)*2.05*g,clamp(dens*1.25,0.,.96));}
void main(){vec2 u=(gl_FragCoord.xy-centro)/esc;vec3 rd=normalize(dx*u.x+dy*u.y+dz),p=ro,v=rd,c=vec3(0);float a=1.;
 float b=-dot(ro,rd),q=dot(ro,ro)-R2_;float dd=b*b-q;
 if(dd>0.){p=ro+rd*(max(0.,b-sqrt(dd))+h2(gl_FragCoord.xy+fract(t)*61.)*.8);bool cae=false;
  for(int i=0;i<PASOS;i++){vec3 ac=vec3(0);float rm=1e3;
   for(int k=0;k<n;k++){vec3 r=p-masa[k].xyz;float l=length(r),m=masa[k].w;vec3 hh=cross(r,v);ac-=1.5*m*dot(hh,hh)*r/(l*l*l*l*l);rm=min(rm,l/m);if(l<m*1.01)cae=true;}
   if(cae)break;float h=clamp(rm*.115,.05,.9);vec3 np=p+v*h;
   for(int k=0;k<n;k++){float cs=cos(giro[k]),sn=sin(giro[k]),m=masa[k].w;vec3 r=p-masa[k].xyz,s=np-masa[k].xyz;r.xy=mat2(cs,-sn,sn,cs)*r.xy;s.xy=mat2(cs,-sn,sn,cs)*s.xy;
    if(r.y*s.y<0.){vec3 z=mix(r,s,r.y/(r.y-s.y));float rad=length(z.xz);if(rad>m*2.4&&rad<m*ext){vec4 e=disco(z.xz,rad,m,tinte[k],v,fuerza,vel[k]);c+=a*e.rgb;a*=1.-e.a;}}
    float rx=length(s.xz)/m;c+=a*tinte[k]*.011*h*fuerza*exp(-abs(s.y/m)*2.6)*smoothstep(ext*1.15,3.,rx)*smoothstep(1.6,3.2,rx);}
   v+=ac*h;p=np;if(a<.02||dot(p,p)>R2_*1.02&&dot(p,v)>0.)break;}
  if(cae)a=0.;}
 if(a>.01)c+=a*cielo(normalize(v));
 c=c*(1.+c*.12)/(1.+c*.62);c=pow(c,vec3(.8));o=vec4(c+(h2(gl_FragCoord.xy+fract(t))-.5)/220.,1);}`;
const COPIA = `#version 300 es
precision highp float;uniform sampler2D s;uniform vec2 tam;out vec4 o;void main(){vec2 u=gl_FragCoord.xy/tam;vec3 c=texture(s,u).rgb,g=vec3(0);vec2 e=vec2(7.)/tam;
for(int i=0;i<8;i++){float a=float(i)*.785;g+=max(texture(s,u+vec2(cos(a),sin(a))*e*(1.+float(i&1)*1.6)).rgb-.62,0.);}o=vec4(c+g*.085,1);}`;
const PUNTOS_V = `#version 300 es
layout(location=0)in vec3 p;layout(location=1)in vec4 c;layout(location=2)in vec3 k;uniform vec2 tam;out vec4 vc;out vec3 vk;void main(){gl_Position=vec4(p.xy/tam*2.-1.,0,1);gl_PointSize=p.z;vc=c;vk=k;}`;
// k.x: 0 destello · 1 planeta · 2 cristal (hallazgo). k.y: semilla. k.z: actividad.
const PUNTOS_F = `#version 300 es
precision highp float;in vec4 vc;in vec3 vk;uniform float t;out vec4 o;
float h(vec2 p){return fract(sin(dot(p,vec2(41.3,289.1)))*43758.5);}float ru(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
void main(){vec2 u=gl_PointCoord*2.-1.;u.y=-u.y;float d=length(u);if(d>1.)discard;
 if(vk.x<.5){float g=pow(1.-d,2.6);o=vec4(vc.rgb*g*vc.a,0);return;}
 float R=vk.x<1.5?.46:.4;vec3 c=vec3(0);float al=0.;
 if(vk.x<1.5){float e=fwidth(d);if(d<R+e){float z=sqrt(max(0.,1.-d*d/(R*R)));vec3 n=vec3(u/R,z);float lat=n.y*1.0+n.x*.22,lon=n.x*1.4+t*.05+vk.y*9.;
   float b=ru(vec2(lon*1.6,lat*5.+ru(vec2(lon*2.2,lat*3.))*1.6+vk.y*7.));float lz=max(0.,dot(n,normalize(vec3(-.55,.5,.62))));
   c=vc.rgb*(.28+.95*b)*(.1+1.15*lz)+vec3(1.,.94,.86)*pow(lz,14.)*.22+vc.rgb*pow(1.-z,3.)*(.7+vk.z*.9);al=smoothstep(R+e,R-e,d);}
  float at=exp(-max(0.,d-R)*9.)*smoothstep(1.,.6,d);c+=vc.rgb*at*(1.-al)*(.22+.5*vk.z);
  if(vk.z>.5){float an=atan(u.y,u.x),r=abs(d-.7);c+=vc.rgb*smoothstep(.022,.0,r)*(.25+1.3*pow(.5+.5*cos(an*2.-t*3.),6.));}
  o=vec4(c*vc.a,al*vc.a);return;}
 float q=abs(u.x)*1.25+abs(u.y)*.92,e=fwidth(q);float f=u.x>0.?.62:1.;f*=u.y>0.?1.:.72;al=smoothstep(R+e,R-e,q);
 c=vc.rgb*f*al+vc.rgb*pow(1.-d,3.)*(.35+.65*vk.z*(.7+.3*sin(t*3.+vk.y*20.)))*(1.-al);o=vec4(c*vc.a,al*vc.a);}`;
let pr = null, fbo, tex, mat = {}, calidad = 0.6, W = 0, H = 0, dpr = 1, S = 50, cx = 0, cy = 0, xi = 0, xd = 0;
function programa(v, f) { const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); } gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p)); return new Proxy({ p }, { get: (o, k) => (k === 'p' ? o.p : (o[k] ??= gl.getUniformLocation(p, k))) }); }
const RADIO2 = '196.', TOPE = 1600, buf = new Float32Array(TOPE * 10);
let vaoQ, vaoP, vbo;
function iniciar() {
  const a = AGUJERO.replaceAll('R2_', RADIO2).replace('PASOS', '110');
  pr = { a: programa(CUADRO, a), c: programa(CUADRO, COPIA), s: programa(PUNTOS_V, PUNTOS_F) };
  vaoQ = gl.createVertexArray(); gl.bindVertexArray(vaoQ); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindAttribLocation(pr.a.p, 0, 'p');
  vaoP = gl.createVertexArray(); gl.bindVertexArray(vaoP); vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, buf.byteLength, gl.DYNAMIC_DRAW);
  [[0, 3, 0], [1, 4, 12], [2, 3, 28]].forEach(([i, n, o]) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 40, o); });
  fbo = gl.createFramebuffer(); tex = gl.createTexture(); W = 0;
}
function medir() {
  const w = innerWidth, h = innerHeight; dpr = Math.min(devicePixelRatio || 1, 1.5);
  const cw = Math.round(w * dpr), ch = Math.round(h * dpr), fw = Math.max(2, Math.round(cw * calidad)), fh = Math.max(2, Math.round(ch * calidad));
  if (cw !== W || ch !== H || mat.w !== fw || mat.h !== fh) {
    W = cw; H = ch; $('cielo').width = W; $('cielo').height = H; mat = { w: fw, h: fh };
    gl.bindTexture(gl.TEXTURE_2D, tex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, fw, fh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  }
  // La escena se centra en el hueco que dejan los paneles.
  const escena = document.body.classList.contains('escena');
  const ancho = (id) => (escena || !$(id).childElementCount || getComputedStyle($(id)).display === 'none' ? 0 : $(id).offsetWidth + 18);
  const iz = ancho('izq'), de = ancho('der'), ab = escena ? 0 : $('linea').offsetHeight + 16, ar = 80;
  xi = iz + 4; xd = w - de - 4; cx = iz + (w - iz - de) / 2; cy = ar + (h - ar - ab) / 2;
  S = Math.min((w - iz - de) / 2 / 15.6, (h - ar - ab) / 2 / 9.4);
}
let grupos = [], agujeros = [];
function preparar() {
  const padres = D.agentes.filter((a) => !a.n), hijos = (m) => D.agentes.filter((a) => a.modelo === m && a.n).sort((a, b) => (b.desde ? 1 : 0) - (a.desde ? 1 : 0) || a.n - b.n);
  if (D.auditoria) {
    const aud = padres.filter((a) => a.modelo !== 'claude'), n = Math.min(2, aud.length);
    agujeros = aud.slice(0, 2).map((a, i) => ({ a, p: [n === 1 ? 0 : i ? 7 : -7, -1.4, 0], m: 0.78 + Math.min(12, hijos(a.modelo).length) * 0.022, tin: rgb(COLOR[a.familia]), giro: i ? -0.2 : 0.2 }));
    grupos = [...agujeros.map((g) => ({ ...g, hoyo: true, lunas: hijos(g.a.modelo) })), ...padres.filter((a) => a.modelo === 'claude').map((a) => ({ a, p: [0, 7.2, 0], lunas: [] }))];
  } else {
    agujeros = [{ p: [0, 0, 0], m: 1, tin: [1, 0.68, 0.34], giro: 0.16 }];
    const n = padres.length;
    grupos = padres.map((a, i) => { const g = Math.PI * (0.5 + 2 * (i + (n % 2 ? 0 : 0.5)) / Math.max(1, n)); return { a, g, lunas: hijos(a.modelo) }; });
  }
  rotular();
}
// Un modelo que solo trabaja con sus instancias no está "listo": se dice cuántas siguen.
const lotes = (g) => { const v = g.lunas.filter((l) => l.desde).length; return v && !g.a.desde ? `${v} ${v === 1 ? 'instancia activa' : 'instancias activas'}` : ''; };
let rot = new Map();
function rotular() {
  const vistos = new Set();
  for (const g of grupos) for (const [a, chico] of [[g.a, false], ...g.lunas.slice(0, 12).map((l) => [l, true])]) {
    vistos.add(a.id);
    let r = rot.get(a.id);
    if (!r) { const b = nuevo('button', { onclick: () => abrir(a.id), tabIndex: -1 }, nuevo('b'), chico ? null : nuevo('span')); r = nuevo('div', { clase: 'r' + (chico ? ' chico' : '') }, b); $('rotulos').append(r); rot.set(a.id, r); r.ancho = 0; }
    r.classList.toggle('vivo', !!a.desde || (a.gravedad && !a.veredicto)); r.style.setProperty('--e', tonoEstado(a));
    r.querySelector('b').textContent = a.nombre + (!chico && g.lunas.length > 12 ? ` +${g.lunas.length - 12}` : '');
    if (!chico) r.querySelector('span').textContent = g.hoyo ? `${g.lunas.length} ${g.lunas.length === 1 ? 'hallazgo' : 'hallazgos'}${a.desde ? ' · ' + situacion(a) : ''}` : lotes(g) || situacion(a);
  }
  for (const [id, r] of rot) if (!vistos.has(id)) { r.remove(); rot.delete(id); }
}
const DIST = 27;
let cam = {};
function camara(t) {
  const az = Math.sin(t * 0.045) * 0.16, el = 0.2 + Math.sin(t * 0.031) * 0.035, ce = Math.cos(el);
  const ro = [DIST * Math.sin(az) * ce, DIST * Math.sin(el), DIST * Math.cos(az) * ce], f = ro.map((x) => -x / DIST), dx = [Math.cos(az), 0, -Math.sin(az)];
  cam = { ro, f, dx, dy: [dx[1] * f[2] - dx[2] * f[1], dx[2] * f[0] - dx[0] * f[2], dx[0] * f[1] - dx[1] * f[0]] };
  cam.dy = cam.dy.map((x) => x * (cam.dy[1] < 0 ? -1 : 1));
}
function ver(p) { const v = [0, 1, 2].map((i) => p[i] - cam.ro[i]), pt = (a) => a[0] * v[0] + a[1] * v[1] + a[2] * v[2], z = pt(cam.f), k = S * DIST / z; return [cx + pt(cam.dx) * k, cy - pt(cam.dy) * k, k]; }
let np = 0;
function punto(x, y, tam, c, a, tipo = 0, sem = 0, act = 0) { if (np >= TOPE) return; buf.set([x * dpr, H - y * dpr, Math.max(1, tam * dpr), c[0], c[1], c[2], a, tipo, sem, act], np++ * 10); }
const azar = Array.from({ length: 256 }, (_, i) => { const x = Math.sin(i * 127.1) * 43758.5; return x - Math.floor(x); });
function colocar(r, x, y) { r.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; }
function astros(t) {
  np = 0; const planetas = [];
  const nucleo = D.auditoria ? null : [0, 0, 0];
  for (const g of grupos) {
    const c = rgb(COLOR[g.a.familia]), activo = !!g.a.desde || g.lunas.some((l) => l.desde);
    const mece = Math.sin(t * 0.06 + (g.g || 0)) * 0.05;
    g.w = g.p || [Math.cos(g.g + mece) * 12.4, Math.sin(g.g + mece) * 6.1, Math.sin(g.g + mece) * -4.4];
    const [x, y, k] = ver(g.w), tam = g.hoyo ? 0 : (g.a.modelo === 'claude' ? 1.18 : 0.92) * k * 2 / 0.46;
    // Flujo de datos entre el modelo y el núcleo del proyecto.
    if (nucleo || g.a.modelo !== 'claude') {
      const hacia = nucleo || grupos.find((q) => q.a.modelo === 'claude')?.w;
      if (hacia) for (let i = 0; i < (activo ? 46 : 16); i++) {
        let u = (i / (activo ? 46 : 16) + t * (activo ? 0.13 : 0.012)) % 1; if (!nucleo) u = u * 0.86 + 0.14;
        const fin = nucleo ? 0.80 : 1, s = u * fin, arco = Math.sin(s * Math.PI) * 1.6, tw = nucleo ? s * s * 1.5 : 0, q = g.w.map((v, j) => v + (hacia[j] - v) * s);
        const [px, py] = ver([q[0] * Math.cos(tw) - q[2] * Math.sin(tw), q[1] + arco * 0.4, q[0] * Math.sin(tw) + q[2] * Math.cos(tw)]);
        punto(px, py, activo ? 5 + azar[i] * 6 : 3, c, Math.sin(u * Math.PI) * (activo ? 0.9 : 0.28));
      }
    }
    if (!g.hoyo) planetas.push([x, y, tam, c, g.a.estado === 'espera' || g.a.estado === 'cola' ? 0.62 : 1, 1, azar[g.a.modelo.length * 7 + g.a.modelo.charCodeAt(0)], activo ? 1 : 0]);
    const rP = g.hoyo ? 0 : tam * 0.23, rL = rot.get(g.a.id);
    const vis = g.lunas.slice(0, 12), an = g.hoyo ? 5.5 : 2.35;
    vis.forEach((l, j) => {
      const fuera = j >= 6, m = fuera ? vis.length - 6 : Math.min(6, vis.length), ang = (fuera ? j - 6 : j) * 2 * Math.PI / m + (fuera ? -1 : 1) * t * 0.08 + (fuera ? 0.4 : 0) + 0.6, r = an * (fuera ? 1.36 : 1);
      const lx = x + Math.cos(ang) * r * k, ly = y + Math.sin(ang) * r * k * (g.hoyo ? 0.72 : 0.66) + (!g.hoyo && Math.sin(ang) > 0 ? Math.min(1, Math.sin(ang) * 1.8) * 48 : 0), lc = rgb(color(l));
      const fallo = l.estado === 'error', cl = fallo ? rgb('#ff6b78') : lc, ap = l.veredicto === 'descartado' ? 0.4 : l.estado === 'cola' ? 0.5 : 1;
      if (l.gravedad) planetas.push([lx, ly, k * 2.1, cl, ap, 2, azar[l.n % 256], !l.veredicto && /crítica|alta/.test(l.gravedad) ? 1 : 0.2]);
      else planetas.push([lx, ly, 0.36 * k * 2 / 0.46, cl, ap, 1, azar[(l.n * 31) % 256], l.desde ? 1 : 0]);
      if (l.desde) for (let i = 0; i < 8; i++) { const u = (i / 8 + t * 0.5) % 1; punto(lx + (x - lx) * u, ly + (y - ly) * u, 4, cl, Math.sin(u * Math.PI) * 0.7); }
      const e = rot.get(l.id); if (e) { if (!e.ancho) e.ancho = e.offsetWidth; const cs = Math.cos(ang); colocar(e, Math.max(xi, Math.min(xd - e.ancho, cs > 0.3 ? lx + 0.5 * k : cs < -0.3 ? lx - 0.5 * k - e.ancho : lx - e.ancho / 2)), Math.abs(cs) > 0.3 ? ly - 12 : ly + (Math.sin(ang) > 0 ? 0.45 * k : -0.45 * k - 22)); }
    });
    if (rL) { const an2 = rL.offsetWidth; colocar(rL, x - an2 / 2, g.hoyo ? y + 4.35 * k * (vis.length > 6 ? 1.25 : 1.05) : y + rP + 3); }
  }
  for (const q of planetas) punto(...q);
}
function dibujar(t) {
  if (!D || !pr) return;
  medir(); camara(t); astros(t);
  const vivos = D.agentes.filter((a) => a.desde).length, u = pr.a;
  gl.disable(gl.BLEND); gl.bindVertexArray(vaoQ); gl.useProgram(u.p); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, mat.w, mat.h);
  const q = mat.w / W;
  gl.uniform2f(u.centro, cx * dpr * q, mat.h - cy * dpr * q); gl.uniform1f(u.esc, S * DIST * dpr * q); gl.uniform1f(u.t, t); gl.uniform1f(u.fuerza, 0.72 + Math.min(4, vivos) * 0.1); gl.uniform1f(u.ext, D.auditoria ? 5.2 : 8.4);
  gl.uniform3fv(u.ro, cam.ro); gl.uniform3fv(u.dx, cam.dx); gl.uniform3fv(u.dy, cam.dy); gl.uniform3fv(u.dz, cam.f); gl.uniform1i(u.n, agujeros.length);
  if (agujeros.length) { const dos = [agujeros[0], agujeros[1] || agujeros[0]]; gl.uniform4fv(u.masa, dos.flatMap((g) => [...g.p, g.m])); gl.uniform3fv(u.tinte, dos.flatMap((g) => g.tin)); gl.uniform1fv(u.giro, dos.map((g) => g.giro)); gl.uniform1fv(u.vel, dos.map((g) => (g.a ? (g.a.desde ? 1 : 0.35) : vivos ? 0.8 : 0.35))); }
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.useProgram(pr.c.p); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform2f(pr.c.tam, W, H); gl.drawArrays(gl.TRIANGLES, 0, 3);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.useProgram(pr.s.p); gl.uniform2f(pr.s.tam, W, H); gl.uniform1f(pr.s.t, t); gl.bindVertexArray(vaoP); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf, 0, np * 10); gl.drawArrays(gl.POINTS, 0, np);
}
/* Presupuesto: 30 cuadros por segundo con tareas activas, 15 en reposo, 8 si la ventana no está al frente o en ahorro.
   Minimizada u oculta no dibuja. Si la tarjeta tarda, baja la resolución de la escena. */
let ultimo = 0, lentos = 0, holgados = 0, ahorro = false, T0 = performance.now();
const medidor = { cuadros: 0, calidad: () => calidad };
function cuadros() { if (quieto.matches) return 0; if (ahorro || !document.hasFocus()) return 8; return D?.agentes.some((a) => a.desde) ? 30 : 15; }
let sync = null, tSync = 0;
function bucle(ahora) {
  requestAnimationFrame(bucle);
  const fps = cuadros(); if (!fps || document.hidden || ahora - ultimo < 1000 / fps - 4) return;
  ultimo = ahora;
  if (sync) { // ¿cuánto tardó la tarjeta en terminar el cuadro anterior?
    const listo = gl.clientWaitSync(sync, 0, 0), ms = performance.now() - tSync;
    if (listo === gl.TIMEOUT_EXPIRED) { if (++lentos > 4 && calidad > 0.3) { calidad = Math.max(0.3, calidad - 0.1); lentos = 0; holgados = 0; } if (ms < 400) return; }
    else { lentos = Math.max(0, lentos - 0.25); if (fps === 30 && ++holgados > 900 && calidad < 0.6) { calidad += 0.05; holgados = 0; } }
    gl.deleteSync(sync); sync = null;
  }
  dibujar((ahora - T0) / 1000); medidor.cuadros++;
  sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush(); tSync = performance.now();
}
window.__orbita = medidor;
const fijo = () => { if (quieto.matches) dibujar(20); };
if (gl) {
  try { iniciar(); requestAnimationFrame(bucle); } catch (e) { console.error(e); pr = null; }
  $('cielo').addEventListener('webglcontextlost', (e) => { e.preventDefault(); pr = null; });
  $('cielo').addEventListener('webglcontextrestored', () => { sync = null; iniciar(); });
}
addEventListener('resize', fijo); quieto.addEventListener('change', fijo);
function alternar(id, f) { const b = $(id); b.onclick = () => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', v); f(v); fijo(); }; }
alternar('cine', (v) => document.body.classList.toggle('escena', v)); alternar('ahorro', (v) => { ahorro = v; calidad = v ? 0.35 : 0.6; });
addEventListener('keydown', (e) => { if (e.ctrlKey || e.metaKey || e.altKey || $('ficha').open) return; if (e.key === 'c') $('cine').click(); if (e.key === 'a') $('ahorro').click(); });
const flujo = new EventSource('/api/flujo');
flujo.onmessage = (e) => { $('corte').hidden = true; D = JSON.parse(e.data); pintar(); fijo(); };
flujo.onerror = () => { $('corte').hidden = false; };
setInterval(() => { // los cronómetros avanzan sin pedir datos
  if (!D || document.hidden) return;
  for (const a of D.agentes) if (a.desde) { const s = $('equipo').querySelector(`[data-id="${a.id}"] span`); if (s) s.textContent = situacion(a); }
  rotular(); if (D.agentes.some((a) => a.desde) && Date.now() % 5000 < 1000) tiempo();
}, 1000);
