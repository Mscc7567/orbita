[CmdletBinding()]
param(
    [Parameter(Mandatory=$true)][string]$Carpeta,
    [string]$Agentes = 'claude,codex,neon,luna,hydrogen',
    [switch]$InicioDesdePanel
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -ReferencedAssemblies System.Windows.Forms, System.Drawing -WarningAction SilentlyContinue -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Linq;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

namespace Orbita {
    internal sealed class Registro {
        private static readonly Regex Marca = new Regex(
            @"^(?:▶ (?<hora>\d{2}:\d{2}:\d{2}) empieza:|■ (?<hora>\d{2}:\d{2}:\d{2}) (?<fin>terminó bien|terminó con código|no arrancó)|\[(?<hora>\d{2}:\d{2}:\d{2})\])");
        private static readonly Regex Ansi = new Regex("\x1b\\[[0-?]*[ -/]*[@-~]");
        private readonly string ruta;
        private readonly Decoder decoder = Encoding.UTF8.GetDecoder();
        private readonly Queue<string> salida = new Queue<string>();
        private readonly Queue<string> marcas = new Queue<string>();
        private readonly Queue<string> recientes = new Queue<string>();
        private long posicion;
        private int activos;
        private int fallos;
        private string incompleta = "";
        private string encargo;
        private bool descartarResto;
        public string Ultima { get; private set; }
        public string Tarea { get; private set; }
        public DateTime? Inicio { get; private set; }
        public string Tiempo {
            get {
                if (!Activo || !Inicio.HasValue) return "";
                var lapso = DateTime.Now - Inicio.Value;
                if (lapso < TimeSpan.Zero) return "00:00";
                return ((int)lapso.TotalMinutes).ToString("00") + ":" + lapso.Seconds.ToString("00");
            }
        }
        public string[] Actividad() {
            var lineas = recientes.ToArray();
            if (String.IsNullOrWhiteSpace(incompleta)) return lineas;
            return lineas.Concat(new[]{Ansi.Replace(incompleta, "").Trim()}).Reverse().Take(3).Reverse().ToArray();
        }
        public string Estado {
            get {
                if (activos > 0) return activos == 1 ? "En curso" : activos + " en curso";
                if (fallos > 0) return "Con error";
                if (Ultima != null && Ultima.StartsWith("■ ")) return "Completado";
                return Ultima == null || Ultima.Contains("] En cola · ") ? "En espera" : "Con actividad";
            }
        }
        public bool Activo { get { return activos > 0; } }
        public Color ColorEstado {
            get {
                if (Activo) return Color.FromArgb(101,227,188);
                if (fallos > 0) return Color.FromArgb(255,135,146);
                if (Estado == "Completado") return Color.FromArgb(193,168,255);
                if (Estado == "Con actividad") return Color.FromArgb(113,184,255);
                return Color.FromArgb(255,193,129);
            }
        }
        public Registro(string ruta) { this.ruta = ruta; }
        public string Texto(bool soloHitos) {
            var lineas = soloHitos ? marcas : salida;
            if (lineas.Count == 0 && incompleta.Length == 0) return "Esperando actividad del agente…";
            var texto = String.Join(Environment.NewLine,lineas);
            if (!soloHitos && incompleta.Length != 0) texto += Environment.NewLine + Ansi.Replace(incompleta,"");
            return texto;
        }
        private void Linea(string linea) {
            linea = Ansi.Replace(linea.TrimEnd('\r'),"");
            var match = Marca.Match(linea);
            salida.Enqueue(linea);
            if (salida.Count > 260) salida.Dequeue();
            if (!match.Success) {
                if (!String.IsNullOrWhiteSpace(linea)) {
                    var breve = linea.Trim();
                    recientes.Enqueue(breve.Length > 190 ? breve.Substring(0,189) + "…" : breve);
                    if (recientes.Count > 3) recientes.Dequeue();
                }
                return;
            }
            if (linea.StartsWith("▶ ")) {
                if (activos == 0) {
                    fallos = 0;
                    recientes.Clear();
                    TimeSpan hora;
                    if (TimeSpan.TryParse(match.Groups["hora"].Value,out hora)) {
                        var ahora = DateTime.Now;
                        var comienzo = ahora.Date + hora;
                        Inicio = comienzo > ahora.AddSeconds(1) ? comienzo.AddDays(-1) : comienzo;
                    }
                }
                Tarea = encargo ?? linea.Substring(match.Length).Trim();
                encargo = null;
                activos++;
            } else if (linea.StartsWith("■ ")) {
                activos = Math.Max(0,activos - 1);
                if (match.Groups["fin"].Value != "terminó bien") fallos++;
            } else {
                Tarea = linea.Substring(match.Length).Trim();
                if (Tarea.StartsWith("Encargo · ",StringComparison.Ordinal))
                    encargo = Tarea.Substring("Encargo · ".Length);
            }
            Ultima = linea;
            marcas.Enqueue(linea);
            if (marcas.Count > 100) marcas.Dequeue();
        }
        private void Reiniciar() {
            posicion = 0;
            activos = 0;
            fallos = 0;
            Ultima = null;
            Tarea = null;
            Inicio = null;
            incompleta = "";
            encargo = null;
            descartarResto = false;
            decoder.Reset();
            salida.Clear();
            marcas.Clear();
            recientes.Clear();
        }
        public bool Actualizar() {
            try {
                using (var archivo = new FileStream(ruta, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete)) {
                    bool truncado = archivo.Length < posicion;
                    if (truncado) Reiniciar();
                    if (archivo.Length == posicion) return truncado;
                    archivo.Position = posicion;
                    var bytes = new byte[(int)Math.Min(archivo.Length - posicion,131072)];
                    int n = archivo.Read(bytes,0,bytes.Length);
                    if (n == 0) return truncado;
                    posicion += n;
                    var chars = new char[Encoding.UTF8.GetMaxCharCount(n)];
                    int longitud = decoder.GetChars(bytes,0,n,chars,0,false);
                    var texto = incompleta + new string(chars,0,longitud);
                    var lineas = texto.Split('\n');
                    for (int i = 0; i < lineas.Length - 1; i++) {
                        if (!descartarResto) Linea(lineas[i]);
                        descartarResto = false;
                    }
                    incompleta = lineas[lineas.Length - 1];
                    if (incompleta.Length > 8192) {
                        if (!descartarResto) Linea(incompleta.Substring(0,8192) + " …");
                        incompleta = "";
                        descartarResto = true;
                    }
                    return true;
                }
            } catch (IOException) {
                return false;
            } catch (UnauthorizedAccessException) {
                return false;
            }
        }
    }

    internal sealed class Agente {
        public string Id, Nombre, Rol, Modelo;
        public Color Color;
        public Registro Registro;
        public readonly List<Agente> Lotes = new List<Agente>();
        public bool Activo { get { return Registro.Activo || Lotes.Any(lote => lote.Registro.Activo); } }
        public Color ColorEstado { get { return Activo ? Color.FromArgb(101,227,188) : Registro.ColorEstado; } }
    }

    internal sealed class Galaxia : Panel {
        private sealed class Estrella {
            public float X, Y, Tamano;
            public Color Color;
        }
        private readonly List<Agente> agentes;
        private readonly List<Button> nodos = new List<Button>();
        private readonly List<PointF> centros = new List<PointF>();
        private readonly List<Estrella> estrellas = new List<Estrella>();
        private readonly Dictionary<Agente,PointF> satelites = new Dictionary<Agente,PointF>();
        private readonly Timer pulso;
        private Bitmap fondo;
        private int seleccionado;
        public event Action<Agente> Seleccion;
        public Galaxia(List<Agente> agentes) {
            this.agentes = agentes;
            BackColor = Color.FromArgb(8,10,22);
            DoubleBuffered = true;
            pulso=new Timer { Interval=85 };
            pulso.Tick += (s,e)=>Invalidate();
            var azar = new Random(8113);
            for (int i = 0; i < 4000; i++) {
                var distancia = Math.Pow(azar.NextDouble(),1.05);
                var ruido = (azar.NextDouble() + azar.NextDouble() + azar.NextDouble() - 1.5) * (.21 + distancia * .52);
                var angulo = i % 4 * Math.PI / 2 + distancia * 5.4 + ruido;
                var color = i % 3 == 0 ? Color.FromArgb(171,129,255) : i % 3 == 1 ? Color.FromArgb(117,161,255) : Color.FromArgb(233,219,255);
                var x = Math.Cos(angulo)*distancia;
                var y = Math.Sin(angulo)*distancia*.58;
                estrellas.Add(new Estrella {
                    X=(float)(x*.97+y*.24), Y=(float)(y*.97-x*.24),
                    Tamano=(float)(.5+azar.NextDouble()*1.16),
                    Color=Color.FromArgb((int)((57+azar.NextDouble()*146)*(1-distancia*.48)),color)
                });
            }
            for (int i = 0; i < agentes.Count; i++) {
                int indice = i;
                var agente = agentes[i];
                var boton = new Button {
                    Text=agente.Nombre, FlatStyle=FlatStyle.Flat, AutoEllipsis=true,
                    ForeColor=Color.FromArgb(241,239,253), BackColor=Color.FromArgb(19,22,42),
                    Size=new Size(100,27), Cursor=Cursors.Hand, AccessibleName=agente.Nombre,
                    Font=new Font("Segoe UI",9F,FontStyle.Bold)
                };
                boton.FlatAppearance.BorderSize = 1;
                boton.FlatAppearance.BorderColor = Color.FromArgb(67,66,101);
                boton.Click += (s,e) => { if (Seleccion != null) Seleccion(agentes[indice]); };
                nodos.Add(boton);
                centros.Add(PointF.Empty);
                Controls.Add(boton);
            }
            Resize += (s,e) => Organizar();
        }
        public void Elegir(int indice) {
            seleccionado = indice;
            for (int i=0;i<nodos.Count;i++)
                nodos[i].FlatAppearance.BorderColor = i == indice ? agentes[i].Color : Color.FromArgb(67,66,101);
            Refrescar();
        }
        public void Refrescar() {
            for (int i=0;i<nodos.Count;i++)
                nodos[i].AccessibleDescription = agentes[i].Rol + ". " + agentes[i].Registro.Estado;
            pulso.Enabled=SystemInformation.IsMenuAnimationEnabled && agentes.Any(a=>a.Activo);
            Invalidate();
        }
        protected override void OnMouseClick(MouseEventArgs e) {
            base.OnMouseClick(e);
            if (e.Button != MouseButtons.Left) return;
            for (int i=0;i<centros.Count;i++) {
                var punto = centros[i];
                var radio = agentes[i].Id == "claude" ? 30 : 21;
                var dx = e.X-punto.X;
                var dy = e.Y-punto.Y;
                if (dx*dx+dy*dy > radio*radio) continue;
                if (Seleccion != null) Seleccion(agentes[i]);
                return;
            }
            foreach (var satelite in satelites) {
                var dx=e.X-satelite.Value.X;
                var dy=e.Y-satelite.Value.Y;
                if (dx*dx+dy*dy > 90) continue;
                if (Seleccion != null) Seleccion(satelite.Key);
                return;
            }
        }
        private void Organizar() {
            if (Width < 10 || Height < 10) return;
            float mx = Width*.5f, my = Height*.47f;
            float rx = Width*.34f, ry = Height*.32f;
            bool coordinado = agentes[0].Id == "claude";
            int exteriores = agentes.Count - (coordinado ? 1 : 0);
            int outer = 0;
            for (int i=0;i<agentes.Count;i++) {
                float x = mx, y = my;
                if (i != 0 || !coordinado) {
                    double a = exteriores <= 2 ? (outer == 0 ? 2.63 : .51) : Math.PI * (2.0*outer/exteriores - .80);
                    x += (float)Math.Cos(a) * rx;
                    y += (float)Math.Sin(a) * ry;
                    outer++;
                }
                centros[i] = new PointF(x,y);
                nodos[i].Location = new Point((int)x - nodos[i].Width/2, (int)y+22);
            }
            if (fondo != null) fondo.Dispose();
            fondo = new Bitmap(Width,Height);
            using (var g = Graphics.FromImage(fondo)) {
                g.Clear(BackColor);
                g.SmoothingMode = SmoothingMode.AntiAlias;
                float r = Math.Min(Width*.49f, Height*.92f);
                Brillo(g,mx,my,r,Color.FromArgb(89,98,64,161));
                Brillo(g,mx-r*.44f,my+r*.15f,r*.61f,Color.FromArgb(99,40,101,175));
                Brillo(g,mx+r*.44f,my-r*.14f,r*.60f,Color.FromArgb(96,153,84,151));
                Brillo(g,mx+r*.14f,my+r*.14f,r*.53f,Color.FromArgb(62,145,83,78));
                for (int i=1;i<=5;i++) {
                    float orbit = r * (.16f + i*.15f);
                    var transform = g.Save();
                    g.TranslateTransform(mx,my);
                    g.RotateTransform(-14);
                    using (var pen = new Pen(Color.FromArgb(i == 4 ? 86 : 48,163,153,225))) {
                        if (i != 4) pen.DashStyle = DashStyle.Dot;
                        g.DrawEllipse(pen,-orbit,-orbit*.51f,orbit*2,orbit*1.02f);
                    }
                    g.Restore(transform);
                }
                var azar = new Random(191);
                for (int i=0;i<190;i++) {
                    using (var b = new SolidBrush(Color.FromArgb(24+azar.Next(65),187,197,247)))
                        g.FillEllipse(b,azar.Next(Width),azar.Next(Height),1.2f,1.2f);
                }
                foreach (var estrella in estrellas) {
                    using (var b = new SolidBrush(estrella.Color))
                        g.FillEllipse(b,mx+estrella.X*r,my+estrella.Y*r,estrella.Tamano,estrella.Tamano);
                }
                var malla=estrellas.Where((p,i)=>i%13==0).Take(290).ToArray();
                using (var fibra=new Pen(Color.FromArgb(39,173,157,229),.7f))
                using (var pulso=new SolidBrush(Color.FromArgb(144,221,198,255))) {
                    for (int i=0;i<malla.Length;i++) {
                        var origen=malla[i];
                        int unidos=0;
                        for (int j=i+1;j<malla.Length && unidos<3;j++) {
                            var destino=malla[j];
                            var dx=origen.X-destino.X;
                            var dy=origen.Y-destino.Y;
                            var distancia=dx*dx+dy*dy;
                            if (distancia<.0042f || distancia>.018f) continue;
                            g.DrawLine(fibra,mx+origen.X*r,my+origen.Y*r,mx+destino.X*r,my+destino.Y*r);
                            unidos++;
                        }
                        if (unidos>1) g.FillEllipse(pulso,mx+origen.X*r,my+origen.Y*r,2.2f,2.2f);
                    }
                }
            }
            Invalidate();
        }
        private static void Brillo(Graphics g,float x,float y,float r,Color color) {
            using (var ruta = new GraphicsPath()) {
                ruta.AddEllipse(x-r,y-r,r*2,r*2);
                using (var b = new PathGradientBrush(ruta)) {
                    b.CenterColor=color;
                    b.SurroundColors=new[]{Color.FromArgb(0,color)};
                    g.FillPath(b,ruta);
                }
            }
        }
        protected override void OnPaint(PaintEventArgs e) {
            base.OnPaint(e);
            if (fondo == null) return;
            var g = e.Graphics;
            float fase = ((uint)Environment.TickCount % 2600) / 2600f;
            g.DrawImageUnscaled(fondo,0,0);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            satelites.Clear();
            if (agentes[0].Id == "claude") {
                var inicio = centros[0];
                for (int i = 1; i < agentes.Count; i++) {
                    var fin = centros[i];
                    bool activo = agentes[i].Activo;
                    var control1=new PointF(inicio.X+(fin.X-inicio.X)*.38f,inicio.Y-30);
                    var control2=new PointF(inicio.X+(fin.X-inicio.X)*.7f,fin.Y-24);
                    using (var p = new Pen(Color.FromArgb(activo ? 181 : 72,agentes[i].Color),activo ? 1.6f : 1f)) {
                        if (!activo && agentes[i].Registro.Ultima == null) p.DashStyle = DashStyle.Dot;
                        g.DrawBezier(p,inicio,control1,control2,fin);
                    }
                    if (activo && pulso.Enabled) {
                        float t=(fase+i*.17f)%1f, u=1-t;
                        var punto=new PointF(
                            u*u*u*inicio.X+3*t*u*u*control1.X+3*t*t*u*control2.X+t*t*t*fin.X,
                            u*u*u*inicio.Y+3*t*u*u*control1.Y+3*t*t*u*control2.Y+t*t*t*fin.Y);
                        Brillo(g,punto.X,punto.Y,13,Color.FromArgb(173,agentes[i].Color));
                        using (var b=new SolidBrush(agentes[i].Color)) g.FillEllipse(b,punto.X-2,punto.Y-2,4,4);
                    }
                }
            }
            for (int i = 0; i < agentes.Count; i++) {
                var a = agentes[i];
                var p = centros[i];
                var visibles = a.Lotes.OrderByDescending(lote=>lote.Registro.Activo)
                    .ThenByDescending(lote=>a.Lotes.IndexOf(lote)).Take(10).ToArray();
                double direccion=Math.Atan2(p.Y-Height*.47,p.X-Width*.5);
                for (int j=0;j<visibles.Length;j++) {
                    var lote=visibles[j];
                    double angulo=direccion+(j%5-2)*.50;
                    int distancia=(j<5 ? 45 : 65);
                    var sat=new PointF(Math.Max(12,Math.Min(Width-12,p.X+(float)Math.Cos(angulo)*distancia)),
                        Math.Max(12,Math.Min(Height-12,p.Y+(float)Math.Sin(angulo)*distancia)));
                    satelites[lote]=sat;
                    using (var fibra=new Pen(Color.FromArgb(lote.Registro.Activo?212:111,a.Color)))
                        g.DrawLine(fibra,p,sat);
                    Brillo(g,sat.X,sat.Y,14,Color.FromArgb(lote.Registro.Activo?173:83,a.Color));
                    using (var punto=new SolidBrush(lote.Registro.ColorEstado))
                        g.FillEllipse(punto,sat.X-3.3f,sat.Y-3.3f,6.6f,6.6f);
                }
                float r = a.Id == "claude" ? 25 : 16;
                Brillo(g,p.X,p.Y,r*2.8f,Color.FromArgb(a.Activo ? 176 : 107,a.Color));
                using (var baseNodo = new SolidBrush(Color.FromArgb(22,22,41)))
                    g.FillEllipse(baseNodo,p.X-r,p.Y-r,r*2,r*2);
                using (var borde = new Pen(a.Color,1.3f)) {
                    g.DrawEllipse(borde,p.X-r,p.Y-r,r*2,r*2);
                    if (i == seleccionado) g.DrawEllipse(borde,p.X-r-5,p.Y-r-5,r*2+10,r*2+10);
                }
                using (var color = new SolidBrush(a.Color)) {
                    var diamante = new[]{new PointF(p.X,p.Y-r*.56f),new PointF(p.X+r*.45f,p.Y),
                        new PointF(p.X,p.Y+r*.56f),new PointF(p.X-r*.45f,p.Y)};
                    g.FillPolygon(color,diamante);
                }
                using (var status = new SolidBrush(a.ColorEstado))
                    g.FillEllipse(status,p.X+r*.68f,p.Y-r*.9f,8,8);
            }
        }
        protected override void Dispose(bool disposing) {
            if (disposing) {
                pulso.Dispose();
                if (fondo != null) fondo.Dispose();
            }
            base.Dispose(disposing);
        }
    }

    internal sealed class TarjetaActividad : TableLayoutPanel {
        private readonly Agente agente;
        private readonly Button titulo;
        private readonly Label estado, tarea;
        private readonly Label[] ultimas=new Label[3];
        public TarjetaActividad(Agente agente, Action<Agente> seleccionar) {
            this.agente=agente;
            Height=122;
            Margin=new Padding(0,0,8,8);
            Padding=new Padding(7,4,7,5);
            BackColor=Color.FromArgb(22,26,43);
            ColumnCount=1;
            RowCount=6;
            ColumnStyles.Add(new ColumnStyle(SizeType.Percent,100));
            RowStyles.Add(new RowStyle(SizeType.Absolute,24));
            RowStyles.Add(new RowStyle(SizeType.Absolute,18));
            RowStyles.Add(new RowStyle(SizeType.Absolute,23));
            for (int i=0;i<ultimas.Length;i++) RowStyles.Add(new RowStyle(SizeType.Percent,100f/ultimas.Length));
            titulo=new Button {
                Text="›  "+agente.Nombre, Dock=DockStyle.Fill, Margin=new Padding(0),
                FlatStyle=FlatStyle.Flat, TextAlign=ContentAlignment.MiddleLeft,
                ForeColor=agente.Color, Font=new Font("Segoe UI",10F,FontStyle.Bold),
                AccessibleName="Abrir registro de "+agente.Nombre, Cursor=Cursors.Hand
            };
            titulo.FlatAppearance.BorderSize=0;
            titulo.Click += (s,e)=>seleccionar(agente);
            estado=Etiqueta(Cor("a4afca"),9);
            tarea=Etiqueta(Cor("e7e8f5"),9);
            Controls.Add(titulo,0,0);
            Controls.Add(estado,0,1);
            Controls.Add(tarea,0,2);
            for (int i=0;i<ultimas.Length;i++) {
                var linea=Etiqueta(Cor("c1c9e5"),9);
                linea.Font=new Font("Consolas",9F);
                linea.DoubleClick += (s,e)=>seleccionar(agente);
                ultimas[i]=linea;
                Controls.Add(linea,0,3+i);
            }
        }
        private static Color Cor(string hex) { return ColorTranslator.FromHtml("#"+hex); }
        private static Label Etiqueta(Color color,float tamano) {
            return new Label {
                Dock=DockStyle.Fill, ForeColor=color, Font=new Font("Segoe UI",tamano),
                AutoEllipsis=true, Margin=new Padding(0), TextAlign=ContentAlignment.MiddleLeft
            };
        }
        public void Actualizar(bool seleccionada) {
            var log=agente.Registro;
            titulo.BackColor=seleccionada ? Cor("30264a") : BackColor;
            estado.ForeColor=agente.ColorEstado;
            string estadoActual=agente.Lotes.Any(lote=>lote.Registro.Activo)
                ? agente.Lotes.Count(lote=>lote.Registro.Activo)+" lotes activos" : log.Estado;
            estado.Text="●  "+estadoActual+(log.Tiempo.Length==0 ? "" : "  ·  "+log.Tiempo);
            tarea.Text=log.Tarea ?? agente.Rol;
            var lineas=log.Actividad();
            if (lineas.Length==0) {
                string ayuda=log.Activo ? "Esperando salida de la CLI…" :
                    log.Estado=="En espera" ? "Sin ejecución todavía." : "Consulta el registro para ver más.";
                lineas=new[]{ayuda};
            }
            for (int i=0;i<ultimas.Length;i++) {
                var texto=i<lineas.Length ? lineas[i] : "";
                if (ultimas[i].Text==texto) continue;
                ultimas[i].ForeColor=texto.StartsWith("+") ? Cor("83e8b1") :
                    texto.StartsWith("-") ? Cor("ff9aa9") : Cor("c1c9e5");
                ultimas[i].Text=texto;
            }
        }
    }

    public sealed class Ventana : Form {
        private readonly List<Agente> agentes;
        private readonly List<Agente> principales;
        private readonly Galaxia galaxia;
        private readonly FlowLayoutPanel tablero;
        private readonly Dictionary<Agente,TarjetaActividad> tarjetas = new Dictionary<Agente,TarjetaActividad>();
        private readonly string registros;
        private readonly Label nombre,rol,estado,ultima,resumen;
        private readonly TextBox salida;
        private readonly Timer reloj;
        private readonly CheckBox soloHitos, seguir;
        private Agente seleccionado;
        private static readonly Color Fondo = Color.FromArgb(10,12,22);
        private static readonly Color Panel = Color.FromArgb(16,20,35);
        private static readonly Color Claro = Color.FromArgb(245,243,253);
        private static readonly Color Suave = Color.FromArgb(163,173,202);
        private static readonly Dictionary<string,string[]> Modelos = new Dictionary<string,string[]> {
            {"claude",new[]{"Claude","Coordinación y verificación","#b99fff"}},
            {"codex",new[]{"Sol · Codex","Búsqueda y revisión de código","#78afff"}},
            {"neon",new[]{"Neon","Búsqueda y análisis","#62e9d1"}},
            {"luna",new[]{"Luna · Codex","Verificación de hechos y lectura","#88d8ff"}},
            {"hydrogen",new[]{"Hydrogen","Validación rápida y lectura","#94e6a5"}},
            {"haiku",new[]{"Haiku","Lectura · notas de Claude","#ffc68c"}},
            {"carbon",new[]{"Carbon","Auditoría","#fa99be"}},
            {"astra",new[]{"Astra · Codex","Auditoría","#a3a8ff"}},
            {"argon",new[]{"Argon","Agente legado","#eccc9b"}}
        };
        public Ventana(string carpeta,string lista) {
            registros=Path.Combine(carpeta,".paneles");
            agentes = new List<Agente>();
            foreach (var id in lista.Split(',').Select(x=>x.Trim().ToLowerInvariant()).Distinct().OrderBy(x=>x=="claude"?0:1)) {
                if (!Regex.IsMatch(id,@"^[a-z0-9_-]{1,32}")) continue;
                string[] modelo;
                if (!Modelos.TryGetValue(id,out modelo)) modelo = new[]{id,"Agente","#a5aaff"};
                agentes.Add(CrearAgente(id,id,modelo[0],modelo[1],ColorTranslator.FromHtml(modelo[2])));
            }
            if (agentes.Count==0) throw new ArgumentException("La lista de agentes está vacía.");
            principales=agentes.ToList();
            seleccionado=principales[0];
            Text="Órbita · "+new DirectoryInfo(carpeta).Name;
            Font=new Font("Segoe UI",10F);
            AutoScaleMode=AutoScaleMode.Dpi;
            BackColor=Fondo;
            ForeColor=Claro;
            StartPosition=FormStartPosition.CenterScreen;
            ClientSize=new Size(1320,780);
            MinimumSize=new Size(970,660);
            var estructura=new TableLayoutPanel { Dock=DockStyle.Fill, Padding=new Padding(19,14,19,14), ColumnCount=2, RowCount=3 };
            estructura.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,57));
            estructura.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,43));
            estructura.RowStyles.Add(new RowStyle(SizeType.Absolute,68));
            estructura.RowStyles.Add(new RowStyle(SizeType.Percent,100));
            estructura.RowStyles.Add(new RowStyle(SizeType.Absolute,32));
            Controls.Add(estructura);
            var nombreProyecto=new DirectoryInfo(carpeta).Name;
            var cabecera=new Panel { Dock=DockStyle.Fill, Margin=new Padding(0), AccessibleName="Órbita · "+nombreProyecto };
            cabecera.Paint += (s,e) => {
                using (var titulo=new Font("Segoe UI",23F,FontStyle.Bold))
                    TextRenderer.DrawText(e.Graphics,"◈  ÓRBITA",titulo,new Point(0,0),Claro);
                using (var subtitulo=new Font("Segoe UI",11F))
                    TextRenderer.DrawText(e.Graphics,nombreProyecto,subtitulo,new Point(2,44),Suave);
            };
            estructura.Controls.Add(cabecera,0,0);
            estructura.SetColumnSpan(cabecera,2);
            galaxia=new Galaxia(principales) { Dock=DockStyle.Fill, Margin=new Padding(0,0,12,0) };
            galaxia.Seleccion += Elegir;
            estructura.Controls.Add(galaxia,0,1);
            var lateral=new TableLayoutPanel { Dock=DockStyle.Fill, Margin=new Padding(0), ColumnCount=1, RowCount=3 };
            lateral.RowStyles.Add(new RowStyle(SizeType.Absolute,35));
            lateral.RowStyles.Add(new RowStyle(SizeType.Percent,63));
            lateral.RowStyles.Add(new RowStyle(SizeType.Percent,37));
            lateral.Controls.Add(Etiqueta("Actividad de los agentes",15,Claro,true),0,0);
            tablero=new FlowLayoutPanel { Dock=DockStyle.Fill, AutoScroll=true, WrapContents=true,
                FlowDirection=FlowDirection.LeftToRight, Margin=new Padding(0,0,0,8), Padding=new Padding(1),
                AccessibleName="Actividad simultánea de los agentes" };
            tablero.ClientSizeChanged += (s,e)=>DimensionarTarjetas();
            lateral.Controls.Add(tablero,0,1);
            foreach (var agente in principales) CrearTarjeta(agente);
            var ficha = new TableLayoutPanel { Dock=DockStyle.Fill, BackColor=Panel, Padding=new Padding(10),
                ColumnCount=1, RowCount=7, Margin=new Padding(0) };
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,26));
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,18));
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,21));
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,27));
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,25));
            ficha.RowStyles.Add(new RowStyle(SizeType.Percent,100));
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,18));
            nombre=Etiqueta("",15,Claro,true);
            rol=Etiqueta("",10,Suave,false);
            estado=Etiqueta("",10,Suave,true);
            ultima=Etiqueta("",10,Claro,false);
            ultima.TextAlign=ContentAlignment.TopLeft;
            var filtros=new FlowLayoutPanel { Dock=DockStyle.Fill, Margin=new Padding(0), WrapContents=false };
            soloHitos=new CheckBox { Text="Solo hitos", AutoSize=true, ForeColor=Suave };
            soloHitos.CheckedChanged += (s,e) => { salida.Tag=null; MostrarSalida(); };
            seguir=new CheckBox { Text="Seguir salida", AutoSize=true, ForeColor=Suave, Checked=true };
            seguir.CheckedChanged += (s,e) => MostrarSalida();
            filtros.Controls.Add(soloHitos);
            filtros.Controls.Add(seguir);
            salida=new TextBox { Dock=DockStyle.Fill, BackColor=Fondo, ForeColor=Color.FromArgb(215,222,248),
                ReadOnly=true, Multiline=true, ScrollBars=ScrollBars.Vertical, WordWrap=true,
                BorderStyle=BorderStyle.None, Font=new Font("Consolas",10F) };
            salida.AccessibleName="Registro del agente seleccionado";
            ficha.Controls.Add(nombre,0,0);
            ficha.Controls.Add(rol,0,1);
            ficha.Controls.Add(estado,0,2);
            ficha.Controls.Add(ultima,0,3);
            ficha.Controls.Add(filtros,0,4);
            ficha.Controls.Add(salida,0,5);
            var pie=Etiqueta("Salida local de .paneles",9,Suave,false);
            ficha.Controls.Add(pie,0,6);
            lateral.Controls.Add(ficha,0,2);
            estructura.Controls.Add(lateral,1,1);
            resumen=Etiqueta("",10,Suave,false);
            estructura.Controls.Add(resumen,0,2);
            estructura.SetColumnSpan(resumen,2);
            reloj=new Timer { Interval=500 };
            reloj.Tick += (s,e) => Actualizar();
            Actualizar();
            Elegir(seleccionado);
            reloj.Start();
        }
        private static Label Etiqueta(string texto,float tamano,Color color,bool bold) {
            return new Label { Text=texto, ForeColor=color, Dock=DockStyle.Fill, AutoEllipsis=true,
                TextAlign=ContentAlignment.MiddleLeft, Margin=new Padding(0),
                Font=new Font("Segoe UI",tamano,bold ? FontStyle.Bold : FontStyle.Regular) };
        }
        private Agente CrearAgente(string id,string modelo,string nombre,string rol,Color color) {
            return new Agente { Id=id, Modelo=modelo, Nombre=nombre, Rol=rol, Color=color,
                Registro=new Registro(Path.Combine(registros,id+".log")) };
        }
        private void CrearTarjeta(Agente agente) {
            var tarjeta=new TarjetaActividad(agente,Elegir);
            tarjetas.Add(agente,tarjeta);
            tablero.Controls.Add(tarjeta);
            if (agente.Id!=agente.Modelo)
                tablero.Controls.SetChildIndex(tarjeta,agentes.Count-principales.Count);
            DimensionarTarjetas();
        }
        private void DimensionarTarjetas() {
            int ancho = Math.Max(130,(tablero.ClientSize.Width-SystemInformation.VerticalScrollBarWidth-20)/2);
            if (tarjetas.Values.All(tarjeta=>tarjeta.Width==ancho)) return;
            tablero.SuspendLayout();
            foreach (var tarjeta in tarjetas.Values) tarjeta.Width=ancho;
            tablero.ResumeLayout();
        }
        private void DescubrirLotes() {
            if (!Directory.Exists(registros)) return;
            foreach (var ruta in Directory.GetFiles(registros,"*.log").OrderBy(f=>f)) {
                var id=Path.GetFileNameWithoutExtension(ruta);
                var lote=Regex.Match(id,@"^(luna|hydrogen)-([0-9]+)$");
                if (!lote.Success || agentes.Any(a=>a.Id==id)) continue;
                var modelo=lote.Groups[1].Value;
                var datos=Modelos[modelo];
                var nuevo=CrearAgente(id,modelo,(modelo=="luna"?"Luna":"Hydrogen")+"-"+lote.Groups[2].Value,
                    datos[1],ColorTranslator.FromHtml(datos[2]));
                agentes.Add(nuevo);
                var padre=principales.Find(a=>a.Id==modelo) ?? principales[0];
                padre.Lotes.Add(nuevo);
                CrearTarjeta(nuevo);
            }
        }
        private void Elegir(Agente agente) {
            seleccionado=agente;
            galaxia.Elegir(principales.FindIndex(a=>a==agente || a.Lotes.Contains(agente)));
            foreach (var tarjeta in tarjetas) tarjeta.Value.Actualizar(tarjeta.Key==seleccionado);
            MostrarSalida();
        }
        private void MostrarSalida() {
            var agente=seleccionado;
            var log=agente.Registro;
            nombre.Text=agente.Nombre;
            rol.Text=agente.Rol;
            estado.Text="●  "+log.Estado;
            estado.ForeColor=log.ColorEstado;
            ultima.Text=log.Ultima ?? "Esperando el primer evento de este agente.";
            var texto=log.Texto(soloHitos.Checked);
            if (salida.Text == texto) return;
            if (!seguir.Checked && salida.Tag is string && (string)salida.Tag == agente.Id) return;
            salida.Text=texto;
            salida.Tag=agente.Id;
            if (seguir.Checked) {
                salida.SelectionStart=salida.TextLength;
                salida.ScrollToCaret();
            }
        }
        private void Actualizar() {
            DescubrirLotes();
            bool cambio=false;
            foreach (var agente in agentes) cambio |= agente.Registro.Actualizar();
            foreach (var tarjeta in tarjetas) tarjeta.Value.Actualizar(tarjeta.Key==seleccionado);
            if (cambio) {
                galaxia.Refrescar();
                MostrarSalida();
            }
            resumen.Text=principales.Count+" agentes     ·     "+(agentes.Count-principales.Count)+" lotes     ·     "+agentes.Count(a=>a.Registro.Activo)+" activos     ·     "+agentes.Count(a=>a.Registro.Estado=="Con error")+" con error";
        }
        protected override void Dispose(bool disposing) {
            if (disposing && reloj != null) reloj.Dispose();
            base.Dispose(disposing);
        }
    }
}
'@
[System.Windows.Forms.Application]::EnableVisualStyles()
$ventana = New-Object Orbita.Ventana ([IO.Path]::GetFullPath($Carpeta)), $Agentes
if ($InicioDesdePanel) {
    $ventana.Add_Shown({
        [Console]::Out.WriteLine('ORBITA_LISTA')
        [Console]::Out.Flush()
    })
}
[System.Windows.Forms.Application]::Run($ventana)
