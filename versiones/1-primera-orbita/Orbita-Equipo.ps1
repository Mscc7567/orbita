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
        private long posicion;
        private int activos;
        private int fallos;
        private string incompleta = "";
        private bool descartarResto;
        public string Ultima { get; private set; }
        public string Estado {
            get {
                if (activos > 0) return activos == 1 ? "En curso" : activos + " en curso";
                if (fallos > 0) return "Con error";
                if (Ultima != null && Ultima.StartsWith("■ ")) return "Completado";
                return Ultima == null ? "En espera" : "Con actividad";
            }
        }
        public bool Activo { get { return activos > 0; } }
        public Color ColorEstado {
            get {
                if (Activo) return Color.FromArgb(101,227,188);
                if (fallos > 0) return Color.FromArgb(255,135,146);
                if (Estado == "Completado") return Color.FromArgb(193,168,255);
                if (Ultima != null) return Color.FromArgb(113,184,255);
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
            if (!match.Success) return;
            if (linea.StartsWith("▶ ")) {
                if (activos == 0) fallos = 0;
                activos++;
            } else if (linea.StartsWith("■ ")) {
                activos = Math.Max(0,activos - 1);
                if (match.Groups["fin"].Value != "terminó bien") fallos++;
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
            incompleta = "";
            descartarResto = false;
            decoder.Reset();
            salida.Clear();
            marcas.Clear();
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
        public string Id, Nombre, Rol;
        public Color Color;
        public Registro Registro;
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
        private Bitmap fondo;
        private int seleccionado;
        public event Action<int> Seleccion;
        public Galaxia(List<Agente> agentes) {
            this.agentes = agentes;
            BackColor = Color.FromArgb(8,10,22);
            DoubleBuffered = true;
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
                boton.Click += (s,e) => { if (Seleccion != null) Seleccion(indice); };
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
                if (Seleccion != null) Seleccion(i);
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
                Brillo(g,mx-r*.44f,my+r*.15f,r*.54f,Color.FromArgb(60,39,98,168));
                Brillo(g,mx+r*.44f,my-r*.14f,r*.54f,Color.FromArgb(65,105,53,156));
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
            g.DrawImageUnscaled(fondo,0,0);
            g.SmoothingMode = SmoothingMode.AntiAlias;
            if (agentes[0].Id == "claude") {
                var inicio = centros[0];
                for (int i = 1; i < agentes.Count; i++) {
                    var fin = centros[i];
                    bool activo = agentes[i].Registro.Activo;
                    using (var p = new Pen(Color.FromArgb(activo ? 181 : 72,agentes[i].Color),activo ? 1.6f : 1f)) {
                        if (agentes[i].Registro.Ultima == null) p.DashStyle = DashStyle.Dot;
                        g.DrawBezier(p,inicio,new PointF(inicio.X+(fin.X-inicio.X)*.38f,inicio.Y-30),
                            new PointF(inicio.X+(fin.X-inicio.X)*.7f,fin.Y-24),fin);
                    }
                }
            }
            for (int i = 0; i < agentes.Count; i++) {
                var a = agentes[i];
                var p = centros[i];
                float r = a.Id == "claude" ? 25 : 16;
                Brillo(g,p.X,p.Y,r*2.8f,Color.FromArgb(a.Registro.Activo ? 176 : 107,a.Color));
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
                using (var status = new SolidBrush(a.Registro.ColorEstado))
                    g.FillEllipse(status,p.X+r*.68f,p.Y-r*.9f,8,8);
            }
        }
        protected override void Dispose(bool disposing) {
            if (disposing && fondo != null) fondo.Dispose();
            base.Dispose(disposing);
        }
    }

    public sealed class Ventana : Form {
        private readonly List<Agente> agentes;
        private readonly Galaxia galaxia;
        private readonly Label nombre,rol,estado,ultima,resumen;
        private readonly TextBox salida;
        private readonly Timer reloj;
        private readonly CheckBox soloHitos, seguir;
        private int seleccionado;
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
            agentes = new List<Agente>();
            foreach (var id in lista.Split(',').Select(x=>x.Trim().ToLowerInvariant()).Distinct().OrderBy(x=>x=="claude"?0:1)) {
                if (!Regex.IsMatch(id,@"^[a-z0-9_-]{1,32}")) continue;
                string[] modelo;
                if (!Modelos.TryGetValue(id,out modelo)) modelo = new[]{id,"Agente","#a5aaff"};
                agentes.Add(new Agente {
                    Id=id, Nombre=modelo[0], Rol=modelo[1], Color=ColorTranslator.FromHtml(modelo[2]),
                    Registro=new Registro(Path.Combine(carpeta,".paneles",id+".log"))
                });
            }
            if (agentes.Count==0) throw new ArgumentException("La lista de agentes está vacía.");
            Text="Órbita · "+new DirectoryInfo(carpeta).Name;
            Font=new Font("Segoe UI",10F);
            AutoScaleMode=AutoScaleMode.Dpi;
            BackColor=Fondo;
            ForeColor=Claro;
            StartPosition=FormStartPosition.CenterScreen;
            ClientSize=new Size(1200,690);
            MinimumSize=new Size(870,540);
            var estructura=new TableLayoutPanel { Dock=DockStyle.Fill, Padding=new Padding(19,14,19,14), ColumnCount=2, RowCount=3 };
            estructura.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,69));
            estructura.ColumnStyles.Add(new ColumnStyle(SizeType.Percent,31));
            estructura.RowStyles.Add(new RowStyle(SizeType.Absolute,75));
            estructura.RowStyles.Add(new RowStyle(SizeType.Percent,100));
            estructura.RowStyles.Add(new RowStyle(SizeType.Absolute,32));
            Controls.Add(estructura);
            var cabecera = new Panel { Dock=DockStyle.Fill, Margin=new Padding(0) };
            var titulo = Etiqueta("◈   ÓRBITA",25,Claro,true);
            titulo.Dock=DockStyle.None;
            titulo.Location=new Point(0,0);
            titulo.Size=new Size(320,41);
            var proyecto = Etiqueta(new DirectoryInfo(carpeta).Name,11,Suave,false);
            proyecto.Dock=DockStyle.None;
            proyecto.Location=new Point(2,43);
            proyecto.Anchor=AnchorStyles.Top|AnchorStyles.Left|AnchorStyles.Right;
            proyecto.Width=750;
            cabecera.Controls.Add(titulo);
            cabecera.Controls.Add(proyecto);
            estructura.Controls.Add(cabecera,0,0);
            estructura.SetColumnSpan(cabecera,2);
            galaxia=new Galaxia(agentes) { Dock=DockStyle.Fill, Margin=new Padding(0,0,12,0) };
            galaxia.Seleccion += Elegir;
            estructura.Controls.Add(galaxia,0,1);
            var ficha = new TableLayoutPanel { Dock=DockStyle.Fill, BackColor=Panel, Padding=new Padding(13),
                ColumnCount=1, RowCount=7, Margin=new Padding(0) };
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,35));
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,23));
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,31));
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,70));
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,32));
            ficha.RowStyles.Add(new RowStyle(SizeType.Percent,100));
            ficha.RowStyles.Add(new RowStyle(SizeType.Absolute,31));
            nombre=Etiqueta("",19,Claro,true);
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
            estructura.Controls.Add(ficha,1,1);
            resumen=Etiqueta("",10,Suave,false);
            estructura.Controls.Add(resumen,0,2);
            estructura.SetColumnSpan(resumen,2);
            reloj=new Timer { Interval=500 };
            reloj.Tick += (s,e) => Actualizar();
            Actualizar();
            Elegir(0);
            reloj.Start();
        }
        private static Label Etiqueta(string texto,float tamano,Color color,bool bold) {
            return new Label { Text=texto, ForeColor=color, Dock=DockStyle.Fill, AutoEllipsis=true,
                TextAlign=ContentAlignment.MiddleLeft, Margin=new Padding(0),
                Font=new Font("Segoe UI",tamano,bold ? FontStyle.Bold : FontStyle.Regular) };
        }
        private void Elegir(int indice) {
            seleccionado=indice;
            galaxia.Elegir(indice);
            MostrarSalida();
        }
        private void MostrarSalida() {
            var agente=agentes[seleccionado];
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
            bool cambio=false;
            foreach (var agente in agentes) cambio |= agente.Registro.Actualizar();
            if (cambio) {
                galaxia.Refrescar();
                MostrarSalida();
            }
            resumen.Text=agentes.Count+" agentes     ·     "+agentes.Count(a=>a.Registro.Activo)+" activos     ·     "+agentes.Count(a=>a.Registro.Estado=="Con error")+" con error";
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
