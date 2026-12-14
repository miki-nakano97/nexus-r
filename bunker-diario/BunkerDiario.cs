// =============================================================================
//  Bunker Diario
//  Bloquea el PC a una hora configurable cada día hasta que cumplas tus hábitos.
//
//  Un único archivo C# 5 (WinForms + System.Drawing), todo dibujado a mano.
//  Se compila con el csc.exe que trae Windows (.NET Framework 4), sin NuGet:
//    csc /target:winexe /out:BunkerDiario.exe BunkerDiario.cs
//  (instalar.bat ya lo hace por ti).
// =============================================================================

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Media;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("Bunker Diario")]
[assembly: System.Reflection.AssemblyProduct("Bunker Diario")]
[assembly: System.Reflection.AssemblyDescription("Bloquea el PC hasta completar tus hábitos diarios")]
[assembly: System.Reflection.AssemblyCompany("Bunker Diario")]
[assembly: System.Reflection.AssemblyCopyright("Uso personal")]
[assembly: System.Reflection.AssemblyVersion("2.2.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("2.2.0.0")]

// =============================================================================
//  ARRANQUE
// =============================================================================

static class Program
{
    public const string MutexPrincipal = "Local\\BunkerDiario_Principal";
    public const string MutexVigilante = "Local\\BunkerDiario_Vigilante";
    public const string EventoMostrar = "Local\\BunkerDiario_Mostrar";
    public const string EventoSalida = "Local\\BunkerDiario_Salida";
    public const string Version = "2.3";

    static Mutex mutexPrincipal;

    [STAThread]
    static void Main(string[] args)
    {
        // Ajustes que necesitan administrador (los lanza instalar.bat / desinstalar.bat con UAC).
        if (args.Length == 2 && (args[0] == "--preparar" || args[0] == "--deshacer"))
        {
            Environment.Exit(Preparacion.Ejecutar(args[1], args[0] == "--deshacer"));
            return;
        }

        bool esVigilante = false, inicio = false;
        foreach (string a in args)
        {
            if (a.Equals("--vigilante", StringComparison.OrdinalIgnoreCase)) esVigilante = true;
            else if (a.Equals("--inicio", StringComparison.OrdinalIgnoreCase)) inicio = true;
        }

        if (esVigilante) { Vigilante.Ejecutar(); return; }

        try { W32.SetProcessDPIAware(); } catch { }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        bool nuevo;
        mutexPrincipal = new Mutex(true, MutexPrincipal, out nuevo);
        if (!nuevo)
        {
            // Ya hay una instancia: le pedimos que muestre su ventana.
            if (!inicio)
            {
                try { using (EventWaitHandle ev = EventWaitHandle.OpenExisting(EventoMostrar)) ev.Set(); }
                catch { }
            }
            return;
        }

        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += delegate(object s, ThreadExceptionEventArgs e) { Log.Error(e.Exception); };
        AppDomain.CurrentDomain.UnhandledException += delegate(object s, UnhandledExceptionEventArgs e) { Log.Error(e.ExceptionObject as Exception); };

        try { Application.Run(new Controlador(!inicio)); }
        finally { try { mutexPrincipal.ReleaseMutex(); } catch { } }
    }

    public static bool Existe(string nombreMutex)
    {
        try { using (Mutex m = Mutex.OpenExisting(nombreMutex)) { } return true; }
        catch (WaitHandleCannotBeOpenedException) { return false; }
        catch (UnauthorizedAccessException) { return true; }
        catch { return true; }
    }

    public static EventWaitHandle EventoDeSalida()
    {
        return new EventWaitHandle(false, EventResetMode.ManualReset, EventoSalida);
    }

    public static void Lanzar(string argumento)
    {
        try
        {
            ProcessStartInfo psi = new ProcessStartInfo(Application.ExecutablePath, argumento);
            psi.UseShellExecute = false;
            psi.WorkingDirectory = Path.GetDirectoryName(Application.ExecutablePath);
            Process.Start(psi);
        }
        catch (Exception ex) { Log.Error(ex); }
    }
}

// -----------------------------------------------------------------------------
//  Vigilante: segunda instancia del mismo exe (con --vigilante). Si la principal
//  desaparece sin haber pedido salir, la vuelve a abrir. La principal hace lo
//  mismo con el vigilante.
// -----------------------------------------------------------------------------
static class Vigilante
{
    public static void Ejecutar()
    {
        bool nuevo;
        using (Mutex m = new Mutex(true, Program.MutexVigilante, out nuevo))
        {
            if (!nuevo) return;
            EventWaitHandle salida = Program.EventoDeSalida();
            ApplicationContext ctx = new ApplicationContext();
            DateTime ultimoLanzamiento = DateTime.MinValue;
            System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
            t.Interval = 1500;
            t.Tick += delegate
            {
                if (salida.WaitOne(0)) { t.Stop(); ctx.ExitThread(); return; }
                if (!Program.Existe(Program.MutexPrincipal) && (DateTime.UtcNow - ultimoLanzamiento).TotalSeconds > 6)
                {
                    ultimoLanzamiento = DateTime.UtcNow;
                    Program.Lanzar("--inicio");
                }
            };
            SystemEvents.SessionEnded += delegate { t.Stop(); ctx.ExitThread(); };
            t.Start();
            Application.Run(ctx);
            try { m.ReleaseMutex(); } catch { }
        }
    }
}

// -----------------------------------------------------------------------------
//  Preparación con permisos de administrador (una sola vez, al instalar):
//   1. Permite a TU usuario escribir solo la clave de política
//      HKCU\Software\Microsoft\Windows\CurrentVersion\Policies\System, para que el
//      búnker pueda desactivar el Administrador de tareas mientras está activo.
//   2. Regla del Firewall para las fotos con el móvil (solo este exe, solo redes privadas).
//  --deshacer quita las dos cosas.
// -----------------------------------------------------------------------------
static class Preparacion
{
    const string RutaPolitica = @"Software\Microsoft\Windows\CurrentVersion\Policies\System";
    const string ReglaFirewall = "BunkerDiarioFotos";

    static System.Security.AccessControl.RegistryAccessRule Regla(System.Security.Principal.SecurityIdentifier sid)
    {
        return new System.Security.AccessControl.RegistryAccessRule(sid,
            System.Security.AccessControl.RegistryRights.ReadKey | System.Security.AccessControl.RegistryRights.SetValue | System.Security.AccessControl.RegistryRights.CreateSubKey,
            System.Security.AccessControl.InheritanceFlags.None, System.Security.AccessControl.PropagationFlags.None,
            System.Security.AccessControl.AccessControlType.Allow);
    }

    static int Netsh(string argumentos)
    {
        try
        {
            ProcessStartInfo psi = new ProcessStartInfo("netsh.exe", argumentos);
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            using (Process p = Process.Start(psi)) { p.WaitForExit(20000); return p.ExitCode; }
        }
        catch (Exception ex) { Log.Error(ex); return -1; }
    }

    // Devuelve el número de pasos que fallaron (0 = todo bien).
    public static int Ejecutar(string sidTexto, bool deshacer)
    {
        int fallos = 0;
        System.Security.Principal.SecurityIdentifier sid;
        try { sid = new System.Security.Principal.SecurityIdentifier(sidTexto); }
        catch { return 50; }

        string ruta = sid.Value + "\\" + RutaPolitica;
        try
        {
            if (!deshacer) { using (RegistryKey k = Registry.Users.CreateSubKey(ruta)) { } }
            using (RegistryKey k = Registry.Users.OpenSubKey(ruta, RegistryKeyPermissionCheck.ReadWriteSubTree,
                System.Security.AccessControl.RegistryRights.ReadKey | System.Security.AccessControl.RegistryRights.SetValue |
                System.Security.AccessControl.RegistryRights.ChangePermissions))
            {
                if (k != null)
                {
                    System.Security.AccessControl.RegistrySecurity rs = k.GetAccessControl();
                    if (deshacer)
                    {
                        rs.RemoveAccessRuleSpecific(Regla(sid));
                        // Si lo dejamos desactivado por un cierre forzado, lo restauramos.
                        using (RegistryKey app = Registry.Users.OpenSubKey(sid.Value + "\\" + Rutas.ClaveApp))
                            if (app != null && Convert.ToInt32(app.GetValue("AdminDesactivado", 0)) == 1)
                                k.DeleteValue("DisableTaskMgr", false);
                    }
                    else rs.AddAccessRule(Regla(sid));
                    k.SetAccessControl(rs);
                }
            }
        }
        catch (Exception ex) { Log.Error(ex); fallos++; }

        Netsh("advfirewall firewall delete rule name=" + ReglaFirewall);
        if (!deshacer && Netsh("advfirewall firewall add rule name=" + ReglaFirewall +
            " dir=in action=allow protocol=TCP profile=private program=\"" + Application.ExecutablePath + "\"") != 0)
            fallos++;
        return fallos;
    }
}

// =============================================================================
//  UTILIDADES
// =============================================================================

static class Rutas
{
    public static string Datos = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BunkerDiario");
    public static string Config { get { return Path.Combine(Datos, "config.ini"); } }
    public static string Estado { get { return Path.Combine(Datos, "estado.dat"); } }
    public static string FrasesDat { get { return Path.Combine(Datos, "frases.dat"); } }
    public static string Registros { get { return Path.Combine(Datos, "registros"); } }
    public static string Fotos { get { return Path.Combine(Registros, "fotos"); } }
    public static string Textos { get { return Path.Combine(Registros, "textos"); } }
    public static string LogErrores { get { return Path.Combine(Datos, "errores.log"); } }
    public static string ClaveApp = @"Software\BunkerDiario";
    public const string ClaveRun = @"Software\Microsoft\Windows\CurrentVersion\Run";

    public static void Asegurar()
    {
        try
        {
            Directory.CreateDirectory(Datos);
            Directory.CreateDirectory(Registros);
            Directory.CreateDirectory(Fotos);
            Directory.CreateDirectory(Textos);
        }
        catch { }
    }

    public static string NombreSeguro(string s)
    {
        StringBuilder sb = new StringBuilder();
        foreach (char c in s ?? "")
            sb.Append(Path.GetInvalidFileNameChars().Contains(c) ? '_' : c);
        string r = sb.ToString().Trim();
        if (r.Length > 40) r = r.Substring(0, 40);
        return r.Length == 0 ? "tarea" : r;
    }
}

static class Log
{
    public static void Error(Exception ex)
    {
        if (ex == null) return;
        try
        {
            Rutas.Asegurar();
            File.AppendAllText(Rutas.LogErrores, DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + "  " + ex + "\r\n\r\n");
        }
        catch { }
    }
}

static class W32
{
    [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
    [DllImport("user32.dll", SetLastError = true)] public static extern IntPtr SetWindowsHookEx(int idHook, ProcTeclado lpfn, IntPtr hMod, uint dwThreadId);
    [DllImport("user32.dll", SetLastError = true)] public static extern bool UnhookWindowsHookEx(IntPtr hhk);
    [DllImport("user32.dll")] public static extern IntPtr CallNextHookEx(IntPtr hhk, int nCode, IntPtr wParam, IntPtr lParam);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr GetModuleHandle(string lpModuleName);
    [DllImport("user32.dll")] public static extern short GetAsyncKeyState(int vKey);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
    [DllImport("user32.dll")] public static extern void keybd_event(byte bVk, byte bScan, uint dwFlags, UIntPtr dwExtraInfo);
    [DllImport("user32.dll")] public static extern bool ReleaseCapture();
    [DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wp, IntPtr lp);
    [DllImport("user32.dll")] public static extern bool DestroyIcon(IntPtr h);
    [DllImport("dwmapi.dll")] public static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);
    [DllImport("shell32.dll")] public static extern int SHGetKnownFolderPath([MarshalAs(UnmanagedType.LPStruct)] Guid rfid, uint flags, IntPtr token, out IntPtr path);

    public delegate IntPtr ProcTeclado(int nCode, IntPtr wParam, IntPtr lParam);

    [StructLayout(LayoutKind.Sequential)]
    public struct KBDLLHOOKSTRUCT { public int vkCode; public int scanCode; public int flags; public int time; public IntPtr dwExtraInfo; }

    public static uint PidDe(IntPtr hwnd)
    {
        uint pid; GetWindowThreadProcessId(hwnd, out pid); return pid;
    }

    public static void BarraOscura(IntPtr hwnd)
    {
        try
        {
            int si = 1;
            if (DwmSetWindowAttribute(hwnd, 20, ref si, 4) != 0) DwmSetWindowAttribute(hwnd, 19, ref si, 4);
            int color = Tema.Fondo.R | (Tema.Fondo.G << 8) | (Tema.Fondo.B << 16);
            DwmSetWindowAttribute(hwnd, 35, ref color, 4); // color del título (Windows 11)
        }
        catch { }
    }

    public static void Arrastrar(Form f)
    {
        ReleaseCapture();
        SendMessage(f.Handle, 0xA1, (IntPtr)2, IntPtr.Zero);
    }

    public static string CarpetaConocida(Guid g)
    {
        try
        {
            IntPtr p;
            if (SHGetKnownFolderPath(g, 0, IntPtr.Zero, out p) == 0)
            {
                string s = Marshal.PtrToStringUni(p);
                Marshal.FreeCoTaskMem(p);
                return s;
            }
        }
        catch { }
        return null;
    }
}

// =============================================================================
//  TEMA: colores, fuentes, escalado y dibujo
// =============================================================================

static class Tema
{
    public static readonly Color Fondo = Color.FromArgb(14, 16, 22);
    public static readonly Color Lateral = Color.FromArgb(20, 23, 31);
    public static readonly Color Tarjeta = Color.FromArgb(27, 31, 42);
    public static readonly Color Tarjeta2 = Color.FromArgb(35, 40, 54);
    public static readonly Color Entrada = Color.FromArgb(17, 20, 28);
    public static readonly Color Borde = Color.FromArgb(46, 52, 70);
    public static readonly Color Texto = Color.FromArgb(232, 234, 241);
    public static readonly Color TextoSec = Color.FromArgb(150, 158, 178);
    public static readonly Color TextoTenue = Color.FromArgb(98, 106, 126);
    public static readonly Color Acento = Color.FromArgb(99, 102, 241);
    public static readonly Color AcentoClaro = Color.FromArgb(129, 132, 248);
    public static readonly Color AcentoOscuro = Color.FromArgb(67, 56, 202);
    public static readonly Color Verde = Color.FromArgb(34, 197, 94);
    public static readonly Color Rojo = Color.FromArgb(239, 68, 68);
    public static readonly Color Ambar = Color.FromArgb(245, 158, 11);

    public static float Escala = 1f;
    public static Font Normal, Pequena, Negrita, Subtitulo, Titulo, Grande, Enorme, Iconos, IconosGrandes, Cita;
    static Icon icono;

    public static void Iniciar()
    {
        try { using (Graphics g = Graphics.FromHwnd(IntPtr.Zero)) Escala = g.DpiX / 96f; } catch { }
        Normal = new Font("Segoe UI", 10f);
        Pequena = new Font("Segoe UI", 8.75f);
        Negrita = new Font("Segoe UI Semibold", 10f);
        Subtitulo = new Font("Segoe UI Semibold", 13f);
        Titulo = new Font("Segoe UI Semibold", 20f);
        Grande = new Font("Segoe UI Semibold", 26f);
        Enorme = new Font("Segoe UI Light", 54f);
        Iconos = new Font("Segoe MDL2 Assets", 12f);
        IconosGrandes = new Font("Segoe MDL2 Assets", 18f);
        Cita = new Font("Segoe UI", 13f, FontStyle.Italic);
    }

    public static int D(int v) { return (int)Math.Round(v * Escala); }
    public static int D(double v) { return (int)Math.Round(v * Escala); }

    public static Color Mezcla(Color a, Color b, double t)
    {
        return Color.FromArgb(
            (int)(a.R + (b.R - a.R) * t), (int)(a.G + (b.G - a.G) * t), (int)(a.B + (b.B - a.B) * t));
    }

    public static GraphicsPath Redondo(RectangleF r, float radio)
    {
        GraphicsPath p = new GraphicsPath();
        float d = Math.Min(radio * 2, Math.Min(r.Width, r.Height));
        if (d <= 1) { p.AddRectangle(r); return p; }
        p.AddArc(r.X, r.Y, d, d, 180, 90);
        p.AddArc(r.Right - d, r.Y, d, d, 270, 90);
        p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90);
        p.AddArc(r.X, r.Bottom - d, d, d, 90, 90);
        p.CloseFigure();
        return p;
    }

    public static void Rellenar(Graphics g, RectangleF r, float radio, Color c)
    {
        SmoothingMode prev = g.SmoothingMode;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (GraphicsPath p = Redondo(r, radio)) using (SolidBrush b = new SolidBrush(c)) g.FillPath(b, p);
        g.SmoothingMode = prev;
    }

    public static void Contorno(Graphics g, RectangleF r, float radio, Color c, float grosor)
    {
        SmoothingMode prev = g.SmoothingMode;
        g.SmoothingMode = SmoothingMode.AntiAlias;
        using (GraphicsPath p = Redondo(r, radio)) using (Pen pen = new Pen(c, grosor)) g.DrawPath(pen, p);
        g.SmoothingMode = prev;
    }

    public static void Escribir(Graphics g, string s, Font f, Color c, Rectangle r, TextFormatFlags flags)
    {
        TextRenderer.DrawText(g, s, f, r, c, flags | TextFormatFlags.NoPrefix);
    }

    public static void Escribir(Graphics g, string s, Font f, Color c, Rectangle r)
    {
        Escribir(g, s, f, c, r, TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis);
    }

    public static Size Medir(string s, Font f)
    {
        return TextRenderer.MeasureText(s, f, new Size(int.MaxValue, int.MaxValue), TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding);
    }

    public static void Icono(Graphics g, string glifo, Font f, Color c, Rectangle r)
    {
        TextRenderer.DrawText(g, glifo, f, r, c, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPrefix | TextFormatFlags.NoPadding);
    }

    public static Icon IconoApp
    {
        get
        {
            if (icono == null)
            {
                using (Bitmap bmp = DibujarLogo(64))
                {
                    IntPtr h = bmp.GetHicon();
                    using (Icon tmp = Icon.FromHandle(h)) icono = (Icon)tmp.Clone();
                    W32.DestroyIcon(h);
                }
            }
            return icono;
        }
    }

    public static Bitmap DibujarLogo(int tam)
    {
        Bitmap bmp = new Bitmap(tam, tam);
        using (Graphics g = Graphics.FromImage(bmp))
        {
            g.SmoothingMode = SmoothingMode.AntiAlias;
            g.Clear(Color.Transparent);
            RectangleF r = new RectangleF(tam * 0.04f, tam * 0.04f, tam * 0.92f, tam * 0.92f);
            using (GraphicsPath p = Redondo(r, tam * 0.24f))
            using (LinearGradientBrush b = new LinearGradientBrush(r, AcentoClaro, AcentoOscuro, 45f))
                g.FillPath(b, p);
            // Puerta de búnker: arco blanco con una línea central.
            float w = tam * 0.46f, h = tam * 0.52f, x = (tam - w) / 2, y = tam * 0.26f;
            using (GraphicsPath arco = new GraphicsPath())
            {
                arco.AddArc(x, y, w, w, 180, 180);
                arco.AddLine(x + w, y + w / 2, x + w, y + h);
                arco.AddLine(x + w, y + h, x, y + h);
                arco.CloseFigure();
                using (SolidBrush blanco = new SolidBrush(Color.White)) g.FillPath(blanco, arco);
            }
            using (Pen pen = new Pen(AcentoOscuro, tam * 0.07f))
            {
                g.DrawLine(pen, tam / 2f, y + w * 0.28f, tam / 2f, y + h - tam * 0.02f);
            }
        }
        return bmp;
    }
}

static class Glifo
{
    public const string Inicio = "", Tareas = "", Ejercicio = "", Recordatorio = "",
        Frases = "", Ajustes = "", Historial = "", Mas = "", Check = "",
        Candado = "", Abierto = "", Reloj = "", Camara = "", Documento = "",
        Cronometro = "", Peso = "", Arriba = "", Abajo = "", Editar = "",
        Borrar = "", Rayo = "", Estrella = "", Calendario = "", Info = "",
        Aviso = "", Carpeta = "", Cerrar = "", Play = "", Corazon = "",
        Movil = "", Comodin = "", Progreso = "";
}

// =============================================================================
//  MODELO: configuración
// =============================================================================

class Tarea
{
    public string Tipo = "simple";   // simple, temporizador, foto, texto, rutina, pesaje
    public string Nombre = "";
    public string Param = "";

    public static readonly string[] Tipos = { "simple", "temporizador", "foto", "texto", "rutina", "pesaje" };
    public static readonly string[] NombresTipos = { "Simple (marcar como hecha)", "Temporizador", "Foto con la cámara", "Texto", "Rutina de ejercicio", "Pesaje semanal" };

    public string Id { get { return Tipo + ":" + Nombre.Trim().ToLowerInvariant(); } }
    public int Numero { get { int n; return int.TryParse(Param, out n) ? n : 0; } }

    public int Minutos { get { return Math.Max(1, Numero == 0 ? 10 : Numero); } }
    public int Palabras { get { return Math.Max(1, Numero == 0 ? 30 : Numero); } }
    public string DiaPesaje { get { string d = (Param ?? "").Trim().ToUpperInvariant(); return d.Length >= 1 && Config.LetrasDias.Contains(d[0]) ? d[0].ToString() : "L"; } }
    public bool FotoObligatoria { get { return (Param ?? "").ToLowerInvariant().Contains("foto"); } }

    public string GlifoTipo
    {
        get
        {
            switch (Tipo)
            {
                case "temporizador": return Glifo.Cronometro;
                case "foto": return Glifo.Camara;
                case "texto": return Glifo.Documento;
                case "rutina": return Glifo.Ejercicio;
                case "pesaje": return Glifo.Peso;
                default: return Glifo.Check;
            }
        }
    }

    public string Descripcion
    {
        get
        {
            switch (Tipo)
            {
                case "temporizador": return "Temporizador · " + Minutos + " min reales";
                case "foto": return "Foto con el móvil o la cámara del PC";
                case "texto": return "Texto · mínimo " + Palabras + " palabras";
                case "rutina": return "Rutina de ejercicio · iguala o supera tu marca";
                case "pesaje": return "Pesaje semanal · cada " + Config.NombreDia(DiaPesaje) + (FotoObligatoria ? " · con foto" : "");
                default: return "Marcar como hecha";
            }
        }
    }

    public Tarea Clonar() { Tarea t = new Tarea(); t.Tipo = Tipo; t.Nombre = Nombre; t.Param = Param; return t; }
}

class Ejercicio
{
    public string Nombre = "";
    public string Unidad = "reps";
    public double Inicial = 10;   // objetivo del primer día
    public double Sube = 1;       // cuánto sube el objetivo respecto al último día

    // Objetivo y mínimo de hoy según el último registro.
    public void Metas(bool superar, out double objetivo, out double minimo, out double ultimo)
    {
        List<KeyValuePair<DateTime, double>> s = Registros.SerieEjercicio(Nombre);
        if (s.Count == 0) { ultimo = -1; objetivo = minimo = Inicial; return; }
        ultimo = s.Last().Value;
        objetivo = ultimo + Sube;
        minimo = superar ? objetivo : ultimo;
    }
}

class Frase
{
    public string Texto = "";
    public string Autor = "";
    public Frase() { }
    public Frase(string t, string a) { Texto = t; Autor = a; }
}

class Recordatorio
{
    public bool Periodico;
    public int Minutos = 60;
    public TimeSpan Hora = new TimeSpan(12, 0, 0);
    public TimeSpan Desde = new TimeSpan(9, 0, 0);
    public TimeSpan Hasta = new TimeSpan(22, 0, 0);
    public string Texto = "";

    public string Definicion { get { return Periodico ? "cada " + Minutos : Config.FormatoHora(Hora); } }
    public string Rango { get { return Config.FormatoHora(Desde) + "-" + Config.FormatoHora(Hasta); } }
    public string Clave { get { return Definicion + "|" + (Periodico ? Rango : "") + "|" + Texto; } }

    public string Descripcion
    {
        get
        {
            return Periodico
                ? "Cada " + Minutos + " min · de " + Config.FormatoHora(Desde) + " a " + Config.FormatoHora(Hasta)
                : "Todos los días a las " + Config.FormatoHora(Hora);
        }
    }

    public DateTime Primero(DateTime ahora)
    {
        if (Periodico) return Siguiente(ahora);
        DateTime c = ahora.Date + Hora;
        if (ahora > c.AddMinutes(30)) c = c.AddDays(1);
        return c;
    }

    public DateTime Siguiente(DateTime ahora)
    {
        if (!Periodico)
        {
            DateTime c = ahora.Date + Hora;
            if (c <= ahora) c = c.AddDays(1);
            return c;
        }
        DateTime n = ahora.AddMinutes(Math.Max(1, Minutos));
        if (Desde < Hasta)
        {
            if (n.TimeOfDay < Desde) n = n.Date + Desde;
            else if (n.TimeOfDay > Hasta) n = n.Date.AddDays(1) + Desde;
        }
        return n;
    }
}

class Config
{
    public TimeSpan Hora = new TimeSpan(8, 0, 0);
    public string Dias = "LMXJVSD";
    public int AvisoPrevio = 5;
    public bool BloquearAdministrador = true;
    public string Saludo = "Buenos días";
    public bool EjercicioSuperar;   // false = igualar (no bajar del último día), true = superar siempre
    public int Comodines = 1;       // días de descanso por semana que no rompen la racha
    public List<string> Medidas = new List<string> { "Cintura", "Pecho", "Brazo" };
    public List<Tarea> Tareas = new List<Tarea>();
    public List<Ejercicio> Rutina = new List<Ejercicio>();
    public List<Recordatorio> Recordatorios = new List<Recordatorio>();
    public List<Frase> Frases = new List<Frase>();

    public const string LetrasDias = "LMXJVSD";
    static readonly string[] nombresDias = { "lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo" };

    public static string LetraDia(DayOfWeek d) { return LetrasDias[((int)d + 6) % 7].ToString(); }
    public static string NombreDia(string letra) { int i = LetrasDias.IndexOf(letra); return i < 0 ? letra : nombresDias[i]; }
    public bool DiaActivo(DateTime f) { return Dias.Contains(LetraDia(f.DayOfWeek)); }

    public static string FormatoHora(TimeSpan t) { return ((int)t.TotalHours % 24).ToString("00") + ":" + t.Minutes.ToString("00"); }

    public static bool LeerHora(string s, out TimeSpan t)
    {
        t = TimeSpan.Zero;
        if (string.IsNullOrWhiteSpace(s)) return false;
        string[] p = s.Trim().Replace('.', ':').Replace('h', ':').Split(':');
        int h, m = 0;
        if (!int.TryParse(p[0].Trim(), out h)) return false;
        if (p.Length > 1 && p[1].Trim().Length > 0 && !int.TryParse(p[1].Trim(), out m)) return false;
        if (h < 0 || h > 23 || m < 0 || m > 59) return false;
        t = new TimeSpan(h, m, 0);
        return true;
    }

    public List<Tarea> TareasDe(DateTime fecha)
    {
        string letra = LetraDia(fecha.DayOfWeek);
        return Tareas.Where(t => t.Tipo != "pesaje" || t.DiaPesaje == letra).ToList();
    }

    public static Config PorDefecto()
    {
        return Parsear(
            "[general]\nhora = 08:00\ndias = LMXJVSD\naviso_previo = 5\nbloquear_administrador = 1\nsaludo = Buenos días\n" +
            "comodines_semana = 1\nmedidas = Cintura, Pecho, Brazo\n" +
            "[tareas]\n" +
            "tarea = foto | Hacer la cama\n" +
            "tarea = simple | Lavarme los dientes\n" +
            "tarea = rutina | Rutina de ejercicio\n" +
            "tarea = simple | Beber un vaso de agua\n" +
            "tarea = texto | Escribir 3 objetivos para hoy | 15\n" +
            "tarea = pesaje | Pesaje semanal | L foto\n" +
            "[rutina]\n" +
            "modo = igualar\n" +
            "ejercicio = Flexiones | reps | 10 | 1\nejercicio = Sentadillas | reps | 15 | 1\nejercicio = Plancha | seg | 30 | 5\n" +
            "[recordatorios]\n" +
            "recordatorio = cada 90 | Bebe un vaso de agua | 10:00-23:00\n" +
            "recordatorio = 13:30 | Come algo de verdad, nada de bollería\n" +
            "[frases]\n" +
            "frase = Primero lo pequeño, luego lo grande. |\n" +
            "frase = No hace falta que te apetezca, hace falta que lo hagas. |\n" +
            "frase = Cinco minutos haciendo valen más que una hora pensando. |\n" +
            "frase = La cama hecha es la primera victoria del día. |\n" +
            "frase = Mejor hecho que perfecto. |\n" +
            "frase = Hoy también cuenta. |\n");
    }

    public static Config Parsear(string texto)
    {
        Config c = new Config();
        string seccion = "";
        foreach (string bruto in (texto ?? "").Split('\n'))
        {
            string l = bruto.Trim().TrimStart('﻿');
            if (l.Length == 0 || l[0] == ';' || l[0] == '#') continue;
            if (l[0] == '[' && l.EndsWith("]")) { seccion = l.Substring(1, l.Length - 2).Trim().ToLowerInvariant(); continue; }
            int eq = l.IndexOf('=');
            if (eq < 0) continue;
            string k = l.Substring(0, eq).Trim().ToLowerInvariant();
            string v = l.Substring(eq + 1).Trim();
            string[] p = v.Split('|').Select(x => x.Trim()).ToArray();
            try
            {
                if (seccion == "general")
                {
                    TimeSpan t;
                    if (k == "hora" && LeerHora(v, out t)) c.Hora = t;
                    else if (k == "dias")
                    {
                        string d = new string(v.ToUpperInvariant().Where(ch => LetrasDias.IndexOf(ch) >= 0).Distinct().ToArray());
                        c.Dias = new string(LetrasDias.Where(ch => d.IndexOf(ch) >= 0).ToArray());
                    }
                    else if (k == "aviso_previo") { int n; if (int.TryParse(v, out n)) c.AvisoPrevio = Math.Max(0, Math.Min(120, n)); }
                    else if (k == "bloquear_administrador") c.BloquearAdministrador = v == "1" || v.ToLowerInvariant().StartsWith("s");
                    else if (k == "saludo") c.Saludo = v;
                    else if (k == "comodines_semana") { int n; if (int.TryParse(v, out n)) c.Comodines = Math.Max(0, Math.Min(7, n)); }
                    else if (k == "medidas")
                        c.Medidas = v.Split(',').Select(x => x.Trim()).Where(x => x.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Take(8).ToList();
                }
                else if (seccion == "rutina" && k == "modo")
                {
                    c.EjercicioSuperar = v.ToLowerInvariant().StartsWith("super");
                }
                else if (seccion == "tareas" && k == "tarea" && p.Length >= 2)
                {
                    string tipo = p[0].ToLowerInvariant();
                    if (!Tarea.Tipos.Contains(tipo) || p[1].Length == 0) continue;
                    Tarea t = new Tarea();
                    t.Tipo = tipo; t.Nombre = p[1]; t.Param = p.Length > 2 ? p[2] : "";
                    if (c.Tareas.Any(x => x.Id == t.Id)) continue;
                    c.Tareas.Add(t);
                }
                else if (seccion == "rutina" && k == "ejercicio" && p[0].Length > 0)
                {
                    Ejercicio e = new Ejercicio();
                    e.Nombre = p[0]; e.Unidad = p.Length > 1 && p[1].Length > 0 ? p[1] : "reps";
                    double n;
                    if (p.Length > 2 && Registros.LeerNum(p[2], out n) && n >= 0) e.Inicial = n;
                    if (p.Length > 3 && Registros.LeerNum(p[3].ToLowerInvariant().Replace("sube", ""), out n) && n >= 0) e.Sube = n;
                    c.Rutina.Add(e);
                }
                else if (seccion == "recordatorios" && k == "recordatorio" && p.Length >= 2 && p[1].Length > 0)
                {
                    Recordatorio r = new Recordatorio();
                    r.Texto = p[1];
                    string def = p[0].ToLowerInvariant();
                    if (def.StartsWith("cada"))
                    {
                        int n;
                        if (!int.TryParse(new string(def.Where(char.IsDigit).ToArray()), out n) || n < 1) continue;
                        r.Periodico = true; r.Minutos = n;
                        if (p.Length > 2)
                        {
                            string[] rg = p[2].Split('-');
                            TimeSpan a, b;
                            if (rg.Length == 2 && LeerHora(rg[0], out a) && LeerHora(rg[1], out b)) { r.Desde = a; r.Hasta = b; }
                        }
                    }
                    else
                    {
                        TimeSpan h;
                        if (!LeerHora(def, out h)) continue;
                        r.Hora = h;
                    }
                    c.Recordatorios.Add(r);
                }
                else if (seccion == "frases" && k == "frase" && p[0].Length > 0)
                {
                    c.Frases.Add(new Frase(p[0], p.Length > 1 ? p[1] : ""));
                }
            }
            catch { }
        }
        return c;
    }

    static string Limpio(string s) { return (s ?? "").Replace("|", "/").Replace("\r", " ").Replace("\n", " ").Trim(); }

    public string Serializar()
    {
        StringBuilder sb = new StringBuilder();
        sb.AppendLine("; =====================================================================");
        sb.AppendLine(";  Bunker Diario · configuración");
        sb.AppendLine(";  Puedes editarla a mano. Los cambios en [general], [tareas] y [rutina]");
        sb.AppendLine(";  se aplican AL DÍA SIGUIENTE (o ya, con el código de emergencia).");
        sb.AppendLine(";  [recordatorios] y [frases] se aplican al momento.");
        sb.AppendLine("; =====================================================================");
        sb.AppendLine();
        sb.AppendLine("[general]");
        sb.AppendLine("; hora a la que se activa el búnker");
        sb.AppendLine("hora = " + FormatoHora(Hora));
        sb.AppendLine("; días activos: L M X J V S D");
        sb.AppendLine("dias = " + Dias);
        sb.AppendLine("; minutos de aviso antes de activarse");
        sb.AppendLine("aviso_previo = " + AvisoPrevio);
        sb.AppendLine("; desactivar el Administrador de tareas mientras el búnker está activo (1/0)");
        sb.AppendLine("bloquear_administrador = " + (BloquearAdministrador ? "1" : "0"));
        sb.AppendLine("; saludo que aparece en el búnker");
        sb.AppendLine("saludo = " + Limpio(Saludo));
        sb.AppendLine("; comodines por semana: días de descanso que no rompen la racha (0-7)");
        sb.AppendLine("comodines_semana = " + Comodines);
        sb.AppendLine("; medidas corporales que se apuntan en el pesaje (en cm, separadas por comas)");
        sb.AppendLine("medidas = " + string.Join(", ", Medidas.Select(Limpio).Select(x => x.Replace(",", " "))));
        sb.AppendLine();
        sb.AppendLine("[tareas]");
        sb.AppendLine("; tarea = tipo | nombre | parámetro");
        sb.AppendLine(";   simple                       -> se marca con un clic");
        sb.AppendLine(";   temporizador | nombre | 10   -> minutos reales");
        sb.AppendLine(";   foto                         -> abre la Cámara y espera una foto nueva");
        sb.AppendLine(";   texto        | nombre | 30   -> palabras mínimas");
        sb.AppendLine(";   rutina                       -> ejercicios de [rutina] con progresión");
        sb.AppendLine(";   pesaje       | nombre | L    -> día de la semana en que toca pesarse (\"L foto\" = foto obligatoria)");
        foreach (Tarea t in Tareas)
            sb.AppendLine("tarea = " + t.Tipo + " | " + Limpio(t.Nombre) + (string.IsNullOrEmpty(t.Param) ? "" : " | " + Limpio(t.Param)));
        sb.AppendLine();
        sb.AppendLine("[rutina]");
        sb.AppendLine("; modo: igualar = no puedes bajar de tu último día · superar = hay que mejorar siempre");
        sb.AppendLine("modo = " + (EjercicioSuperar ? "superar" : "igualar"));
        sb.AppendLine("; ejercicio = nombre | unidad (reps, seg, kg...) | valor del primer día | cuánto sube cada día");
        foreach (Ejercicio e in Rutina)
            sb.AppendLine("ejercicio = " + Limpio(e.Nombre) + " | " + Limpio(e.Unidad) + " | " + Registros.Num(e.Inicial) + " | " + Registros.Num(e.Sube));
        sb.AppendLine();
        sb.AppendLine("[recordatorios]");
        sb.AppendLine("; a hora fija:      recordatorio = 14:00 | Comer sano");
        sb.AppendLine("; cada N minutos:   recordatorio = cada 60 | Beber agua | 09:00-22:00");
        foreach (Recordatorio r in Recordatorios)
            sb.AppendLine("recordatorio = " + r.Definicion + " | " + Limpio(r.Texto) + (r.Periodico ? " | " + r.Rango : ""));
        sb.AppendLine();
        sb.AppendLine("[frases]");
        sb.AppendLine("; frase = texto | autor   (se suman a las 102 incluidas)");
        foreach (Frase f in Frases) sb.AppendLine("frase = " + Limpio(f.Texto) + " | " + Limpio(f.Autor));
        return sb.ToString();
    }

    // Solo lo que está protegido (se aplica al día siguiente).
    public string HuellaProtegida()
    {
        StringBuilder sb = new StringBuilder();
        sb.Append(FormatoHora(Hora)).Append('|').Append(Dias).Append('|').Append(AvisoPrevio).Append('|').Append(BloquearAdministrador).Append('|').Append(Comodines).Append('\n');
        foreach (Tarea t in Tareas) sb.Append(t.Tipo).Append('|').Append(t.Nombre).Append('|').Append(t.Param).Append('\n');
        sb.Append("--").Append(EjercicioSuperar).Append('\n');
        foreach (Ejercicio e in Rutina) sb.Append(e.Nombre).Append('|').Append(e.Unidad).Append('|').Append(e.Inicial).Append('|').Append(e.Sube).Append('\n');
        return sb.ToString();
    }
}

// =============================================================================
//  ESTADO FIRMADO (estado.dat + copia en el registro, con HMAC-SHA256)
// =============================================================================

class Estado
{
    public long Secuencia;
    public long MaxVistoUtc;        // ticks UTC: el momento más tardío que hemos visto
    public long Desfase;            // ticks que hay que sumar al reloj si lo han atrasado
    public string Hoy = "";
    public string Inicio = "";
    public string ConfigActiva = "";
    public string HashEmergencia = "";
    public string Sal = "";
    public int MejorRacha;
    public HashSet<string> Hechas = new HashSet<string>();
    public SortedDictionary<string, char> Dias = new SortedDictionary<string, char>(StringComparer.Ordinal);
    public bool Manipulado;

    static byte[] Clave()
    {
        using (SHA256 sha = SHA256.Create())
            return sha.ComputeHash(Encoding.UTF8.GetBytes("BunkerDiario|v2|" + Environment.UserName + "|" + Environment.MachineName + "|q7#Lm!92xZ"));
    }

    static string Hmac(string s)
    {
        using (HMACSHA256 h = new HMACSHA256(Clave()))
            return BitConverter.ToString(h.ComputeHash(Encoding.UTF8.GetBytes(s))).Replace("-", "");
    }

    static string B64(string s) { return Convert.ToBase64String(Encoding.UTF8.GetBytes(s ?? "")); }
    static string DeB64(string s) { try { return Encoding.UTF8.GetString(Convert.FromBase64String(s)); } catch { return ""; } }

    string Cuerpo()
    {
        StringBuilder sb = new StringBuilder();
        sb.Append("version=2\n");
        sb.Append("secuencia=").Append(Secuencia).Append('\n');
        sb.Append("maxvisto=").Append(MaxVistoUtc).Append('\n');
        sb.Append("desfase=").Append(Desfase).Append('\n');
        sb.Append("hoy=").Append(Hoy).Append('\n');
        sb.Append("inicio=").Append(Inicio).Append('\n');
        sb.Append("mejor=").Append(MejorRacha).Append('\n');
        sb.Append("hash=").Append(HashEmergencia).Append('\n');
        sb.Append("sal=").Append(Sal).Append('\n');
        sb.Append("config=").Append(B64(ConfigActiva)).Append('\n');
        sb.Append("hechas=").Append(B64(string.Join("\n", Hechas))).Append('\n');
        sb.Append("dias=").Append(string.Join(",", Dias.Select(kv => kv.Key + ":" + kv.Value))).Append('\n');
        return sb.ToString();
    }

    public string Serializar() { string c = Cuerpo(); return c + "firma=" + Hmac(c) + "\n"; }

    static Estado Deserializar(string t)
    {
        if (string.IsNullOrEmpty(t)) return null;
        t = t.Replace("\r", "");
        int i = t.LastIndexOf("firma=", StringComparison.Ordinal);
        if (i < 0) return null;
        string cuerpo = t.Substring(0, i), firma = t.Substring(i + 6).Trim();
        string esperada = Hmac(cuerpo);
        int dif = firma.Length ^ esperada.Length;
        for (int k = 0; k < Math.Min(firma.Length, esperada.Length); k++) dif |= firma[k] ^ esperada[k];
        if (dif != 0) return null;

        Estado e = new Estado();
        foreach (string l in cuerpo.Split('\n'))
        {
            int eq = l.IndexOf('=');
            if (eq < 0) continue;
            string k = l.Substring(0, eq), v = l.Substring(eq + 1);
            switch (k)
            {
                case "secuencia": long.TryParse(v, out e.Secuencia); break;
                case "maxvisto": long.TryParse(v, out e.MaxVistoUtc); break;
                case "desfase": long.TryParse(v, out e.Desfase); break;
                case "hoy": e.Hoy = v; break;
                case "inicio": e.Inicio = v; break;
                case "mejor": int.TryParse(v, out e.MejorRacha); break;
                case "hash": e.HashEmergencia = v; break;
                case "sal": e.Sal = v; break;
                case "config": e.ConfigActiva = DeB64(v); break;
                case "hechas":
                    foreach (string h in DeB64(v).Split('\n')) if (h.Length > 0) e.Hechas.Add(h);
                    break;
                case "dias":
                    foreach (string par in v.Split(','))
                    {
                        int dp = par.IndexOf(':');
                        if (dp == 10 && par.Length == 12) e.Dias[par.Substring(0, 10)] = par[11];
                    }
                    break;
            }
        }
        return e;
    }

    public static Estado Cargar()
    {
        Estado a = null, b = null;
        bool habia = false;
        try
        {
            if (File.Exists(Rutas.Estado)) { habia = true; a = Deserializar(File.ReadAllText(Rutas.Estado, Encoding.UTF8)); }
        }
        catch { }
        try
        {
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Rutas.ClaveApp))
            {
                string s = k == null ? null : k.GetValue("Estado") as string;
                if (s != null) { habia = true; b = Deserializar(s); }
            }
        }
        catch { }
        Estado r = a == null ? b : (b == null ? a : (a.Secuencia >= b.Secuencia ? a : b));
        if (r == null) { r = new Estado(); r.Manipulado = habia; }
        return r;
    }

    public void Guardar()
    {
        Secuencia++;
        string t = Serializar();
        try
        {
            Rutas.Asegurar();
            string tmp = Rutas.Estado + ".tmp";
            File.WriteAllText(tmp, t, new UTF8Encoding(false));
            if (File.Exists(Rutas.Estado)) File.Replace(tmp, Rutas.Estado, null);
            else File.Move(tmp, Rutas.Estado);
        }
        catch
        {
            try { File.WriteAllText(Rutas.Estado, t, new UTF8Encoding(false)); } catch (Exception ex) { Log.Error(ex); }
        }
        try
        {
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Rutas.ClaveApp)) k.SetValue("Estado", t);
        }
        catch (Exception ex) { Log.Error(ex); }
    }
}

// =============================================================================
//  NÚCLEO: reglas del día, reloj protegido, rachas, configuración activa
// =============================================================================

static class Nucleo
{
    public static Config Activa;      // la que manda hoy (firmada)
    public static Config Deseada;     // la del config.ini (se aplica mañana)
    public static Estado E;
    public static string AvisoManipulacion;
    public static bool RelojAtrasado;

    static DateTime ultimoRaw;
    static Stopwatch cronometro;
    static DateTime mtimeConfig;
    static readonly CultureInfo es = new CultureInfo("es-ES");

    public static void Iniciar()
    {
        Rutas.Asegurar();
        E = Estado.Cargar();
        if (E.Manipulado)
            AvisoManipulacion = "Se detectó una manipulación del estado. La racha y el historial firmado se han reiniciado; tu código de emergencia se conserva.";
        // El código de emergencia tiene una copia aparte en el registro: si el estado se manipula o se borra,
        // el búnker sigue armado con el último código que creaste. Ningún código viene dentro del programa.
        if (string.IsNullOrEmpty(E.HashEmergencia)) RecuperarCodigo();
        else if (LeerCodigoGuardado() == null) GuardarCodigoAparte();

        RecargarDeseada(true);
        if (string.IsNullOrEmpty(E.ConfigActiva)) E.ConfigActiva = Deseada.Serializar();
        Activa = Config.Parsear(E.ConfigActiva);

        // Reloj: si al arrancar la hora es anterior a la última vista, alguien la atrasó.
        DateTime raw = DateTime.UtcNow;
        if (E.MaxVistoUtc > 0 && raw.Ticks < E.MaxVistoUtc - TimeSpan.FromMinutes(3).Ticks)
        {
            E.Desfase = E.MaxVistoUtc - raw.Ticks;
            RelojAtrasado = true;
        }
        else E.Desfase = 0;
        ultimoRaw = raw;
        cronometro = Stopwatch.StartNew();

        DateTime ahora = Ahora();
        if (E.Inicio == "") E.Inicio = Fecha(ahora);
        Revisar(ahora);
        E.Guardar();
    }

    public static string Fecha(DateTime d) { return d.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture); }
    public static DateTime DeFecha(string s) { return DateTime.ParseExact(s, "yyyy-MM-dd", CultureInfo.InvariantCulture); }
    public static string FechaLarga(DateTime d)
    {
        string s = d.ToString("dddd, d 'de' MMMM", es);
        return char.ToUpper(s[0]) + s.Substring(1);
    }
    public static string MesCorto(DateTime d) { return d.ToString("MMM", es).TrimEnd('.'); }

    // Hora "efectiva": nunca retrocede aunque atrasen el reloj de Windows.
    public static DateTime Ahora()
    {
        DateTime raw = DateTime.UtcNow;
        if (cronometro != null)
        {
            DateTime esperado = ultimoRaw + cronometro.Elapsed;
            double dif = (raw - esperado).TotalMinutes;
            if (dif < -3) { E.Desfase += (esperado - raw).Ticks; RelojAtrasado = true; }
            else if (dif > 3 && E.Desfase > 0) { E.Desfase = Math.Max(0, E.Desfase - (raw - esperado).Ticks); if (E.Desfase == 0) RelojAtrasado = false; }
            ultimoRaw = raw;
            cronometro.Restart();
        }
        long ef = raw.Ticks + E.Desfase;
        if (ef < E.MaxVistoUtc) ef = E.MaxVistoUtc;
        E.MaxVistoUtc = ef;
        return new DateTime(ef, DateTimeKind.Utc).ToLocalTime();
    }

    public static string Hoy { get { return E.Hoy; } }

    // Cambio de día: cierra el anterior y aplica la configuración pendiente.
    public static bool Revisar(DateTime ahora)
    {
        string hoy = Fecha(ahora);
        if (E.Hoy == hoy) return false;
        if (E.Hoy != "")
        {
            try
            {
                DateTime prev = DeFecha(E.Hoy);
                if (prev < ahora.Date && Activa.DiaActivo(prev) && !E.Dias.ContainsKey(E.Hoy) && Activa.TareasDe(prev).Count > 0 && !string.IsNullOrEmpty(E.HashEmergencia))
                {
                    E.Dias[E.Hoy] = 'F';
                    Registros.Historial(E.Hoy, "fallado", "no se completaron las tareas");
                }
            }
            catch { }
        }
        if (Deseada.HuellaProtegida() != Activa.HuellaProtegida())
        {
            E.ConfigActiva = Deseada.Serializar();
            Activa = Config.Parsear(E.ConfigActiva);
        }
        E.Hoy = hoy;
        E.Hechas.Clear();
        E.Guardar();
        return true;
    }

    public static List<Tarea> TareasDeHoy() { return Activa.TareasDe(Ahora()); }

    public static bool CodigoCreado { get { return !string.IsNullOrEmpty(E.HashEmergencia); } }
    public static bool DiaCerrado { get { return E.Dias.ContainsKey(E.Hoy); } }
    public static char EstadoHoy { get { char c; return E.Dias.TryGetValue(E.Hoy, out c) ? c : ' '; } }
    public static bool HoyActivo { get { return Activa.DiaActivo(Ahora()); } }

    public static bool BunkerPendiente(DateTime ahora)
    {
        return CodigoCreado && Activa.DiaActivo(ahora) && !DiaCerrado
            && ahora.TimeOfDay >= Activa.Hora && Activa.TareasDe(ahora).Count > 0;
    }

    public static bool PuedeAdelantar
    {
        get { return CodigoCreado && HoyActivo && !DiaCerrado && TareasDeHoy().Count > 0; }
    }

    public static bool Hecha(Tarea t) { return E.Hechas.Contains(t.Id); }

    // Devuelve true si con esta tarea se completa el día.
    public static bool MarcarHecha(Tarea t, string detalle)
    {
        DateTime ahora = Ahora();
        Revisar(ahora);
        E.Hechas.Add(t.Id);
        Registros.Tarea(t, detalle);
        List<Tarea> hoy = Activa.TareasDe(ahora);
        bool completo = hoy.All(x => E.Hechas.Contains(x.Id));
        if (completo && !DiaCerrado)
        {
            E.Dias[E.Hoy] = 'C';
            int r = Racha();
            if (r > E.MejorRacha) E.MejorRacha = r;
            Registros.Historial(E.Hoy, "completado", hoy.Count + " tareas");
        }
        E.Guardar();
        return completo;
    }

    public static void SaltarDia()
    {
        Revisar(Ahora());
        E.Dias[E.Hoy] = 'S';
        Registros.Historial(E.Hoy, "saltado", "código de emergencia");
        E.Guardar();
    }

    public static int Racha()
    {
        DateTime d = Ahora().Date;
        DateTime inicio;
        try { inicio = DeFecha(E.Inicio); } catch { inicio = d; }
        int n = 0;
        for (int i = 0; i < 4000 && d >= inicio; i++, d = d.AddDays(-1))
        {
            string f = Fecha(d);
            char c;
            if (E.Dias.TryGetValue(f, out c))
            {
                if (c == 'C') { n++; continue; }
                if (c == 'W') continue;                 // comodín: no suma, pero no rompe
                break;
            }
            if (i == 0) continue;                       // hoy aún no ha terminado
            if (!Activa.DiaActivo(d)) continue;         // día libre: no rompe
            break;
        }
        return n;
    }

    public static int Contar(char c) { return E.Dias.Values.Count(x => x == c); }

    // ---- comodines ----

    public static int ComodinesRestantes()
    {
        DateTime lunes = Resumen.LunesDe(Ahora());
        int usados = 0;
        for (int i = 0; i < 7; i++)
        {
            char c;
            if (E.Dias.TryGetValue(Fecha(lunes.AddDays(i)), out c) && c == 'W') usados++;
        }
        return Math.Max(0, Activa.Comodines - usados);
    }

    public static bool PuedeUsarComodin { get { return PuedeAdelantar && ComodinesRestantes() > 0; } }

    public static void UsarComodin()
    {
        Revisar(Ahora());
        if (DiaCerrado || ComodinesRestantes() <= 0) return;
        E.Dias[E.Hoy] = 'W';
        Registros.Historial(E.Hoy, "comodín", "día de descanso");
        E.Guardar();
    }

    public static string HashCodigo(string codigo, string sal)
    {
        using (SHA256 sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(sal + "|" + (codigo ?? "").Trim()))).Replace("-", "");
    }

    // Códigos de la versión 1 (sin sal): SHA-256 del código en mayúsculas. Al cambiarlo desde Ajustes
    // pasa a SHA-256 con sal.

    static string LeerCodigoGuardado()
    {
        try
        {
            using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Rutas.ClaveApp))
            {
                string v = k == null ? null : k.GetValue("Codigo") as string;
                return string.IsNullOrEmpty(v) || v.IndexOf('|') < 0 || v.EndsWith("|") ? null : v;
            }
        }
        catch { return null; }
    }

    static void GuardarCodigoAparte()
    {
        try { using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Rutas.ClaveApp)) k.SetValue("Codigo", (E.Sal ?? "") + "|" + E.HashEmergencia); }
        catch (Exception ex) { Log.Error(ex); }
    }

    static void RecuperarCodigo()
    {
        string v = LeerCodigoGuardado();
        if (v == null) return;
        int i = v.IndexOf('|');
        E.Sal = v.Substring(0, i);
        E.HashEmergencia = v.Substring(i + 1);
        E.Guardar();
    }

    static string HashLegado(string codigo)
    {
        using (SHA256 sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes((codigo ?? "").Trim().ToUpperInvariant()))).Replace("-", "");
    }

    public static bool VerificarCodigo(string codigo)
    {
        if (!CodigoCreado || codigo == null) return false;
        string h = string.IsNullOrEmpty(E.Sal) ? HashLegado(codigo) : HashCodigo(codigo, E.Sal);
        return string.Equals(h, E.HashEmergencia, StringComparison.OrdinalIgnoreCase);
    }

    public static void EstablecerCodigo(string codigo)
    {
        byte[] b = new byte[16];
        using (RandomNumberGenerator rng = RandomNumberGenerator.Create()) rng.GetBytes(b);
        E.Sal = Convert.ToBase64String(b);
        E.HashEmergencia = HashCodigo(codigo, E.Sal);
        E.Guardar();
        GuardarCodigoAparte();
    }

    // ---- configuración deseada (config.ini) ----

    public static bool RecargarDeseada(bool forzar)
    {
        try
        {
            if (!File.Exists(Rutas.Config))
            {
                Deseada = Deseada ?? Config.PorDefecto();
                GuardarDeseada();
                return true;
            }
            DateTime m = File.GetLastWriteTimeUtc(Rutas.Config);
            if (!forzar && m == mtimeConfig) return false;
            mtimeConfig = m;
            Deseada = Config.Parsear(File.ReadAllText(Rutas.Config, Encoding.UTF8));
            return true;
        }
        catch (Exception ex)
        {
            Log.Error(ex);
            if (Deseada == null) Deseada = Config.PorDefecto();
            return false;
        }
    }

    public static void GuardarDeseada()
    {
        try
        {
            Rutas.Asegurar();
            File.WriteAllText(Rutas.Config, Deseada.Serializar(), new UTF8Encoding(true));
            mtimeConfig = File.GetLastWriteTimeUtc(Rutas.Config);
        }
        catch (Exception ex) { Log.Error(ex); }
    }

    public static bool HayPendientes { get { return Deseada.HuellaProtegida() != Activa.HuellaProtegida(); } }

    public static void AplicarYa()
    {
        E.ConfigActiva = Deseada.Serializar();
        Activa = Config.Parsear(E.ConfigActiva);
        E.Guardar();
    }

    // ---- arranque con Windows ----

    public static bool Autoarranque
    {
        get
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Rutas.ClaveRun))
                    return k != null && k.GetValue("BunkerDiario") != null;
            }
            catch { return false; }
        }
        set
        {
            try
            {
                using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Rutas.ClaveRun))
                {
                    if (value) k.SetValue("BunkerDiario", "\"" + Application.ExecutablePath + "\" --inicio");
                    else k.DeleteValue("BunkerDiario", false);
                }
            }
            catch (Exception ex) { Log.Error(ex); }
        }
    }
}

// =============================================================================
//  REGISTROS (CSV legibles en la carpeta "registros")
// =============================================================================

static class Registros
{
    static string Ruta(string nombre) { return Path.Combine(Rutas.Registros, nombre); }

    static string Campo(string s) { return (s ?? "").Replace(";", ",").Replace("\r", " ").Replace("\n", " ").Trim(); }

    public static void Agregar(string archivo, string cabecera, params string[] campos)
    {
        try
        {
            Rutas.Asegurar();
            string ruta = Ruta(archivo);
            bool nuevo = !File.Exists(ruta);
            using (StreamWriter w = new StreamWriter(ruta, true, new UTF8Encoding(true)))
            {
                if (nuevo) w.WriteLine(cabecera);
                w.WriteLine(string.Join(";", campos.Select(Campo)));
            }
        }
        catch (Exception ex) { Log.Error(ex); }
    }

    public static List<string[]> Leer(string archivo)
    {
        List<string[]> r = new List<string[]>();
        try
        {
            string ruta = Ruta(archivo);
            if (!File.Exists(ruta)) return r;
            bool primera = true;
            foreach (string l in File.ReadAllLines(ruta, Encoding.UTF8))
            {
                if (primera) { primera = false; continue; }
                if (l.Trim().Length > 0) r.Add(l.Split(';'));
            }
        }
        catch (Exception ex) { Log.Error(ex); }
        return r;
    }

    public static string Num(double v) { return v.ToString("0.##", CultureInfo.GetCultureInfo("es-ES")); }

    public static bool LeerNum(string s, out double v)
    {
        return double.TryParse((s ?? "").Trim().Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out v);
    }

    static string Ahora() { return Nucleo.Ahora().ToString("HH:mm"); }

    public static void Historial(string fecha, string resultado, string detalle)
    {
        Agregar("historial.csv", "fecha;hora;resultado;detalle", fecha, Ahora(), resultado, detalle);
    }

    public static void Tarea(Tarea t, string detalle)
    {
        Agregar("tareas.csv", "fecha;hora;tarea;tipo;detalle", Nucleo.Hoy, Ahora(), t.Nombre, t.Tipo, detalle);
    }

    public static void Ejercicio(string nombre, double valor, string unidad)
    {
        Agregar("ejercicio.csv", "fecha;ejercicio;valor;unidad", Nucleo.Hoy, nombre, Num(valor), unidad);
    }

    public static void Peso(double kg, string foto)
    {
        Agregar("peso.csv", "fecha;kg;foto", Nucleo.Hoy, Num(kg), foto ?? "");
    }

    public static List<KeyValuePair<DateTime, double>> Serie(string archivo, int colNombre, string nombre, int colValor)
    {
        // Un punto por día: el último valor registrado ese día.
        SortedDictionary<DateTime, double> d = new SortedDictionary<DateTime, double>();
        foreach (string[] f in Leer(archivo))
        {
            if (f.Length <= Math.Max(colValor, colNombre < 0 ? 0 : colNombre)) continue;
            if (colNombre >= 0 && !string.Equals(f[colNombre].Trim(), nombre, StringComparison.OrdinalIgnoreCase)) continue;
            DateTime fecha; double v;
            if (!DateTime.TryParseExact(f[0].Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out fecha)) continue;
            if (!LeerNum(f[colValor], out v)) continue;
            d[fecha] = v;
        }
        return d.ToList();
    }

    public static List<KeyValuePair<DateTime, double>> SerieEjercicio(string nombre) { return Serie("ejercicio.csv", 1, nombre, 2); }
    public static List<KeyValuePair<DateTime, double>> SeriePeso() { return Serie("peso.csv", -1, null, 1); }
    public static List<KeyValuePair<DateTime, double>> SerieMedida(string nombre) { return Serie("medidas.csv", 1, nombre, 2); }

    public static void Medida(string nombre, double cm)
    {
        Agregar("medidas.csv", "fecha;medida;cm", Nucleo.Hoy, nombre, Num(cm));
    }

    public static List<string> MedidasRegistradas()
    {
        return Leer("medidas.csv").Where(f => f.Length > 1).Select(f => f[1].Trim()).Where(s => s.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    public static List<Pesaje> Pesajes()
    {
        List<Pesaje> r = new List<Pesaje>();
        foreach (string[] f in Leer("peso.csv"))
        {
            DateTime fecha; double kg;
            if (f.Length < 2 || !DateTime.TryParseExact(f[0].Trim(), "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out fecha)) continue;
            if (!LeerNum(f[1], out kg)) continue;
            Pesaje p = new Pesaje();
            p.Fecha = fecha; p.Kg = kg; p.Foto = f.Length > 2 ? f[2].Trim() : "";
            r.Add(p);
        }
        return r.OrderBy(p => p.Fecha).ToList();
    }

    public static List<string> EjerciciosRegistrados()
    {
        return Leer("ejercicio.csv").Where(f => f.Length > 1).Select(f => f[1].Trim()).Where(s => s.Length > 0)
            .Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    public static string GuardarTexto(Tarea t, string texto)
    {
        try
        {
            Rutas.Asegurar();
            string ruta = Path.Combine(Rutas.Textos, Nucleo.Hoy + " - " + Rutas.NombreSeguro(t.Nombre) + ".txt");
            File.WriteAllText(ruta, t.Nombre + "\r\n" + Nucleo.FechaLarga(Nucleo.Ahora()) + "\r\n\r\n" + texto, new UTF8Encoding(true));
            return Path.GetFileName(ruta);
        }
        catch (Exception ex) { Log.Error(ex); return ""; }
    }
}

// =============================================================================
//  FOTOS: busca una foto nueva hecha con la app Cámara
// =============================================================================

static class Fotos
{
    static readonly Guid CameraRoll = new Guid("AB5FB87B-7CE2-4F83-915D-550846C9F2D3");
    static readonly string[] extensiones = { ".jpg", ".jpeg", ".png", ".heic", ".bmp" };

    static List<string> Carpetas()
    {
        List<string> r = new List<string>();
        string cr = W32.CarpetaConocida(CameraRoll);
        if (cr != null) r.Add(cr);
        string pics = Environment.GetFolderPath(Environment.SpecialFolder.MyPictures);
        r.Add(Path.Combine(pics, "Camera Roll"));
        r.Add(Path.Combine(pics, "Álbum de cámara"));
        string od = Environment.GetEnvironmentVariable("OneDrive");
        if (!string.IsNullOrEmpty(od))
        {
            r.Add(Path.Combine(od, "Imágenes", "Álbum de cámara"));
            r.Add(Path.Combine(od, "Pictures", "Camera Roll"));
        }
        return r.Where(Directory.Exists).Distinct(StringComparer.OrdinalIgnoreCase).ToList();
    }

    public static string BuscarNueva(DateTime desde)
    {
        DateTime limite = desde.AddSeconds(-3);
        foreach (string c in Carpetas())
        {
            try
            {
                foreach (string f in Directory.EnumerateFiles(c, "*", SearchOption.AllDirectories))
                {
                    if (!extensiones.Contains(Path.GetExtension(f).ToLowerInvariant())) continue;
                    FileInfo fi = new FileInfo(f);
                    if (fi.CreationTime < limite && fi.LastWriteTime < limite) continue;
                    if (fi.Length == 0) continue;
                    try { using (FileStream fs = File.Open(f, FileMode.Open, FileAccess.Read, FileShare.Read)) { } }
                    catch { continue; }   // aún se está escribiendo
                    return f;
                }
            }
            catch { }
        }
        return null;
    }

    // Copia la foto a registros\fotos ya girada según el EXIF y reducida a 1600 px como mucho.
    public static string Guardar(string origen, string nombre)
    {
        string baseNombre = Nucleo.Hoy + "_" + Nucleo.Ahora().ToString("HHmmss") + "_" + Rutas.NombreSeguro(nombre);
        try
        {
            Rutas.Asegurar();
            string dest = Path.Combine(Rutas.Fotos, baseNombre + ".jpg");
            using (Bitmap b = Cargar(origen, 1600))
            {
                ImageCodecInfo jpg = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
                using (EncoderParameters ep = new EncoderParameters(1))
                {
                    ep.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 88L);
                    b.Save(dest, jpg, ep);
                }
            }
            return Path.GetFileName(dest);
        }
        catch (Exception ex)
        {
            Log.Error(ex);
            try
            {
                string dest = Path.Combine(Rutas.Fotos, baseNombre + Path.GetExtension(origen));
                File.Copy(origen, dest, true);
                return Path.GetFileName(dest);
            }
            catch { return ""; }
        }
    }

    // Carga una imagen sin bloquear el archivo, aplicando la orientación EXIF y reduciéndola.
    static Bitmap Cargar(string ruta, int maximo)
    {
        using (FileStream fs = new FileStream(ruta, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
        using (Image img = Image.FromStream(fs, false, false))
        {
            RotateFlipType giro = RotateFlipType.RotateNoneFlipNone;
            if (img.PropertyIdList.Contains(0x0112))
            {
                switch (img.GetPropertyItem(0x0112).Value[0])
                {
                    case 2: giro = RotateFlipType.RotateNoneFlipX; break;
                    case 3: giro = RotateFlipType.Rotate180FlipNone; break;
                    case 4: giro = RotateFlipType.Rotate180FlipX; break;
                    case 5: giro = RotateFlipType.Rotate90FlipX; break;
                    case 6: giro = RotateFlipType.Rotate90FlipNone; break;
                    case 7: giro = RotateFlipType.Rotate270FlipX; break;
                    case 8: giro = RotateFlipType.Rotate270FlipNone; break;
                }
            }
            double s = Math.Min(1.0, (double)maximo / Math.Max(img.Width, img.Height));
            int w = Math.Max(1, (int)(img.Width * s)), h = Math.Max(1, (int)(img.Height * s));
            Bitmap b = new Bitmap(w, h);
            using (Graphics g = Graphics.FromImage(b))
            {
                g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                g.DrawImage(img, 0, 0, w, h);
            }
            if (giro != RotateFlipType.RotateNoneFlipNone) b.RotateFlip(giro);
            return b;
        }
    }

    public static Image Miniatura(string ruta, int maximo)
    {
        try { return ruta == null || !File.Exists(ruta) ? null : Cargar(ruta, maximo); }
        catch (Exception ex) { Log.Error(ex); return null; }
    }

    public static void CerrarCamara()
    {
        try
        {
            foreach (Process p in Process.GetProcessesByName("WindowsCamera"))
            {
                try { if (!p.CloseMainWindow()) p.Kill(); } catch { try { p.Kill(); } catch { } }
                p.Dispose();
            }
        }
        catch { }
    }
}

// =============================================================================
//  FRASES: 102 incluidas + las tuyas, en rotación barajada sin repetir
// =============================================================================

static class Frases
{
    public static readonly string[][] Incluidas =
    {
        // --- Personas reales ---
        new[] { "Somos lo que hacemos repetidamente. La excelencia, entonces, no es un acto, sino un hábito.", "Will Durant, sobre Aristóteles" },
        new[] { "No es que tengamos poco tiempo, es que perdemos mucho.", "Séneca" },
        new[] { "La suerte es lo que sucede cuando la preparación se encuentra con la oportunidad.", "Séneca" },
        new[] { "Tienes poder sobre tu mente, no sobre los acontecimientos. Date cuenta de esto y encontrarás la fuerza.", "Marco Aurelio" },
        new[] { "El impedimento a la acción hace avanzar la acción. Lo que se interpone en el camino se convierte en el camino.", "Marco Aurelio" },
        new[] { "No pierdas más tiempo discutiendo cómo debe ser un buen hombre. Sé uno.", "Marco Aurelio" },
        new[] { "No expliques tu filosofía. Encárnala.", "Epicteto" },
        new[] { "Ningún hombre es libre si no es dueño de sí mismo.", "Epicteto" },
        new[] { "Odiaba cada minuto de entrenamiento, pero me decía: no abandones. Sufre ahora y vive el resto de tu vida como un campeón.", "Muhammad Ali" },
        new[] { "No cuentes los días, haz que los días cuenten.", "Muhammad Ali" },
        new[] { "No temo al hombre que ha practicado diez mil patadas una vez, sino al que ha practicado una patada diez mil veces.", "Bruce Lee" },
        new[] { "Sé agua, amigo mío.", "Bruce Lee" },
        new[] { "Saber no es suficiente, hay que aplicarlo. Querer no es suficiente, hay que hacerlo.", "Bruce Lee" },
        new[] { "La fuerza no viene de ganar. Tus luchas desarrollan tu fuerza.", "Arnold Schwarzenegger" },
        new[] { "Las últimas tres o cuatro repeticiones son las que hacen crecer el músculo: las del dolor.", "Arnold Schwarzenegger" },
        new[] { "He fallado una y otra vez en mi vida. Por eso tengo éxito.", "Michael Jordan" },
        new[] { "Algunas personas quieren que algo ocurra, otras sueñan con que ocurra, otras hacen que ocurra.", "Michael Jordan" },
        new[] { "El éxito no es un accidente: es trabajo duro, perseverancia, aprendizaje, sacrificio y, sobre todo, amor por lo que haces.", "Pelé" },
        new[] { "Si tienes miedo de fallar, probablemente fallarás.", "Kobe Bryant" },
        new[] { "El genio es un uno por ciento de inspiración y un noventa y nueve por ciento de transpiración.", "Thomas Edison" },
        new[] { "No he fracasado. He encontrado diez mil formas que no funcionan.", "Thomas Edison" },
        new[] { "Tanto si crees que puedes como si crees que no puedes, tienes razón.", "Henry Ford" },
        new[] { "La disciplina es el puente entre las metas y los logros.", "Jim Rohn" },
        new[] { "Todos debemos sufrir uno de dos dolores: el de la disciplina o el del arrepentimiento.", "Jim Rohn" },
        new[] { "Cuida tu cuerpo. Es el único lugar que tienes para vivir.", "Jim Rohn" },
        new[] { "No dejes para mañana lo que puedas hacer hoy.", "Benjamin Franklin" },
        new[] { "El secreto para salir adelante es empezar.", "Mark Twain" },
        new[] { "La inspiración existe, pero tiene que encontrarte trabajando.", "Pablo Picasso" },
        new[] { "La vida es como montar en bicicleta: para mantener el equilibrio hay que seguir moviéndose.", "Albert Einstein" },
        new[] { "Si estás atravesando el infierno, sigue caminando.", "Winston Churchill" },
        new[] { "No importa lo despacio que vayas, siempre que no te detengas.", "Confucio" },
        new[] { "Un viaje de mil leguas comienza con un solo paso.", "Lao Tse" },
        new[] { "Quien tiene un porqué para vivir puede soportar casi cualquier cómo.", "Friedrich Nietzsche" },
        new[] { "Lo que no me mata me hace más fuerte.", "Friedrich Nietzsche" },
        new[] { "Siempre parece imposible hasta que se hace.", "Nelson Mandela" },
        new[] { "Haz lo que puedas, con lo que tengas, donde estés.", "Theodore Roosevelt" },
        new[] { "La perfección no es alcanzable, pero si la perseguimos podemos alcanzar la excelencia.", "Vince Lombardi" },
        new[] { "Caminante, no hay camino, se hace camino al andar.", "Antonio Machado" },
        new[] { "El que lee mucho y anda mucho, ve mucho y sabe mucho.", "Miguel de Cervantes" },
        new[] { "El comienzo es la parte más importante del trabajo.", "Platón" },
        new[] { "Lo que pensamos, en eso nos convertimos.", "Buda" },
        new[] { "Cuando tu mente te dice que has terminado, solo estás al 40 % de lo que eres capaz.", "David Goggins" },
        new[] { "Nadie va a venir a salvarte. Depende de ti.", "David Goggins" },
        new[] { "La disciplina es libertad.", "Jocko Willink" },
        new[] { "No subes al nivel de tus metas, caes al nivel de tus sistemas.", "James Clear" },
        new[] { "Cada acción que realizas es un voto por el tipo de persona que quieres llegar a ser.", "James Clear" },
        new[] { "La mejor forma de predecir el futuro es crearlo.", "Peter Drucker" },
        new[] { "Nuestra mayor gloria no está en no caer nunca, sino en levantarnos cada vez que caemos.", "Oliver Goldsmith" },
        new[] { "La motivación es lo que te pone en marcha. El hábito es lo que hace que sigas.", "Jim Ryun" },
        new[] { "Disciplina es hacer lo que odias como si lo amaras.", "Mike Tyson" },
        new[] { "Todo el mundo tiene un plan hasta que le dan un puñetazo en la boca.", "Mike Tyson" },
        new[] { "Si no te gusta algo, cámbialo. Si no puedes cambiarlo, cambia tu actitud.", "Maya Angelou" },
        new[] { "Mente sana en cuerpo sano.", "Juvenal" },
        new[] { "La duda mata más sueños que el fracaso.", "Suzy Kassem" },
        new[] { "Lo que obtienes al alcanzar tus metas no es tan importante como en quién te conviertes al alcanzarlas.", "Zig Ziglar" },
        new[] { "Caer está permitido. Levantarse es obligatorio.", "Proverbio ruso" },
        new[] { "El hombre que mueve montañas comienza cargando pequeñas piedras.", "Proverbio chino" },
        new[] { "Quien quiere hacer algo encuentra un medio; quien no quiere, encuentra una excusa.", "Proverbio árabe" },
        new[] { "El mejor momento para plantar un árbol fue hace veinte años. El segundo mejor momento es ahora.", "Proverbio chino" },
        new[] { "Tu cuerpo puede aguantar casi cualquier cosa. Es a tu mente a la que tienes que convencer.", "Anónimo" },
        new[] { "El único entrenamiento malo es el que no hiciste.", "Anónimo" },

        // --- Cine ---
        new[] { "No importa lo fuerte que golpees, sino lo fuerte que pueden golpearte y seguir avanzando.", "Rocky Balboa · Rocky Balboa" },
        new[] { "Un paso cada vez, un golpe cada vez, un asalto cada vez.", "Rocky Balboa · Creed" },
        new[] { "Hazlo o no lo hagas, pero no lo intentes.", "Yoda · El Imperio contraataca" },
        new[] { "Todo lo que tenemos que decidir es qué hacer con el tiempo que se nos ha dado.", "Gandalf · La Comunidad del Anillo" },
        new[] { "Son nuestras elecciones las que muestran lo que somos, mucho más que nuestras habilidades.", "Albus Dumbledore · Harry Potter" },
        new[] { "¿Por qué nos caemos? Para aprender a levantarnos.", "Thomas Wayne · Batman Begins" },
        new[] { "Lo que hacemos en la vida tiene su eco en la eternidad.", "Máximo · Gladiator" },
        new[] { "No dejes que nadie te diga que no puedes hacer algo. Ni siquiera yo.", "Chris Gardner · En busca de la felicidad" },
        new[] { "Carpe diem. Aprovechad el día, chicos. Haced que vuestras vidas sean extraordinarias.", "John Keating · El club de los poetas muertos" },
        new[] { "El ayer es historia, el mañana es un misterio, pero el hoy es un regalo: por eso se llama presente.", "Maestro Oogway · Kung Fu Panda" },
        new[] { "O te dedicas a vivir o te dedicas a morir.", "Andy Dufresne · Cadena perpetua" },
        new[] { "Un gran poder conlleva una gran responsabilidad.", "Tío Ben · Spider-Man" },
        new[] { "Hay una diferencia entre conocer el camino y andar el camino.", "Morfeo · Matrix" },
        new[] { "La vida es un juego de centímetros.", "Tony D'Amato · Un domingo cualquiera" },
        new[] { "Nunca guardé nada para la vuelta.", "Vincent · Gattaca" },
        new[] { "Todos los hombres mueren, pero no todos viven de verdad.", "William Wallace · Braveheart" },
        new[] { "Sigue nadando, sigue nadando.", "Dory · Buscando a Nemo" },
        new[] { "El pasado puede doler, pero puedes huir de él o aprender de él.", "Rafiki · El rey león" },

        // --- Anime ---
        new[] { "El trabajo duro nunca traiciona.", "Genji Kamogawa · Hajime no Ippo" },
        new[] { "Un trabajador incansable puede superar a un genio.", "Rock Lee · Naruto" },
        new[] { "No pienso rendirme ni retirar mi palabra. ¡Ese es mi camino ninja!", "Naruto Uzumaki · Naruto" },
        new[] { "Un ninja es aquel que resiste.", "Jiraiya · Naruto" },
        new[] { "Levántate y camina. Sigue adelante. Tienes dos buenas piernas.", "Edward Elric · Fullmetal Alchemist" },
        new[] { "Cree en el tú que cree en ti.", "Kamina · Tengen Toppa Gurren Lagann" },
        new[] { "Cien flexiones, cien abdominales, cien sentadillas y diez kilómetros corriendo. Todos los días.", "Saitama · One Punch Man" },
        new[] { "Si ganas, vives. Si pierdes, mueres. Si no luchas, no puedes ganar.", "Eren Jaeger · Ataque a los titanes" },
        new[] { "Enciende tu corazón.", "Kyojuro Rengoku · Guardianes de la noche" },
        new[] { "Si no te arriesgas, no puedes crear un futuro.", "Monkey D. Luffy · One Piece" },
        new[] { "Disfruta de los pequeños desvíos. Ahí encontrarás cosas más valiosas que lo que buscabas.", "Ging Freecss · Hunter × Hunter" },
        new[] { "¡Ve más allá! ¡Plus Ultra!", "All Might · My Hero Academia" },

        // --- Videojuegos ---
        new[] { "No lo sientas. Sé mejor.", "Kratos · God of War" },
        new[] { "Desgarra y destroza hasta que esté hecho.", "Doom Slayer · DOOM" },
        new[] { "La duda es la derrota.", "Isshin Ashina · Sekiro" },
        new[] { "Un hombre elige, un esclavo obedece.", "Andrew Ryan · BioShock" },
        new[] { "Señor, terminando esta pelea.", "Jefe Maestro · Halo 3" },
        new[] { "Estás lleno de determinación.", "Undertale" },
        new[] { "Es peligroso ir solo. Toma esto.", "Anciano · The Legend of Zelda" },
        new[] { "Esta es tu historia. Escríbela tú.", "Auron · Final Fantasy X" },
        new[] { "Alabado sea el sol.", "Solaire de Astora · Dark Souls" },
        new[] { "Solo respira. Una pluma flotando arriba y abajo.", "Madeline · Celeste" },
        new[] { "¡Allá vamos!", "Mario · Super Mario 64" },
    };

    public static List<Frase> Todas()
    {
        List<Frase> r = Incluidas.Select(f => new Frase(f[0], f[1])).ToList();
        if (Nucleo.Deseada != null) r.AddRange(Nucleo.Deseada.Frases.Where(f => f.Texto.Trim().Length > 0));
        return r;
    }

    static Frase cache; static string cacheFecha;

    // frases.dat:  línea 1 = fecha, línea 2 = frase de hoy (texto|autor), resto = textos ya usados
    public static Frase DeHoy()
    {
        string hoy = Nucleo.Hoy;
        if (cache != null && cacheFecha == hoy) return cache;
        List<Frase> todas = Todas();
        List<string> lineas = new List<string>();
        try { if (File.Exists(Rutas.FrasesDat)) lineas = File.ReadAllLines(Rutas.FrasesDat, Encoding.UTF8).ToList(); } catch { }

        if (lineas.Count >= 2 && lineas[0] == hoy)
        {
            int p = lineas[1].IndexOf('|');
            cache = p < 0 ? new Frase(lineas[1], "") : new Frase(lineas[1].Substring(0, p), lineas[1].Substring(p + 1));
            cacheFecha = hoy;
            return cache;
        }

        HashSet<string> usadas = new HashSet<string>(lineas.Skip(2));
        List<Frase> libres = todas.Where(f => !usadas.Contains(f.Texto)).ToList();
        if (libres.Count == 0) { usadas.Clear(); libres = todas; }
        Frase elegida = libres[new Random().Next(libres.Count)];
        usadas.Add(elegida.Texto);
        try
        {
            List<string> salida = new List<string> { hoy, elegida.Texto + "|" + elegida.Autor };
            salida.AddRange(usadas);
            File.WriteAllLines(Rutas.FrasesDat, salida, new UTF8Encoding(false));
        }
        catch (Exception ex) { Log.Error(ex); }
        cache = elegida; cacheFecha = hoy;
        return elegida;
    }

    public static int Restantes()
    {
        try
        {
            if (!File.Exists(Rutas.FrasesDat)) return Todas().Count;
            HashSet<string> usadas = new HashSet<string>(File.ReadAllLines(Rutas.FrasesDat, Encoding.UTF8).Skip(2));
            return Todas().Count(f => !usadas.Contains(f.Texto));
        }
        catch { return Todas().Count; }
    }
}

// =============================================================================
//  CONTROLES DIBUJADOS A MANO
// =============================================================================

class ControlPintado : Control
{
    public ControlPintado()
    {
        SetStyle(ControlStyles.UserPaint | ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer |
                 ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true);
        ForeColor = Tema.Texto;
        Font = Tema.Normal;
    }

    protected Color FondoPadre { get { return Parent != null ? Parent.BackColor : Tema.Fondo; } }
}

class Boton : ControlPintado
{
    public enum Estilo { Primario, Secundario, Peligro, Fantasma, Exito }
    public Estilo Tipo;
    public string Icono;
    bool hover, pulsado;

    public Boton(string texto, Estilo tipo)
    {
        Text = texto; Tipo = tipo;
        Cursor = Cursors.Hand;
        Font = Tema.Negrita;
        Size = new Size(Math.Max(Tema.D(110), Tema.Medir(texto, Tema.Negrita).Width + Tema.D(40)), Tema.D(38));
    }

    public Boton(string texto, Estilo tipo, string icono) : this(texto, tipo)
    {
        Icono = icono;
        Width += Tema.D(22);
    }

    protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { hover = false; pulsado = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) { pulsado = true; Invalidate(); base.OnMouseDown(e); }
    protected override void OnMouseUp(MouseEventArgs e) { pulsado = false; Invalidate(); base.OnMouseUp(e); }
    protected override void OnEnabledChanged(EventArgs e) { Invalidate(); base.OnEnabledChanged(e); }
    protected override void OnTextChanged(EventArgs e) { Invalidate(); base.OnTextChanged(e); }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.Clear(FondoPadre);
        Color bg, fg = Color.White, borde = Color.Empty;
        switch (Tipo)
        {
            case Estilo.Primario: bg = hover ? Tema.AcentoClaro : Tema.Acento; break;
            case Estilo.Exito: bg = hover ? Tema.Mezcla(Tema.Verde, Color.White, 0.15) : Tema.Verde; break;
            case Estilo.Peligro: bg = hover ? Tema.Mezcla(Tema.Rojo, Color.White, 0.15) : Tema.Mezcla(Tema.Rojo, Tema.Tarjeta, 0.15); break;
            case Estilo.Fantasma: bg = hover ? Tema.Tarjeta2 : FondoPadre; fg = hover ? Tema.Texto : Tema.TextoSec; break;
            default: bg = hover ? Tema.Mezcla(Tema.Tarjeta2, Color.White, 0.06) : Tema.Tarjeta2; fg = Tema.Texto; borde = Tema.Borde; break;
        }
        if (pulsado) bg = Tema.Mezcla(bg, Color.Black, 0.15);
        if (!Enabled) { bg = Tema.Mezcla(FondoPadre, Tema.Tarjeta2, 0.7); fg = Tema.TextoTenue; borde = Color.Empty; }
        RectangleF r = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
        Tema.Rellenar(g, r, Tema.D(8), bg);
        if (!borde.IsEmpty) Tema.Contorno(g, r, Tema.D(8), borde, 1f);

        int anchoTexto = Tema.Medir(Text, Font).Width;
        int anchoIcono = Icono != null ? Tema.D(22) : 0;
        int x = (Width - anchoTexto - anchoIcono) / 2;
        if (Icono != null) Tema.Icono(g, Icono, Tema.Iconos, fg, new Rectangle(x, 0, Tema.D(18), Height));
        Tema.Escribir(g, Text, Font, fg, new Rectangle(x + anchoIcono, 0, anchoTexto + Tema.D(4), Height),
            TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.NoPadding);
    }
}

class Tarjeta : Panel
{
    public int Radio = 12;
    public Color Relleno = Tema.Tarjeta;
    public Color ColorBorde = Color.Empty;

    public Tarjeta()
    {
        DoubleBuffered = true;
        SetStyle(ControlStyles.ResizeRedraw | ControlStyles.OptimizedDoubleBuffer | ControlStyles.AllPaintingInWmPaint, true);
        BackColor = Tema.Tarjeta;
        ForeColor = Tema.Texto;
        Font = Tema.Normal;
    }

    protected override void OnPaintBackground(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.Clear(Parent != null ? Parent.BackColor : Tema.Fondo);
        RectangleF r = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
        Tema.Rellenar(g, r, Tema.D(Radio), Relleno);
        Tema.Contorno(g, r, Tema.D(Radio), ColorBorde.IsEmpty ? Tema.Mezcla(Relleno, Color.White, 0.05) : ColorBorde, 1f);
    }
}

static class UI
{
    public static Label Etiqueta(Control padre, string texto, Font f, Color c, int x, int y, int w, int h)
    {
        Label l = new Label();
        l.Text = texto; l.Font = f; l.ForeColor = c; l.AutoSize = false; l.UseMnemonic = false;
        l.SetBounds(x, y, w, h);
        l.BackColor = padre.BackColor;
        l.AutoEllipsis = true;
        padre.Controls.Add(l);
        return l;
    }

    public static Label Etiqueta(Control padre, string texto, Font f, Color c, int x, int y, int w, int h, AnchorStyles anclas)
    {
        Label l = Etiqueta(padre, texto, f, c, x, y, w, h);
        l.Anchor = anclas;
        return l;
    }

    public static int Palabras(string s)
    {
        return (s ?? "").Split(new[] { ' ', '\t', '\r', '\n', ',', '.', ';', ':' }, StringSplitOptions.RemoveEmptyEntries)
            .Count(p => p.Any(char.IsLetterOrDigit));
    }
}

class CajaTexto : ControlPintado
{
    public TextBox Caja;
    bool foco;
    public event EventHandler Cambio;

    public CajaTexto(bool multilinea)
    {
        Cursor = Cursors.IBeam;
        Caja = new TextBox();
        Caja.BorderStyle = BorderStyle.None;
        Caja.BackColor = Tema.Entrada;
        Caja.ForeColor = Tema.Texto;
        Caja.Font = Tema.Normal;
        Caja.Multiline = multilinea;
        if (multilinea) { Caja.ScrollBars = ScrollBars.None; Caja.AcceptsReturn = true; Caja.WordWrap = true; }
        Caja.GotFocus += delegate { foco = true; Invalidate(); };
        Caja.LostFocus += delegate { foco = false; Invalidate(); };
        Caja.TextChanged += delegate { if (Cambio != null) Cambio(this, EventArgs.Empty); };
        Controls.Add(Caja);
        Size = new Size(Tema.D(200), Tema.D(36));
    }

    public override string Text
    {
        get { return Caja == null ? base.Text : Caja.Text; }
        set { if (Caja == null) base.Text = value; else Caja.Text = value; }
    }

    public bool Contrasena { set { Caja.UseSystemPasswordChar = value; } }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        int m = Tema.D(10);
        if (Caja.Multiline) Caja.SetBounds(m, Tema.D(8), Math.Max(10, Width - 2 * m), Math.Max(10, Height - Tema.D(16)));
        else Caja.SetBounds(m, (Height - Caja.PreferredHeight) / 2 + 1, Math.Max(10, Width - 2 * m), Caja.PreferredHeight);
    }

    protected override void OnClick(EventArgs e) { Caja.Focus(); base.OnClick(e); }
    protected override void OnGotFocus(EventArgs e) { Caja.Focus(); base.OnGotFocus(e); }

    protected override void OnPaint(PaintEventArgs e)
    {
        e.Graphics.Clear(FondoPadre);
        RectangleF r = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
        Tema.Rellenar(e.Graphics, r, Tema.D(7), Tema.Entrada);
        Tema.Contorno(e.Graphics, r, Tema.D(7), foco ? Tema.Acento : Tema.Borde, foco ? 1.5f : 1f);
    }
}

class Interruptor : ControlPintado
{
    bool activo;
    public event EventHandler Cambio;
    public Interruptor() { Cursor = Cursors.Hand; Size = new Size(Tema.D(46), Tema.D(26)); }
    public bool Activo { get { return activo; } set { activo = value; Invalidate(); } }

    protected override void OnClick(EventArgs e)
    {
        activo = !activo; Invalidate();
        if (Cambio != null) Cambio(this, EventArgs.Empty);
        base.OnClick(e);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.Clear(FondoPadre);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        RectangleF r = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
        Tema.Rellenar(g, r, r.Height / 2, activo ? Tema.Acento : Tema.Tarjeta2);
        if (!activo) Tema.Contorno(g, r, r.Height / 2, Tema.Borde, 1f);
        float d = Height - Tema.D(8);
        float x = activo ? Width - d - Tema.D(4) : Tema.D(4);
        using (SolidBrush b = new SolidBrush(Color.White)) g.FillEllipse(b, x, Tema.D(4), d, d);
    }
}

class ChipsDias : ControlPintado
{
    public string Dias = "LMXJVSD";
    public ChipsDias() { Cursor = Cursors.Hand; Size = new Size(Tema.D(7 * 42), Tema.D(36)); }

    Rectangle Chip(int i) { int w = Tema.D(36); return new Rectangle(i * Tema.D(42), (Height - w) / 2, w, w); }

    protected override void OnMouseClick(MouseEventArgs e)
    {
        for (int i = 0; i < 7; i++)
        {
            if (!Chip(i).Contains(e.Location)) continue;
            char c = Config.LetrasDias[i];
            string nuevo = Dias.IndexOf(c) >= 0 ? Dias.Replace(c.ToString(), "") : Dias + c;
            Dias = new string(Config.LetrasDias.Where(ch => nuevo.IndexOf(ch) >= 0).ToArray());
            Invalidate();
        }
        base.OnMouseClick(e);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.Clear(FondoPadre);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        for (int i = 0; i < 7; i++)
        {
            Rectangle r = Chip(i);
            bool on = Dias.IndexOf(Config.LetrasDias[i]) >= 0;
            using (SolidBrush b = new SolidBrush(on ? Tema.Acento : Tema.Tarjeta2)) g.FillEllipse(b, r);
            Tema.Escribir(g, Config.LetrasDias[i].ToString(), Tema.Negrita, on ? Color.White : Tema.TextoSec, r,
                TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        }
    }
}

class Desplegable : ComboBox
{
    public Desplegable()
    {
        DropDownStyle = ComboBoxStyle.DropDownList;
        FlatStyle = FlatStyle.Flat;
        DrawMode = DrawMode.OwnerDrawFixed;
        BackColor = Tema.Entrada;
        ForeColor = Tema.Texto;
        Font = Tema.Normal;
        ItemHeight = Tema.D(24);
        IntegralHeight = false;
        MaxDropDownItems = 12;
    }

    protected override void OnDrawItem(DrawItemEventArgs e)
    {
        bool sel = (e.State & DrawItemState.Selected) != 0 && (e.State & DrawItemState.ComboBoxEdit) == 0;
        using (SolidBrush b = new SolidBrush(sel ? Tema.Acento : Tema.Entrada)) e.Graphics.FillRectangle(b, e.Bounds);
        if (e.Index >= 0)
            TextRenderer.DrawText(e.Graphics, Items[e.Index].ToString(), Font,
                new Rectangle(e.Bounds.X + Tema.D(6), e.Bounds.Y, e.Bounds.Width - Tema.D(6), e.Bounds.Height),
                sel ? Color.White : Tema.Texto, TextFormatFlags.VerticalCenter | TextFormatFlags.Left | TextFormatFlags.EndEllipsis);
    }
}

// Lista de filas con iconos y acciones (subir, bajar, editar, borrar).
class Fila
{
    public string Icono, Titulo, Subtitulo;
    public Color ColorIcono = Tema.AcentoClaro;
    public Fila(string icono, string titulo, string subtitulo) { Icono = icono; Titulo = titulo; Subtitulo = subtitulo; }
    public Fila(string icono, string titulo, string subtitulo, Color c) : this(icono, titulo, subtitulo) { ColorIcono = c; }
}

class ListaFilas : ControlPintado
{
    public List<Fila> Filas = new List<Fila>();
    public bool Reordenar = true, Editar = true, Borrar = true;
    public string TextoVacio = "Nada por aquí todavía.";
    public Action<int> AlEditar, AlBorrar, AlSubir, AlBajar;
    int hoverFila = -1, hoverAccion = -1;

    int AltoFila { get { return Tema.D(56); } }
    int Hueco { get { return Tema.D(8); } }

    public void Ajustar()
    {
        Height = Filas.Count == 0 ? Tema.D(48) : Filas.Count * (AltoFila + Hueco) - Hueco;
        Invalidate();
    }

    List<string> Acciones()
    {
        List<string> a = new List<string>();
        if (Reordenar) { a.Add("subir"); a.Add("bajar"); }
        if (Editar) a.Add("editar");
        if (Borrar) a.Add("borrar");
        return a;
    }

    Rectangle RectFila(int i) { return new Rectangle(0, i * (AltoFila + Hueco), Width - 1, AltoFila); }

    Rectangle RectAccion(int fila, int k, int total)
    {
        Rectangle f = RectFila(fila);
        int s = Tema.D(32);
        return new Rectangle(f.Right - Tema.D(10) - (total - k) * (s + Tema.D(4)), f.Y + (f.Height - s) / 2, s, s);
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        int hf = -1, ha = -1;
        List<string> acc = Acciones();
        for (int i = 0; i < Filas.Count; i++)
        {
            if (!RectFila(i).Contains(e.Location)) continue;
            hf = i;
            for (int k = 0; k < acc.Count; k++) if (RectAccion(i, k, acc.Count).Contains(e.Location)) ha = k;
        }
        if (hf != hoverFila || ha != hoverAccion) { hoverFila = hf; hoverAccion = ha; Cursor = ha >= 0 ? Cursors.Hand : Cursors.Default; Invalidate(); }
        base.OnMouseMove(e);
    }

    protected override void OnMouseLeave(EventArgs e) { hoverFila = hoverAccion = -1; Invalidate(); base.OnMouseLeave(e); }

    protected override void OnMouseClick(MouseEventArgs e)
    {
        List<string> acc = Acciones();
        for (int i = 0; i < Filas.Count; i++)
            for (int k = 0; k < acc.Count; k++)
                if (RectAccion(i, k, acc.Count).Contains(e.Location))
                {
                    Action<int> a = acc[k] == "subir" ? AlSubir : acc[k] == "bajar" ? AlBajar : acc[k] == "editar" ? AlEditar : AlBorrar;
                    if (a != null) a(i);
                    return;
                }
        base.OnMouseClick(e);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.Clear(FondoPadre);
        if (Filas.Count == 0)
        {
            Tema.Escribir(g, TextoVacio, Tema.Normal, Tema.TextoTenue, ClientRectangle);
            return;
        }
        List<string> acc = Acciones();
        for (int i = 0; i < Filas.Count; i++)
        {
            Rectangle r = RectFila(i);
            Tema.Rellenar(g, r, Tema.D(9), i == hoverFila ? Tema.Mezcla(Tema.Tarjeta2, Color.White, 0.04) : Tema.Tarjeta2);
            Fila f = Filas[i];
            int s = Tema.D(34);
            Rectangle ri = new Rectangle(r.X + Tema.D(12), r.Y + (r.Height - s) / 2, s, s);
            Tema.Rellenar(g, ri, Tema.D(8), Color.FromArgb(40, f.ColorIcono));
            Tema.Icono(g, f.Icono ?? Glifo.Check, Tema.Iconos, f.ColorIcono, ri);
            int xt = ri.Right + Tema.D(12);
            int wt = r.Width - xt - Tema.D(12) - acc.Count * Tema.D(36);
            if (string.IsNullOrEmpty(f.Subtitulo))
                Tema.Escribir(g, f.Titulo, Tema.Negrita, Tema.Texto, new Rectangle(xt, r.Y, wt, r.Height));
            else
            {
                Tema.Escribir(g, f.Titulo, Tema.Negrita, Tema.Texto, new Rectangle(xt, r.Y + Tema.D(7), wt, Tema.D(22)));
                Tema.Escribir(g, f.Subtitulo, Tema.Pequena, Tema.TextoSec, new Rectangle(xt, r.Y + Tema.D(28), wt, Tema.D(20)));
            }
            if (i != hoverFila && acc.Count > 0) continue;
            for (int k = 0; k < acc.Count; k++)
            {
                Rectangle ra = RectAccion(i, k, acc.Count);
                bool h = i == hoverFila && k == hoverAccion;
                if (h) Tema.Rellenar(g, ra, Tema.D(7), acc[k] == "borrar" ? Color.FromArgb(60, Tema.Rojo) : Tema.Borde);
                string gl = acc[k] == "subir" ? Glifo.Arriba : acc[k] == "bajar" ? Glifo.Abajo : acc[k] == "editar" ? Glifo.Editar : Glifo.Borrar;
                Tema.Icono(g, gl, Tema.Iconos, h ? (acc[k] == "borrar" ? Tema.Rojo : Tema.Texto) : Tema.TextoSec, ra);
            }
        }
    }
}

// Gráfica de líneas con puntos y tooltip.
class Grafica : ControlPintado
{
    public List<KeyValuePair<DateTime, double>> Datos = new List<KeyValuePair<DateTime, double>>();
    public string Unidad = "";
    public string TextoVacio = "Aún no hay datos. Aparecerán aquí cuando registres algo.";
    public Color ColorLinea = Tema.AcentoClaro;
    int hover = -1;
    List<PointF> puntos = new List<PointF>();

    protected override void OnMouseMove(MouseEventArgs e)
    {
        int mejor = -1; float dist = Tema.D(30);
        for (int i = 0; i < puntos.Count; i++)
        {
            float d = Math.Abs(puntos[i].X - e.X);
            if (d < dist) { dist = d; mejor = i; }
        }
        if (mejor != hover) { hover = mejor; Invalidate(); }
        base.OnMouseMove(e);
    }

    protected override void OnMouseLeave(EventArgs e) { hover = -1; Invalidate(); base.OnMouseLeave(e); }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.Clear(FondoPadre);
        puntos.Clear();
        if (Datos.Count == 0)
        {
            Tema.Escribir(g, TextoVacio, Tema.Normal, Tema.TextoTenue, ClientRectangle, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak);
            return;
        }
        int ml = Tema.D(46), mr = Tema.D(16), mt = Tema.D(14), mb = Tema.D(28);
        Rectangle area = new Rectangle(ml, mt, Width - ml - mr, Height - mt - mb);
        double min = Datos.Min(d => d.Value), max = Datos.Max(d => d.Value);
        if (max - min < 1e-9) { max += 1; min -= 1; }
        double pad = (max - min) * 0.12; min -= pad; max += pad;
        if (min < 0 && Datos.All(d => d.Value >= 0)) min = 0;

        using (Pen rejilla = new Pen(Tema.Mezcla(FondoPadre, Color.White, 0.06)))
        {
            for (int i = 0; i <= 4; i++)
            {
                int y = area.Bottom - (int)(area.Height * i / 4.0);
                g.DrawLine(rejilla, area.Left, y, area.Right, y);
                double v = min + (max - min) * i / 4.0;
                Tema.Escribir(g, Registros.Num(Math.Round(v, 1)), Tema.Pequena, Tema.TextoTenue,
                    new Rectangle(0, y - Tema.D(10), ml - Tema.D(8), Tema.D(20)), TextFormatFlags.Right | TextFormatFlags.VerticalCenter);
            }
        }

        DateTime t0 = Datos.First().Key, t1 = Datos.Last().Key;
        double span = Math.Max(1, (t1 - t0).TotalDays);
        foreach (KeyValuePair<DateTime, double> d in Datos)
        {
            float x = Datos.Count == 1 ? area.Left + area.Width / 2f : area.Left + (float)((d.Key - t0).TotalDays / span * area.Width);
            float y = area.Bottom - (float)((d.Value - min) / (max - min) * area.Height);
            puntos.Add(new PointF(x, y));
        }

        g.SmoothingMode = SmoothingMode.AntiAlias;
        if (puntos.Count > 1)
        {
            using (GraphicsPath relleno = new GraphicsPath())
            {
                relleno.AddLines(puntos.ToArray());
                relleno.AddLine(puntos.Last().X, puntos.Last().Y, puntos.Last().X, area.Bottom);
                relleno.AddLine(puntos.Last().X, area.Bottom, puntos[0].X, area.Bottom);
                relleno.CloseFigure();
                using (LinearGradientBrush b = new LinearGradientBrush(new Rectangle(area.X, area.Y - 1, area.Width, area.Height + 2),
                    Color.FromArgb(70, ColorLinea), Color.FromArgb(0, ColorLinea), 90f))
                    g.FillPath(b, relleno);
            }
            using (Pen p = new Pen(ColorLinea, Tema.D(2.2))) { p.LineJoin = LineJoin.Round; g.DrawLines(p, puntos.ToArray()); }
        }
        float rp = Tema.D(3.5);
        using (SolidBrush b = new SolidBrush(ColorLinea))
        using (SolidBrush fondo = new SolidBrush(FondoPadre))
            for (int i = 0; i < puntos.Count; i++)
            {
                float r = i == hover ? rp * 1.6f : rp;
                g.FillEllipse(b, puntos[i].X - r, puntos[i].Y - r, 2 * r, 2 * r);
                if (i != hover) g.FillEllipse(fondo, puntos[i].X - r / 2.2f, puntos[i].Y - r / 2.2f, r / 1.1f, r / 1.1f);
            }
        g.SmoothingMode = SmoothingMode.None;

        Tema.Escribir(g, t0.ToString("dd/MM/yy"), Tema.Pequena, Tema.TextoTenue, new Rectangle(area.Left - Tema.D(10), area.Bottom + Tema.D(6), Tema.D(80), Tema.D(18)));
        if (Datos.Count > 1)
            Tema.Escribir(g, t1.ToString("dd/MM/yy"), Tema.Pequena, Tema.TextoTenue, new Rectangle(area.Right - Tema.D(70), area.Bottom + Tema.D(6), Tema.D(80), Tema.D(18)), TextFormatFlags.Right | TextFormatFlags.VerticalCenter);

        if (hover >= 0 && hover < puntos.Count)
        {
            string t = Registros.Num(Datos[hover].Value) + " " + Unidad + "  ·  " + Datos[hover].Key.ToString("dd/MM/yyyy");
            Size s = Tema.Medir(t, Tema.Pequena);
            Rectangle tip = new Rectangle((int)puntos[hover].X - s.Width / 2 - Tema.D(8), (int)puntos[hover].Y - Tema.D(34), s.Width + Tema.D(16), Tema.D(24));
            if (tip.X < 0) tip.X = 0;
            if (tip.Right > Width) tip.X = Width - tip.Width;
            if (tip.Y < 0) tip.Y = (int)puntos[hover].Y + Tema.D(10);
            Tema.Rellenar(g, tip, Tema.D(6), Tema.Mezcla(Tema.Tarjeta2, Color.White, 0.08));
            Tema.Escribir(g, t, Tema.Pequena, Tema.Texto, tip, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        }
    }
}

// Mapa de días estilo GitHub (últimas 53 semanas).
class MapaDias : ControlPintado
{
    int hoverCol = -1, hoverFila = -1;
    int Celda { get { return Math.Max(Tema.D(6), Math.Min(Tema.D(15), (Width - Tema.D(34)) / 53 - Tema.D(3))); } }
    int Paso { get { return Celda + Tema.D(3); } }
    int X0 { get { return Tema.D(30); } }
    int Y0 { get { return Tema.D(22); } }

    DateTime Lunes0()
    {
        DateTime hoy = Nucleo.Ahora().Date;
        int dow = ((int)hoy.DayOfWeek + 6) % 7;
        return hoy.AddDays(-dow - 52 * 7);
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        int c = (e.X - X0) / Paso, f = (e.Y - Y0) / Paso;
        if (e.X < X0 || e.Y < Y0 || c > 52 || f > 6) { c = -1; f = -1; }
        if (c != hoverCol || f != hoverFila) { hoverCol = c; hoverFila = f; Invalidate(); }
        base.OnMouseMove(e);
    }

    protected override void OnMouseLeave(EventArgs e) { hoverCol = hoverFila = -1; Invalidate(); base.OnMouseLeave(e); }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.Clear(FondoPadre);
        DateTime l0 = Lunes0(), hoy = Nucleo.Ahora().Date;
        int cel = Celda, paso = Paso;
        string[] et = { "L", "", "X", "", "V", "", "D" };
        for (int f = 0; f < 7; f++)
            Tema.Escribir(g, et[f], Tema.Pequena, Tema.TextoTenue, new Rectangle(0, Y0 + f * paso + cel / 2 - Tema.D(9), X0 - Tema.D(6), Tema.D(18)), TextFormatFlags.Right | TextFormatFlags.VerticalCenter);
        int mesAnterior = l0.Day > 7 ? l0.Month : -1;
        int ultimaEtiqueta = -10;
        for (int c = 0; c < 53; c++)
        {
            DateTime lunes = l0.AddDays(c * 7);
            if (lunes.Month != mesAnterior && c < 51 && c - ultimaEtiqueta >= 3)
            {
                Tema.Escribir(g, Nucleo.MesCorto(lunes), Tema.Pequena, Tema.TextoTenue, new Rectangle(X0 + c * paso, 0, Tema.D(40), Tema.D(18)));
                mesAnterior = lunes.Month;
                ultimaEtiqueta = c;
            }
            for (int f = 0; f < 7; f++)
            {
                DateTime d = lunes.AddDays(f);
                if (d > hoy) continue;
                char est;
                Color col;
                if (Nucleo.E.Dias.TryGetValue(Nucleo.Fecha(d), out est))
                    col = est == 'C' ? Tema.Verde : est == 'W' ? Tema.Acento : est == 'S' ? Tema.Ambar : Tema.Mezcla(Tema.Rojo, FondoPadre, 0.35);
                else col = Tema.Mezcla(FondoPadre, Color.White, 0.06);
                Rectangle r = new Rectangle(X0 + c * paso, Y0 + f * paso, cel, cel);
                Tema.Rellenar(g, r, Tema.D(3), col);
                if (d == hoy) Tema.Contorno(g, r, Tema.D(3), Tema.Texto, 1f);
            }
        }
        // Leyenda
        int ly = Y0 + 7 * paso + Tema.D(8);
        int lx = X0;
        string[] nombres = { "Completado", "Comodín", "Saltado", "Fallado", "Sin datos" };
        Color[] colores = { Tema.Verde, Tema.Acento, Tema.Ambar, Tema.Mezcla(Tema.Rojo, FondoPadre, 0.35), Tema.Mezcla(FondoPadre, Color.White, 0.06) };
        for (int i = 0; i < nombres.Length; i++)
        {
            Tema.Rellenar(g, new Rectangle(lx, ly + Tema.D(3), Tema.D(11), Tema.D(11)), Tema.D(3), colores[i]);
            Tema.Escribir(g, nombres[i], Tema.Pequena, Tema.TextoSec, new Rectangle(lx + Tema.D(16), ly, Tema.D(100), Tema.D(18)));
            lx += Tema.D(16) + Tema.Medir(nombres[i], Tema.Pequena).Width + Tema.D(18);
        }
        if (hoverCol >= 0 && hoverFila >= 0)
        {
            DateTime d = l0.AddDays(hoverCol * 7 + hoverFila);
            if (d <= hoy)
            {
                char est; string s = "sin datos";
                if (Nucleo.E.Dias.TryGetValue(Nucleo.Fecha(d), out est)) s = est == 'C' ? "completado" : est == 'W' ? "comodín" : est == 'S' ? "saltado" : "fallado";
                string t = d.ToString("dd/MM/yyyy") + " · " + s;
                Size sz = Tema.Medir(t, Tema.Pequena);
                Tema.Escribir(g, t, Tema.Pequena, Tema.Texto, new Rectangle(Width - sz.Width - Tema.D(6), ly, sz.Width + Tema.D(6), Tema.D(18)));
            }
        }
    }
}

// =============================================================================
//  DIÁLOGOS OSCUROS
// =============================================================================

class FormDialogo : Form
{
    string titulo, descripcion;
    int y;
    Label error;
    Boton aceptar, cancelar;
    public Func<string> Validar;

    public FormDialogo(string titulo, string descripcion, int ancho)
    {
        this.titulo = titulo; this.descripcion = descripcion;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.CenterParent;
        BackColor = Tema.Tarjeta;
        ForeColor = Tema.Texto;
        Font = Tema.Normal;
        ShowInTaskbar = false;
        KeyPreview = true;
        DoubleBuffered = true;
        Text = titulo;
        Icon = Tema.IconoApp;
        Width = Tema.D(ancho);
        y = Tema.D(62);
        if (!string.IsNullOrEmpty(descripcion))
        {
            int h = TextRenderer.MeasureText(descripcion, Tema.Normal, new Size(Width - Tema.D(48), 1000), TextFormatFlags.WordBreak).Height + Tema.D(4);
            Label l = UI.Etiqueta(this, descripcion, Tema.Normal, Tema.TextoSec, Tema.D(24), y, Width - Tema.D(48), h);
            l.AutoEllipsis = false;
            y += h + Tema.D(14);
        }
    }

    public FormDialogo(string titulo, string descripcion) : this(titulo, descripcion, 460) { }

    public T Campo<T>(string etiqueta, T control, int alto) where T : Control
    {
        if (!string.IsNullOrEmpty(etiqueta))
        {
            UI.Etiqueta(this, etiqueta, Tema.Pequena, Tema.TextoSec, Tema.D(24), y, Width - Tema.D(48), Tema.D(18));
            y += Tema.D(21);
        }
        control.SetBounds(Tema.D(24), y, Width - Tema.D(48), alto);
        Controls.Add(control);
        y += alto + Tema.D(14);
        return control;
    }

    public Label Texto(string texto, Color c)
    {
        int h = TextRenderer.MeasureText(texto, Tema.Normal, new Size(Width - Tema.D(48), 1000), TextFormatFlags.WordBreak).Height + Tema.D(4);
        Label l = UI.Etiqueta(this, texto, Tema.Normal, c, Tema.D(24), y, Width - Tema.D(48), h);
        l.AutoEllipsis = false;
        y += h + Tema.D(10);
        return l;
    }

    public void Finalizar(string textoAceptar, string textoCancelar, Boton.Estilo estilo)
    {
        error = UI.Etiqueta(this, "", Tema.Pequena, Tema.Rojo, Tema.D(24), y, Width - Tema.D(48), Tema.D(20));
        y += Tema.D(26);
        aceptar = new Boton(textoAceptar, estilo);
        aceptar.Location = new Point(Width - Tema.D(24) - aceptar.Width, y);
        aceptar.Click += delegate { Aceptar(); };
        Controls.Add(aceptar);
        if (textoCancelar != null)
        {
            cancelar = new Boton(textoCancelar, Boton.Estilo.Secundario);
            cancelar.Location = new Point(aceptar.Left - Tema.D(10) - cancelar.Width, y);
            cancelar.Click += delegate { DialogResult = DialogResult.Cancel; };
            Controls.Add(cancelar);
        }
        Height = y + aceptar.Height + Tema.D(24);
    }

    public void Finalizar(string textoAceptar) { Finalizar(textoAceptar, "Cancelar", Boton.Estilo.Primario); }

    public void MostrarError(string s) { if (error != null) error.Text = s; }

    void Aceptar()
    {
        string err = Validar == null ? null : Validar();
        if (err != null) { MostrarError(err); return; }
        DialogResult = DialogResult.OK;
    }

    protected override void OnKeyDown(KeyEventArgs e)
    {
        if (e.KeyCode == Keys.Escape && cancelar != null) { DialogResult = DialogResult.Cancel; e.Handled = true; }
        else if (e.KeyCode == Keys.Enter)
        {
            TextBox tb = ActiveControl as TextBox;
            CajaTexto ct = ActiveControl as CajaTexto;
            bool multi = (tb != null && tb.Multiline) || (ct != null && ct.Caja.Multiline);
            if (!multi) { Aceptar(); e.Handled = true; e.SuppressKeyPress = true; }
        }
        base.OnKeyDown(e);
    }

    protected override void OnMouseDown(MouseEventArgs e)
    {
        if (e.Button == MouseButtons.Left && e.Y < Tema.D(56)) W32.Arrastrar(this);
        base.OnMouseDown(e);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        Tema.Escribir(g, titulo, Tema.Subtitulo, Tema.Texto, new Rectangle(Tema.D(24), Tema.D(18), Width - Tema.D(48), Tema.D(32)));
        using (Pen p = new Pen(Tema.Borde)) g.DrawRectangle(p, 0, 0, Width - 1, Height - 1);
        using (Pen p = new Pen(Tema.Acento, Tema.D(3))) g.DrawLine(p, 0, 1, Width, 1);
    }

    public DialogResult Mostrar(IWin32Window owner)
    {
        Form f = owner as Form;
        if (f == null || !f.Visible) { StartPosition = FormStartPosition.CenterScreen; TopMost = true; return ShowDialog(); }
        if (f.TopMost) TopMost = true;
        return ShowDialog(owner);
    }
}

static class Dialogo
{
    public static void Info(IWin32Window owner, string titulo, string texto)
    {
        using (FormDialogo d = new FormDialogo(titulo, texto))
        {
            d.Finalizar("Entendido", null, Boton.Estilo.Primario);
            d.Mostrar(owner);
        }
    }

    public static bool Confirmar(IWin32Window owner, string titulo, string texto, string si, bool peligro)
    {
        using (FormDialogo d = new FormDialogo(titulo, texto))
        {
            d.Finalizar(si, "Cancelar", peligro ? Boton.Estilo.Peligro : Boton.Estilo.Primario);
            return d.Mostrar(owner) == DialogResult.OK;
        }
    }

    // Pide el código de emergencia y lo verifica. Devuelve true si es correcto.
    public static bool PedirCodigo(IWin32Window owner, string titulo, string texto, string boton)
    {
        if (!Nucleo.CodigoCreado) return true;
        using (FormDialogo d = new FormDialogo(titulo, texto))
        {
            CajaTexto c = d.Campo("Código de emergencia", new CajaTexto(false), Tema.D(38));
            c.Contrasena = true;
            int fallos = 0;
            d.Validar = delegate
            {
                if (Nucleo.VerificarCodigo(c.Text)) return null;
                fallos++;
                c.Text = "";
                Thread.Sleep(Math.Min(4000, 600 * fallos));   // frena los intentos a ciegas
                return "Código incorrecto.";
            };
            d.Finalizar(boton, "Cancelar", Boton.Estilo.Peligro);
            d.Shown += delegate { c.Caja.Focus(); };
            return d.Mostrar(owner) == DialogResult.OK;
        }
    }

    public static bool CrearCodigo(IWin32Window owner)
    {
        bool cambiar = Nucleo.CodigoCreado;
        using (FormDialogo d = new FormDialogo(cambiar ? "Cambiar código de emergencia" : "Crea tu código de emergencia",
            "Es la única forma de salir del búnker sin completar las tareas (y rompe la racha). Solo se guarda su huella SHA-256: " +
            "si lo olvidas, no hay forma de recuperarlo. Apúntalo en papel o dáselo a alguien de confianza." +
            (cambiar ? "" : "\n\nEl búnker no se activará hasta que lo crees.")))
        {
            CajaTexto actual = null;
            if (cambiar) { actual = d.Campo("Código actual", new CajaTexto(false), Tema.D(38)); actual.Contrasena = true; }
            CajaTexto c1 = d.Campo("Código nuevo (mínimo 6 caracteres)", new CajaTexto(false), Tema.D(38));
            CajaTexto c2 = d.Campo("Repite el código", new CajaTexto(false), Tema.D(38));
            c1.Contrasena = true; c2.Contrasena = true;
            d.Validar = delegate
            {
                if (actual != null && !Nucleo.VerificarCodigo(actual.Text)) { Thread.Sleep(800); return "El código actual no es correcto."; }
                if (c1.Text.Trim().Length < 6) return "Usa al menos 6 caracteres.";
                if (c1.Text.Trim() != c2.Text.Trim()) return "Los dos códigos no coinciden.";
                return null;
            };
            d.Finalizar(cambiar ? "Cambiar código" : "Crear código");
            d.Shown += delegate { (actual ?? c1).Caja.Focus(); };
            if (d.Mostrar(owner) != DialogResult.OK) return false;
            Nucleo.EstablecerCodigo(c1.Text);
            return true;
        }
    }
}

// =============================================================================
//  BÚNKER: gancho de teclado, Administrador de tareas, pantallas
// =============================================================================

class TecladoHook : IDisposable
{
    W32.ProcTeclado proc;
    IntPtr gancho = IntPtr.Zero;

    public TecladoHook()
    {
        proc = Callback;
        using (Process p = Process.GetCurrentProcess())
        using (ProcessModule m = p.MainModule)
            gancho = W32.SetWindowsHookEx(13, proc, W32.GetModuleHandle(m.ModuleName), 0);
    }

    static bool Pulsada(int vk) { return (W32.GetAsyncKeyState(vk) & 0x8000) != 0; }

    IntPtr Callback(int nCode, IntPtr wParam, IntPtr lParam)
    {
        if (nCode >= 0)
        {
            W32.KBDLLHOOKSTRUCT k = (W32.KBDLLHOOKSTRUCT)Marshal.PtrToStructure(lParam, typeof(W32.KBDLLHOOKSTRUCT));
            int vk = k.vkCode;
            bool alt = (k.flags & 0x20) != 0;
            bool ctrl = Pulsada(0x11);
            bool bloquear =
                vk == 0x5B || vk == 0x5C ||           // Windows
                vk == 0x5D ||                          // Menú contextual
                vk == 0x5F ||                          // Suspender
                (vk >= 0xA6 && vk <= 0xB7) ||          // teclas multimedia / navegador / lanzar apps
                (alt && (vk == 0x09 || vk == 0x1B || vk == 0x73 || vk == 0x20)) ||   // Alt+Tab, Alt+Esc, Alt+F4, Alt+Espacio
                (ctrl && vk == 0x1B);                  // Ctrl+Esc y Ctrl+Mayús+Esc
            if (bloquear) return (IntPtr)1;
        }
        return W32.CallNextHookEx(gancho, nCode, wParam, lParam);
    }

    public void Dispose()
    {
        if (gancho != IntPtr.Zero) { W32.UnhookWindowsHookEx(gancho); gancho = IntPtr.Zero; }
    }
}

static class AdminTareas
{
    const string Clave = @"Software\Microsoft\Windows\CurrentVersion\Policies\System";

    static bool Marcado
    {
        get
        {
            try { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Rutas.ClaveApp)) return k != null && Convert.ToInt32(k.GetValue("AdminDesactivado", 0)) == 1; }
            catch { return false; }
        }
        set
        {
            try { using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Rutas.ClaveApp)) k.SetValue("AdminDesactivado", value ? 1 : 0, RegistryValueKind.DWord); }
            catch { }
        }
    }

    // En los Windows recientes esta clave solo la puede escribir un administrador,
    // salvo que instalar.bat haya dado el permiso (BunkerDiario.exe --preparar).
    public static bool PuedeBloquear
    {
        get
        {
            try { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Clave, true)) return k != null; }
            catch { return false; }
        }
    }

    public static void Desactivar()
    {
        if (!PuedeBloquear) return;
        try
        {
            using (RegistryKey k = Registry.CurrentUser.CreateSubKey(Clave))
            {
                if (k.GetValue("DisableTaskMgr") != null && !Marcado) return;   // política puesta por otro: no la tocamos
                k.SetValue("DisableTaskMgr", 1, RegistryValueKind.DWord);
                Marcado = true;
            }
        }
        catch (Exception ex) { Log.Error(ex); }
    }

    public static void Restaurar()
    {
        if (!Marcado) return;
        try { using (RegistryKey k = Registry.CurrentUser.OpenSubKey(Clave, true)) if (k != null) k.DeleteValue("DisableTaskMgr", false); }
        catch (Exception ex) { Log.Error(ex); }
        Marcado = false;
    }
}

class CubiertaForm : Form
{
    public bool Permitir;

    public CubiertaForm(Screen s)
    {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        Bounds = s.Bounds;
        TopMost = true;
        ShowInTaskbar = false;
        BackColor = Tema.Fondo;
        DoubleBuffered = true;
        Text = "Bunker Diario";
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Rectangle c = ClientRectangle;
        Tema.Icono(e.Graphics, Glifo.Candado, new Font("Segoe MDL2 Assets", 40f), Tema.Acento, new Rectangle(0, c.Height / 2 - Tema.D(120), c.Width, Tema.D(90)));
        Tema.Escribir(e.Graphics, "Búnker activo", Tema.Titulo, Tema.Texto, new Rectangle(0, c.Height / 2 - Tema.D(20), c.Width, Tema.D(44)), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        Tema.Escribir(e.Graphics, "Completa tus tareas en la pantalla principal.", Tema.Normal, Tema.TextoSec, new Rectangle(0, c.Height / 2 + Tema.D(28), c.Width, Tema.D(28)), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!Permitir && e.CloseReason != CloseReason.WindowsShutDown) e.Cancel = true;
        base.OnFormClosing(e);
    }
}

class BunkerForm : Form
{
    List<Tarea> tareas;
    int sel = -1;
    string fechaBunker;
    Tarjeta detalle;
    List<CubiertaForm> cubiertas = new List<CubiertaForm>();
    TecladoHook gancho;
    System.Windows.Forms.Timer tFoco, tSeg, tFoto, tFin;
    Dictionary<string, Stopwatch> cronos = new Dictionary<string, Stopwatch>();
    Dictionary<string, string> borradores = new Dictionary<string, string>();
    Frase frase;
    uint pid;
    bool permitirCierre, celebrando;

    // geometría
    int x0, ancho, wLista;
    Rectangle rFrase, rProgreso, rEmergencia;
    Rectangle[] rFilas = new Rectangle[0];
    int hoverFila = -1;
    bool hoverEmergencia, hoverComodin;
    Rectangle rComodin;

    // foto con el móvil
    ServidorFotos servidor;
    string movilTarea;
    Action<string> movilListo;

    // controles dinámicos del detalle
    Label lblCrono;

    // modo foto
    bool modoFoto;
    DateTime fotoInicio;
    Action<string> fotoListo;
    string mensajeFoto, fotoPesaje;

    public BunkerForm()
    {
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        Bounds = Screen.PrimaryScreen.Bounds;
        TopMost = true;
        ShowInTaskbar = false;
        BackColor = Tema.Fondo;
        ForeColor = Tema.Texto;
        Font = Tema.Normal;
        DoubleBuffered = true;
        KeyPreview = true;
        Text = "Bunker Diario";
        Icon = Tema.IconoApp;
        using (Process p = Process.GetCurrentProcess()) pid = (uint)p.Id;

        fechaBunker = Nucleo.Hoy;
        tareas = Nucleo.TareasDeHoy();
        frase = Frases.DeHoy();

        detalle = new Tarjeta();
        detalle.AutoScroll = true;
        Controls.Add(detalle);

        CrearCubiertas();

        tFoco = new System.Windows.Forms.Timer(); tFoco.Interval = 300; tFoco.Tick += delegate { VigilarFoco(); };
        tSeg = new System.Windows.Forms.Timer(); tSeg.Interval = 500; tSeg.Tick += delegate { CadaMedioSegundo(); };
        tFoto = new System.Windows.Forms.Timer(); tFoto.Interval = 1000; tFoto.Tick += delegate { TickFoto(); };
        SystemEvents.DisplaySettingsChanged += PantallasCambiadas;
    }

    void CrearCubiertas()
    {
        foreach (CubiertaForm c in cubiertas) { c.Permitir = true; c.Close(); c.Dispose(); }
        cubiertas.Clear();
        foreach (Screen s in Screen.AllScreens)
            if (!s.Primary) cubiertas.Add(new CubiertaForm(s));
        if (Visible) foreach (CubiertaForm c in cubiertas) c.Show();
    }

    void PantallasCambiadas(object sender, EventArgs e)
    {
        if (IsDisposed) return;
        BeginInvoke(new Action(delegate { Bounds = Screen.PrimaryScreen.Bounds; CrearCubiertas(); Distribuir(); Invalidate(); }));
    }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        foreach (CubiertaForm c in cubiertas) c.Show();
        try { gancho = new TecladoHook(); } catch (Exception ex) { Log.Error(ex); }
        Distribuir();
        SeleccionarSiguiente();
        tFoco.Start(); tSeg.Start();
        Reafirmar();
    }

    // ------------------------------------------------------------------ foco

    void VigilarFoco()
    {
        if (modoFoto || !Visible) return;
        if (WindowState != FormWindowState.Normal) WindowState = FormWindowState.Normal;
        IntPtr fg = W32.GetForegroundWindow();
        if (W32.PidDe(fg) != pid) Reafirmar();
    }

    void Reafirmar()
    {
        TopMost = true;
        foreach (CubiertaForm c in cubiertas) c.TopMost = true;
        W32.keybd_event(0x12, 0, 0, UIntPtr.Zero);
        W32.keybd_event(0x12, 0, 2, UIntPtr.Zero);
        W32.SetForegroundWindow(Handle);
        Activate();
    }

    // ------------------------------------------------------------------ geometría

    protected override void OnResize(EventArgs e) { base.OnResize(e); Distribuir(); Invalidate(); }

    void Distribuir()
    {
        if (detalle == null) return;
        int W = ClientSize.Width, H = ClientSize.Height;
        int m = Tema.D(48);
        ancho = Math.Min(W - 2 * m, Tema.D(1240));
        x0 = (W - ancho) / 2;
        rFrase = new Rectangle(x0, Tema.D(132), ancho, Tema.D(86));
        rProgreso = new Rectangle(x0, Tema.D(238), ancho, Tema.D(38));
        int yMain = Tema.D(296);
        int hMain = H - yMain - Tema.D(80);
        wLista = Math.Min(Tema.D(420), ancho * 38 / 100);
        int n = Math.Max(1, tareas.Count);
        int hueco = Tema.D(10);
        int hFila = Math.Min(Tema.D(66), (hMain - (n - 1) * hueco) / n);
        rFilas = new Rectangle[tareas.Count];
        for (int i = 0; i < tareas.Count; i++) rFilas[i] = new Rectangle(x0, yMain + i * (hFila + hueco), wLista, hFila);
        Rectangle rd = new Rectangle(x0 + wLista + Tema.D(24), yMain, ancho - wLista - Tema.D(24), hMain);
        if (detalle.Bounds != rd) { detalle.Bounds = rd; if (sel >= 0) MostrarDetalle(); }
        rEmergencia = new Rectangle(x0, H - Tema.D(58), Tema.D(280), Tema.D(32));
        rComodin = new Rectangle(x0 + ancho - Tema.D(380), H - Tema.D(58), Tema.D(380), Tema.D(32));
    }

    // ------------------------------------------------------------------ pintado

    protected override void OnPaintBackground(PaintEventArgs e)
    {
        Rectangle r = ClientRectangle;
        using (LinearGradientBrush b = new LinearGradientBrush(r, Tema.Mezcla(Tema.Fondo, Tema.AcentoOscuro, 0.16), Tema.Fondo, 90f))
        {
            b.SetBlendTriangularShape(0f, 1f);
            e.Graphics.FillRectangle(b, r);
        }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        DateTime ahora = Nucleo.Ahora();

        if (celebrando) { PintarCelebracion(g); return; }

        // Cabecera
        Tema.Icono(g, Glifo.Candado, Tema.Iconos, Tema.AcentoClaro, new Rectangle(x0, Tema.D(38), Tema.D(18), Tema.D(22)));
        string saludo = Nucleo.Deseada.Saludo;
        Tema.Escribir(g, "MODO BÚNKER" + (string.IsNullOrEmpty(saludo) ? "" : "  ·  " + saludo), Tema.Negrita, Tema.AcentoClaro, new Rectangle(x0 + Tema.D(24), Tema.D(38), ancho / 2, Tema.D(22)));
        Tema.Escribir(g, Nucleo.FechaLarga(ahora), Tema.Titulo, Tema.Texto, new Rectangle(x0, Tema.D(62), ancho / 2, Tema.D(46)));
        Tema.Escribir(g, ahora.ToString("HH:mm"), Tema.Grande, Tema.Texto, new Rectangle(x0 + ancho / 2, Tema.D(48), ancho / 2, Tema.D(56)), TextFormatFlags.Right | TextFormatFlags.VerticalCenter);
        string sub = Nucleo.RelojAtrasado ? "El reloj de Windows está atrasado: se usa la hora real." : "No se sale hasta completar las tareas.";
        Tema.Escribir(g, sub, Tema.Pequena, Nucleo.RelojAtrasado ? Tema.Ambar : Tema.TextoSec, new Rectangle(x0 + ancho / 2, Tema.D(102), ancho / 2, Tema.D(20)), TextFormatFlags.Right | TextFormatFlags.VerticalCenter);

        // Frase del día
        Tema.Rellenar(g, rFrase, Tema.D(12), Color.FromArgb(200, Tema.Tarjeta));
        using (SolidBrush b = new SolidBrush(Tema.Acento)) g.FillRectangle(b, rFrase.X, rFrase.Y + Tema.D(14), Tema.D(3), rFrase.Height - Tema.D(28));
        Rectangle rt = new Rectangle(rFrase.X + Tema.D(24), rFrase.Y + Tema.D(10), rFrase.Width - Tema.D(48), rFrase.Height - Tema.D(36));
        Tema.Escribir(g, "“" + frase.Texto + "”", Tema.Cita, Tema.Texto, rt, TextFormatFlags.Left | TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak | TextFormatFlags.EndEllipsis);
        if (frase.Autor.Length > 0)
            Tema.Escribir(g, "— " + frase.Autor, Tema.Pequena, Tema.TextoSec, new Rectangle(rt.X, rFrase.Bottom - Tema.D(28), rt.Width, Tema.D(20)), TextFormatFlags.Right | TextFormatFlags.VerticalCenter);

        // Progreso
        int hechas = tareas.Count(Nucleo.Hecha);
        Tema.Escribir(g, hechas + " de " + tareas.Count + " tareas completadas", Tema.Negrita, Tema.Texto, new Rectangle(rProgreso.X, rProgreso.Y, rProgreso.Width / 2, Tema.D(22)));
        int racha = Nucleo.Racha();
        Tema.Escribir(g, "Racha actual: " + racha + (racha == 1 ? " día" : " días"), Tema.Negrita, Tema.Ambar, new Rectangle(rProgreso.X + rProgreso.Width / 2, rProgreso.Y, rProgreso.Width / 2, Tema.D(22)), TextFormatFlags.Right | TextFormatFlags.VerticalCenter);
        Rectangle barra = new Rectangle(rProgreso.X, rProgreso.Y + Tema.D(28), rProgreso.Width, Tema.D(8));
        Tema.Rellenar(g, barra, Tema.D(4), Tema.Tarjeta2);
        if (hechas > 0 && tareas.Count > 0)
            Tema.Rellenar(g, new Rectangle(barra.X, barra.Y, Math.Max(barra.Height, barra.Width * hechas / tareas.Count), barra.Height), Tema.D(4), Tema.Acento);

        // Lista de tareas
        for (int i = 0; i < tareas.Count && i < rFilas.Length; i++) PintarFila(g, i);

        // Emergencia
        Color ce = hoverEmergencia ? Tema.Rojo : Tema.TextoTenue;
        Tema.Icono(g, Glifo.Abierto, Tema.Iconos, ce, new Rectangle(rEmergencia.X, rEmergencia.Y, Tema.D(20), rEmergencia.Height));
        Tema.Escribir(g, "Código de emergencia", Tema.Normal, ce, new Rectangle(rEmergencia.X + Tema.D(26), rEmergencia.Y, rEmergencia.Width, rEmergencia.Height));

        // Comodín
        int quedan = Nucleo.PuedeUsarComodin ? Nucleo.ComodinesRestantes() : 0;
        if (quedan > 0)
        {
            Color cc = hoverComodin ? Tema.AcentoClaro : Tema.TextoSec;
            string t = "Usar comodín · " + (quedan == 1 ? "te queda 1" : "te quedan " + quedan) + " esta semana";
            int wt = Tema.Medir(t, Tema.Normal).Width;
            Tema.Escribir(g, t, Tema.Normal, cc, new Rectangle(rComodin.Right - wt - Tema.D(4), rComodin.Y, wt + Tema.D(4), rComodin.Height));
            Tema.Icono(g, Glifo.Comodin, Tema.Iconos, cc, new Rectangle(rComodin.Right - wt - Tema.D(30), rComodin.Y, Tema.D(20), rComodin.Height));
        }
    }

    void PintarFila(Graphics g, int i)
    {
        Rectangle r = rFilas[i];
        Tarea t = tareas[i];
        bool hecha = Nucleo.Hecha(t);
        bool s = i == sel;
        Tema.Rellenar(g, r, Tema.D(12), s ? Tema.Tarjeta2 : (i == hoverFila ? Tema.Mezcla(Tema.Tarjeta, Color.White, 0.03) : Tema.Tarjeta));
        if (s) Tema.Contorno(g, new RectangleF(r.X + 0.5f, r.Y + 0.5f, r.Width - 1, r.Height - 1), Tema.D(12), Tema.Acento, 1.5f);
        int d = Math.Min(Tema.D(34), r.Height - Tema.D(16));
        Rectangle c = new Rectangle(r.X + Tema.D(16), r.Y + (r.Height - d) / 2, d, d);
        g.SmoothingMode = SmoothingMode.AntiAlias;
        if (hecha)
        {
            using (SolidBrush b = new SolidBrush(Tema.Verde)) g.FillEllipse(b, c);
            Tema.Icono(g, Glifo.Check, Tema.Iconos, Color.White, c);
        }
        else
        {
            using (Pen p = new Pen(s ? Tema.Acento : Tema.Borde, 1.5f)) g.DrawEllipse(p, c);
            Tema.Icono(g, t.GlifoTipo, Tema.Iconos, s ? Tema.AcentoClaro : Tema.TextoSec, c);
        }
        g.SmoothingMode = SmoothingMode.None;
        int xt = c.Right + Tema.D(14);
        int wt = r.Right - xt - Tema.D(70);
        Tema.Escribir(g, t.Nombre, Tema.Negrita, hecha ? Tema.TextoSec : Tema.Texto, new Rectangle(xt, r.Y + r.Height / 2 - Tema.D(21), wt, Tema.D(22)));
        Tema.Escribir(g, t.Descripcion, Tema.Pequena, Tema.TextoTenue, new Rectangle(xt, r.Y + r.Height / 2 + Tema.D(1), wt, Tema.D(20)));

        string derecha = hecha ? "Hecha" : "";
        Stopwatch sw;
        if (!hecha && t.Tipo == "temporizador" && cronos.TryGetValue(t.Id, out sw)) derecha = Restante(t, sw);
        if (derecha.Length > 0)
            Tema.Escribir(g, derecha, Tema.Pequena, hecha ? Tema.Verde : Tema.AcentoClaro, new Rectangle(r.Right - Tema.D(80), r.Y, Tema.D(66), r.Height), TextFormatFlags.Right | TextFormatFlags.VerticalCenter);
    }

    void PintarCelebracion(Graphics g)
    {
        Rectangle c = ClientRectangle;
        int racha = Nucleo.Racha();
        g.SmoothingMode = SmoothingMode.AntiAlias;
        int d = Tema.D(110);
        Rectangle circ = new Rectangle((c.Width - d) / 2, c.Height / 2 - Tema.D(190), d, d);
        using (SolidBrush b = new SolidBrush(Tema.Verde)) g.FillEllipse(b, circ);
        Tema.Icono(g, Glifo.Check, new Font("Segoe MDL2 Assets", 40f), Color.White, circ);
        Tema.Escribir(g, "Día completado", Tema.Grande, Tema.Texto, new Rectangle(0, c.Height / 2 - Tema.D(60), c.Width, Tema.D(60)), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        Tema.Escribir(g, "Racha: " + racha + (racha == 1 ? " día" : " días") + ".  El PC es tuyo.", Tema.Subtitulo, Tema.Ambar, new Rectangle(0, c.Height / 2 + Tema.D(6), c.Width, Tema.D(36)), TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        Tema.Escribir(g, "“" + frase.Texto + "”", Tema.Cita, Tema.TextoSec, new Rectangle(c.Width / 6, c.Height / 2 + Tema.D(60), c.Width * 2 / 3, Tema.D(80)), TextFormatFlags.HorizontalCenter | TextFormatFlags.Top | TextFormatFlags.WordBreak);
    }

    // ------------------------------------------------------------------ ratón

    protected override void OnMouseMove(MouseEventArgs e)
    {
        int h = -1;
        for (int i = 0; i < rFilas.Length; i++) if (rFilas[i].Contains(e.Location)) h = i;
        bool he = rEmergencia.Contains(e.Location);
        bool hc = rComodin.Contains(e.Location) && Nucleo.PuedeUsarComodin;
        if (h != hoverFila || he != hoverEmergencia || hc != hoverComodin)
        {
            hoverFila = h; hoverEmergencia = he; hoverComodin = hc;
            Cursor = h >= 0 || he || hc ? Cursors.Hand : Cursors.Default;
            Invalidate();
        }
        base.OnMouseMove(e);
    }

    protected override void OnMouseClick(MouseEventArgs e)
    {
        if (celebrando) return;
        for (int i = 0; i < rFilas.Length; i++)
            if (rFilas[i].Contains(e.Location)) { sel = i; MostrarDetalle(); Invalidate(); return; }
        if (rEmergencia.Contains(e.Location)) Emergencia();
        else if (rComodin.Contains(e.Location) && Nucleo.PuedeUsarComodin) UsarComodin();
        base.OnMouseClick(e);
    }

    void UsarComodin()
    {
        if (modoFoto) return;
        int quedan = Nucleo.ComodinesRestantes();
        if (!Dialogo.Confirmar(this, "Usar un comodín",
            "Hoy quedará como día de descanso: no rompe la racha, pero tampoco suma. " +
            (quedan - 1 == 0 ? "No te quedarán más comodines esta semana." : "Te quedarán " + (quedan - 1) + " esta semana."),
            "Usar comodín", false)) return;
        Nucleo.UsarComodin();
        Cerrar();
    }

    void Emergencia()
    {
        if (modoFoto) return;
        if (Dialogo.PedirCodigo(this, "Código de emergencia",
            "Desbloquea el PC y salta el día de hoy. Tu racha volverá a 0 y quedará registrado en el historial.", "Desbloquear"))
        {
            Nucleo.SaltarDia();
            Cerrar();
        }
    }

    // ------------------------------------------------------------------ lógica

    void CadaMedioSegundo()
    {
        if (celebrando) return;
        // Cambio de día con el búnker abierto: ese día ya está perdido.
        Nucleo.Revisar(Nucleo.Ahora());
        if (Nucleo.Hoy != fechaBunker)
        {
            if (!Nucleo.BunkerPendiente(Nucleo.Ahora())) { Cerrar(); return; }
            fechaBunker = Nucleo.Hoy;
            tareas = Nucleo.TareasDeHoy();
            cronos.Clear();
            Distribuir();
            SeleccionarSiguiente();
        }

        foreach (Tarea t in tareas.ToList())
        {
            Stopwatch sw;
            if (t.Tipo != "temporizador" || Nucleo.Hecha(t) || !cronos.TryGetValue(t.Id, out sw)) continue;
            if (sw.Elapsed.TotalMinutes >= t.Minutos)
            {
                cronos.Remove(t.Id);
                SystemSounds.Exclamation.Play();
                Completar(t, t.Minutos + " min");
                if (celebrando) return;
            }
        }
        if (lblCrono != null && !lblCrono.IsDisposed && sel >= 0)
        {
            Stopwatch sw;
            if (cronos.TryGetValue(tareas[sel].Id, out sw)) lblCrono.Text = Restante(tareas[sel], sw);
        }
        Invalidate(new Rectangle(0, 0, ClientSize.Width, rProgreso.Top));
        foreach (Rectangle r in rFilas) Invalidate(r);
    }

    static string Restante(Tarea t, Stopwatch sw)
    {
        TimeSpan rest = TimeSpan.FromMinutes(t.Minutos) - sw.Elapsed;
        if (rest < TimeSpan.Zero) rest = TimeSpan.Zero;
        return ((int)rest.TotalMinutes).ToString("00") + ":" + rest.Seconds.ToString("00");
    }

    void SeleccionarSiguiente()
    {
        sel = -1;
        for (int i = 0; i < tareas.Count; i++) if (!Nucleo.Hecha(tareas[i])) { sel = i; break; }
        if (sel < 0 && tareas.Count > 0) sel = 0;
        MostrarDetalle();
        Invalidate();
    }

    void Completar(Tarea t, string detalleTexto)
    {
        bool fin = Nucleo.MarcarHecha(t, detalleTexto);
        borradores.Remove(t.Id);
        if (fin || tareas.All(Nucleo.Hecha)) { Celebrar(); return; }
        SeleccionarSiguiente();
    }

    void Celebrar()
    {
        celebrando = true;
        detalle.Visible = false;
        Cursor = Cursors.Default;
        SystemSounds.Asterisk.Play();
        Invalidate();
        tFin = new System.Windows.Forms.Timer();
        tFin.Interval = 3500;
        tFin.Tick += delegate { tFin.Stop(); Cerrar(); };
        tFin.Start();
    }

    void Cerrar()
    {
        permitirCierre = true;
        Close();
    }

    protected override void OnFormClosing(FormClosingEventArgs e)
    {
        if (!permitirCierre && e.CloseReason != CloseReason.WindowsShutDown) { e.Cancel = true; return; }
        base.OnFormClosing(e);
    }

    protected override void OnFormClosed(FormClosedEventArgs e)
    {
        SystemEvents.DisplaySettingsChanged -= PantallasCambiadas;
        if (gancho != null) gancho.Dispose();
        tFoco.Stop(); tSeg.Stop(); tFoto.Stop();
        if (tFin != null) tFin.Stop();
        if (modoFoto) Fotos.CerrarCamara();
        CerrarServidor();
        foreach (CubiertaForm c in cubiertas) { c.Permitir = true; c.Close(); c.Dispose(); }
        base.OnFormClosed(e);
    }

    // ------------------------------------------------------------------ detalle de cada tarea

    void LimpiarDetalle()
    {
        lblCrono = null;
        List<Control> viejos = detalle.Controls.Cast<Control>().ToList();
        detalle.Controls.Clear();
        foreach (Control c in viejos) c.Dispose();
        detalle.AutoScrollPosition = Point.Empty;
    }

    void MostrarDetalle()
    {
        detalle.SuspendLayout();
        LimpiarDetalle();
        try
        {
            if (sel < 0 || sel >= tareas.Count) return;
            Tarea t = tareas[sel];
            int p = Tema.D(28);
            int w = detalle.ClientSize.Width - 2 * p;
            AnchorStyles arr = AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top;
            UI.Etiqueta(detalle, t.Nombre, Tema.Titulo, Tema.Texto, p, p - Tema.D(4), w, Tema.D(46), arr);
            UI.Etiqueta(detalle, t.Descripcion, Tema.Normal, Tema.TextoSec, p, p + Tema.D(42), w, Tema.D(24), arr);
            int y = p + Tema.D(86);

            if (Nucleo.Hecha(t))
            {
                Label ok = UI.Etiqueta(detalle, Glifo.Check, new Font("Segoe MDL2 Assets", 30f), Tema.Verde, p, y, Tema.D(60), Tema.D(60));
                ok.TextAlign = ContentAlignment.MiddleLeft;
                UI.Etiqueta(detalle, "Hecha. Sigue con la siguiente.", Tema.Subtitulo, Tema.Texto, p + Tema.D(64), y + Tema.D(12), w - Tema.D(64), Tema.D(34), arr);
                return;
            }

            if (servidor != null && movilTarea == t.Id) { DetalleMovil(t, p, y, w); return; }

            switch (t.Tipo)
            {
                case "temporizador": DetalleTemporizador(t, p, y, w); break;
                case "foto": DetalleFoto(t, p, y, w); break;
                case "texto": DetalleTexto(t, p, y, w); break;
                case "rutina": DetalleRutina(t, p, y, w); break;
                case "pesaje": DetallePesaje(t, p, y, w); break;
                default: DetalleSimple(t, p, y, w); break;
            }
        }
        finally { detalle.ResumeLayout(); }
    }

    Label Parrafo(string texto, int x, int y, int w, Color c)
    {
        int h = TextRenderer.MeasureText(texto, Tema.Normal, new Size(w, 1000), TextFormatFlags.WordBreak).Height + Tema.D(4);
        Label l = UI.Etiqueta(detalle, texto, Tema.Normal, c, x, y, w, h, AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top);
        l.AutoEllipsis = false;
        return l;
    }

    Boton AgregarBoton(string texto, Boton.Estilo estilo, string icono, int x, int y, EventHandler clic)
    {
        Boton b = icono == null ? new Boton(texto, estilo) : new Boton(texto, estilo, icono);
        b.Height = Tema.D(44);
        b.Width += Tema.D(16);
        b.Location = new Point(x, y);
        b.Click += clic;
        detalle.Controls.Add(b);
        return b;
    }

    void DetalleSimple(Tarea t, int p, int y, int w)
    {
        Label l = Parrafo("Cuando lo hayas hecho de verdad, márcalo. Nadie te mira, pero tú sí lo sabes.", p, y, w, Tema.TextoSec);
        AgregarBoton("Hecho", Boton.Estilo.Exito, Glifo.Check, p, l.Bottom + Tema.D(24), delegate { Completar(t, ""); });
    }

    void DetalleTemporizador(Tarea t, int p, int y, int w)
    {
        Stopwatch sw;
        bool enMarcha = cronos.TryGetValue(t.Id, out sw);
        lblCrono = UI.Etiqueta(detalle, enMarcha ? Restante(t, sw) : t.Minutos.ToString("00") + ":00", Tema.Enorme, enMarcha ? Tema.Texto : Tema.TextoSec, p - Tema.D(6), y, w, Tema.D(110));
        int yb = y + Tema.D(124);
        if (!enMarcha)
        {
            Label l = Parrafo("Son " + t.Minutos + " minutos reales. Cuando acabe, la tarea se marcará sola.", p, yb, w, Tema.TextoSec);
            AgregarBoton("Empezar", Boton.Estilo.Primario, Glifo.Play, p, l.Bottom + Tema.D(18), delegate
            {
                cronos[t.Id] = Stopwatch.StartNew();
                MostrarDetalle();
                Invalidate();
            });
        }
        else Parrafo("En marcha. Puedes ir haciendo otras tareas mientras tanto: el temporizador sigue contando.", p, yb, w, Tema.TextoSec);
    }

    void DetalleFoto(Tarea t, int p, int y, int w)
    {
        Label l = Parrafo("Hazla con el móvil: escaneas un código QR y la foto llega sola por la Wi-Fi de casa. " +
                          "También puedes usar la cámara del PC.", p, y, w, Tema.TextoSec);
        Action<string> listo = delegate(string ruta) { Completar(t, Fotos.Guardar(ruta, t.Nombre)); };
        Boton b = AgregarBoton("Con el móvil", Boton.Estilo.Primario, Glifo.Movil, p, l.Bottom + Tema.D(22), delegate { EmpezarMovil(t, listo); });
        AgregarBoton("Cámara del PC", Boton.Estilo.Secundario, Glifo.Camara, b.Right + Tema.D(10), b.Top, delegate { EmpezarFoto(listo); });
        if (mensajeFoto != null) { Parrafo(mensajeFoto, p, b.Bottom + Tema.D(16), w, Tema.Ambar); mensajeFoto = null; }
    }

    void DetalleMovil(Tarea t, int p, int y, int w)
    {
        Label l = Parrafo("Escanea el código con la cámara del móvil (conectado a la misma Wi-Fi que el PC) y haz la foto. Llegará aquí sola.", p, y, w, Tema.TextoSec);
        int yq = l.Bottom + Tema.D(18);
        int lado = Math.Min(Tema.D(300), Math.Max(Tema.D(170), detalle.ClientSize.Height - yq - Tema.D(110)));
        CodigoQR qr = new CodigoQR(servidor.Url);
        qr.SetBounds(p, yq, lado, lado);
        detalle.Controls.Add(qr);
        int xt = p + lado + Tema.D(28), wt = w - lado - Tema.D(28), yt = yq + Tema.D(10);
        if (wt < Tema.D(220)) { xt = p; wt = w; yt = yq + lado + Tema.D(14); }
        Label espera = UI.Etiqueta(detalle, "Esperando la foto…", Tema.Subtitulo, Tema.AcentoClaro, xt, yt, wt, Tema.D(30));
        int hAyuda = TextRenderer.MeasureText("x", Tema.Pequena).Height;
        UI.Etiqueta(detalle, servidor.Url, Tema.Pequena, Tema.TextoTenue, xt, espera.Bottom + Tema.D(6), wt, hAyuda + Tema.D(4));
        string ayuda = "¿No carga en el móvil? Comprueba que los dos estáis en la misma Wi-Fi y que la red de Windows es «privada». " +
                       "El primer uso puedes probarlo en Ajustes › Fotos con el móvil.";
        int ha = TextRenderer.MeasureText(ayuda, Tema.Pequena, new Size(wt, 1000), TextFormatFlags.WordBreak).Height + Tema.D(4);
        Label la = UI.Etiqueta(detalle, ayuda, Tema.Pequena, Tema.TextoSec, xt, espera.Bottom + Tema.D(34), wt, ha);
        la.AutoEllipsis = false;
        int yb = Math.Max(yq + lado, la.Bottom) + Tema.D(18);
        Boton cancelar = AgregarBoton("Cancelar", Boton.Estilo.Secundario, null, p, yb, delegate { CerrarServidor(); MostrarDetalle(); });
        AgregarBoton("Usar la cámara del PC", Boton.Estilo.Fantasma, Glifo.Camara, cancelar.Right + Tema.D(10), yb, delegate
        {
            Action<string> cb = movilListo;
            CerrarServidor();
            MostrarDetalle();
            if (cb != null) EmpezarFoto(cb);
        });
    }

    void EmpezarMovil(Tarea t, Action<string> listo)
    {
        if (modoFoto) return;
        CerrarServidor();
        ServidorFotos s = new ServidorFotos();
        string err;
        if (!s.Iniciar(t.Nombre, out err)) { mensajeFoto = err; MostrarDetalle(); return; }
        servidor = s;
        movilTarea = t.Id;
        movilListo = listo;
        s.FotoRecibida += delegate(string ruta)
        {
            try { BeginInvoke(new Action(delegate { RecibidaMovil(s, ruta); })); }
            catch { try { File.Delete(ruta); } catch { } }
        };
        MostrarDetalle();
    }

    void RecibidaMovil(ServidorFotos s, string ruta)
    {
        try
        {
            if (s != servidor) return;
            Action<string> cb = movilListo;
            CerrarServidor();
            SystemSounds.Asterisk.Play();
            if (cb != null) cb(ruta);
        }
        finally { try { File.Delete(ruta); } catch { } }
    }

    void CerrarServidor()
    {
        if (servidor != null) { servidor.Dispose(); servidor = null; }
        movilTarea = null;
        movilListo = null;
    }

    void DetalleTexto(Tarea t, int p, int y, int w)
    {
        Label l = Parrafo("Escribe al menos " + t.Palabras + " palabras. Se guardará en la carpeta de registros.", p, y, w, Tema.TextoSec);
        int yc = l.Bottom + Tema.D(12);
        int hc = Math.Max(Tema.D(120), detalle.ClientSize.Height - yc - Tema.D(90));
        CajaTexto caja = new CajaTexto(true);
        caja.SetBounds(p, yc, w, hc);
        caja.Anchor = AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top | AnchorStyles.Bottom;
        detalle.Controls.Add(caja);
        string b;
        if (borradores.TryGetValue(t.Id, out b)) caja.Text = b;
        Label cuenta = UI.Etiqueta(detalle, "", Tema.Negrita, Tema.TextoSec, p, yc + hc + Tema.D(22), w / 2, Tema.D(24), AnchorStyles.Left | AnchorStyles.Bottom);
        Boton guardar = AgregarBoton("Guardar", Boton.Estilo.Primario, Glifo.Check, 0, yc + hc + Tema.D(14), delegate
        {
            string archivo = Registros.GuardarTexto(t, caja.Text);
            Completar(t, UI.Palabras(caja.Text) + " palabras · " + archivo);
        });
        guardar.Left = p + w - guardar.Width;
        guardar.Anchor = AnchorStyles.Right | AnchorStyles.Bottom;
        EventHandler actualizar = delegate
        {
            int n = UI.Palabras(caja.Text);
            cuenta.Text = n + " / " + t.Palabras + " palabras";
            cuenta.ForeColor = n >= t.Palabras ? Tema.Verde : Tema.TextoSec;
            guardar.Enabled = n >= t.Palabras;
            borradores[t.Id] = caja.Text;
        };
        caja.Cambio += actualizar;
        actualizar(null, null);
        BeginInvoke(new Action(delegate { if (!caja.IsDisposed) caja.Caja.Focus(); }));
    }

    void DetalleRutina(Tarea t, int p, int y, int w)
    {
        List<Ejercicio> rutina = Nucleo.Activa.Rutina;
        if (rutina.Count == 0)
        {
            Label l = Parrafo("No hay ejercicios en la rutina. Añádelos en la sección Ejercicio de la ventana principal.", p, y, w, Tema.TextoSec);
            AgregarBoton("Hecho", Boton.Estilo.Exito, Glifo.Check, p, l.Bottom + Tema.D(20), delegate { Completar(t, ""); });
            return;
        }
        bool superar = Nucleo.Activa.EjercicioSuperar;
        Label intro = Parrafo(superar
            ? "Modo superar: en cada ejercicio tienes que mejorar tu último día."
            : "Modo igualar: no puedes bajar de tu último día. El objetivo es mejorarlo.", p, y, w, Tema.TextoSec);
        int yy = intro.Bottom + Tema.D(16);
        List<CajaTexto> cajas = new List<CajaTexto>();
        List<double> minimos = new List<double>(), objetivos = new List<double>();
        int wNombre = w * 30 / 100, wUlt = w * 40 / 100;
        foreach (Ejercicio ej in rutina)
        {
            double objetivo, minimo, ult;
            ej.Metas(superar, out objetivo, out minimo, out ult);
            minimos.Add(minimo); objetivos.Add(objetivo);
            Tarjeta fila = new Tarjeta();
            fila.Relleno = Tema.Tarjeta2; fila.BackColor = Tema.Tarjeta2; fila.Radio = 9;
            fila.SetBounds(p, yy, w, Tema.D(52));
            fila.Anchor = AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top;
            detalle.Controls.Add(fila);
            UI.Etiqueta(fila, ej.Nombre, Tema.Negrita, Tema.Texto, Tema.D(14), 0, wNombre, fila.Height).TextAlign = ContentAlignment.MiddleLeft;
            string info = ult < 0
                ? "Primera vez · empieza con " + Registros.Num(objetivo)
                : "Último: " + Registros.Num(ult) + " · objetivo: " + Registros.Num(objetivo) + (superar ? "" : " · mínimo: " + Registros.Num(minimo));
            UI.Etiqueta(fila, info, Tema.Pequena, Tema.TextoSec, Tema.D(14) + wNombre, 0, wUlt, fila.Height).TextAlign = ContentAlignment.MiddleLeft;
            CajaTexto c = new CajaTexto(false);
            c.SetBounds(w - Tema.D(160), Tema.D(8), Tema.D(90), Tema.D(36));
            c.Anchor = AnchorStyles.Right | AnchorStyles.Top;
            string bor;
            if (borradores.TryGetValue(t.Id + "|" + ej.Nombre, out bor)) c.Text = bor;
            string clave = t.Id + "|" + ej.Nombre;
            CajaTexto cc = c;
            c.Cambio += delegate { borradores[clave] = cc.Text; };
            fila.Controls.Add(c);
            cajas.Add(c);
            UI.Etiqueta(fila, ej.Unidad, Tema.Pequena, Tema.TextoSec, w - Tema.D(64), 0, Tema.D(56), fila.Height, AnchorStyles.Right | AnchorStyles.Top).TextAlign = ContentAlignment.MiddleLeft;
            yy += fila.Height + Tema.D(8);
        }
        Label error = UI.Etiqueta(detalle, "", Tema.Normal, Tema.Rojo, p, yy + Tema.D(6), w, Tema.D(22), AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top);
        AgregarBoton("Guardar rutina", Boton.Estilo.Primario, Glifo.Check, p, yy + Tema.D(34), delegate
        {
            List<double> valores = new List<double>();
            int superados = 0;
            for (int i = 0; i < rutina.Count; i++)
            {
                double v;
                if (!Registros.LeerNum(cajas[i].Text, out v) || v <= 0) { error.Text = "Rellena «" + rutina[i].Nombre + "» con un número mayor que 0."; cajas[i].Caja.Focus(); return; }
                if (v < minimos[i])
                {
                    error.Text = "«" + rutina[i].Nombre + "»: el mínimo de hoy es " + Registros.Num(minimos[i]) + " " + rutina[i].Unidad + ". Sigue un poco más.";
                    cajas[i].Caja.Focus();
                    return;
                }
                if (v >= objetivos[i]) superados++;
                valores.Add(v);
            }
            StringBuilder resumen = new StringBuilder();
            for (int i = 0; i < rutina.Count; i++)
            {
                Registros.Ejercicio(rutina[i].Nombre, valores[i], rutina[i].Unidad);
                if (resumen.Length > 0) resumen.Append(", ");
                resumen.Append(rutina[i].Nombre).Append(' ').Append(Registros.Num(valores[i])).Append(' ').Append(rutina[i].Unidad);
            }
            resumen.Append(" · objetivos alcanzados: ").Append(superados).Append('/').Append(rutina.Count);
            Completar(t, resumen.ToString());
        });
    }

    void DetallePesaje(Tarea t, int p, int y, int w)
    {
        List<KeyValuePair<DateTime, double>> serie = Registros.SeriePeso();
        string ultimo = serie.Count == 0 ? "Es tu primer pesaje." : "Último pesaje: " + Registros.Num(serie.Last().Value) + " kg (" + serie.Last().Key.ToString("dd/MM/yyyy") + ").";
        Label l = Parrafo(ultimo + " Pésate en ayunas y apunta el peso." + (t.FotoObligatoria ? " Hoy toca también foto de progreso." : " La foto es opcional."), p, y, w, Tema.TextoSec);
        int yy = l.Bottom + Tema.D(18);
        CajaTexto kg = new CajaTexto(false);
        kg.SetBounds(p, yy, Tema.D(130), Tema.D(40));
        detalle.Controls.Add(kg);
        string bor;
        if (borradores.TryGetValue(t.Id, out bor)) kg.Text = bor;
        kg.Cambio += delegate { borradores[t.Id] = kg.Text; };
        UI.Etiqueta(detalle, "kg", Tema.Subtitulo, Tema.TextoSec, p + Tema.D(140), yy, Tema.D(40), Tema.D(40)).TextAlign = ContentAlignment.MiddleLeft;
        yy += Tema.D(56);

        // Medidas corporales (opcionales)
        List<string> medidas = Nucleo.Deseada.Medidas;
        List<CajaTexto> cajasMedida = new List<CajaTexto>();
        if (medidas.Count > 0)
        {
            UI.Etiqueta(detalle, "Medidas en cm (opcionales: deja en blanco las que no midas hoy)", Tema.Pequena, Tema.TextoSec, p, yy, w, Tema.D(20));
            yy += Tema.D(26);
            int x = p, anchoCampo = Tema.D(150);
            foreach (string m in medidas)
            {
                if (x + anchoCampo > p + w) { x = p; yy += Tema.D(70); }
                List<KeyValuePair<DateTime, double>> sm = Registros.SerieMedida(m);
                UI.Etiqueta(detalle, m + (sm.Count > 0 ? "  (últ. " + Registros.Num(sm.Last().Value) + ")" : ""), Tema.Pequena, Tema.Texto, x, yy, anchoCampo, Tema.D(20));
                CajaTexto c = new CajaTexto(false);
                c.SetBounds(x, yy + Tema.D(22), anchoCampo - Tema.D(14), Tema.D(36));
                string clave = t.Id + "|m|" + m, bm;
                if (borradores.TryGetValue(clave, out bm)) c.Text = bm;
                CajaTexto cc = c;
                c.Cambio += delegate { borradores[clave] = cc.Text; };
                detalle.Controls.Add(c);
                cajasMedida.Add(c);
                x += anchoCampo;
            }
            yy += Tema.D(74);
        }

        Action<string> listo = delegate(string ruta) { fotoPesaje = Fotos.Guardar(ruta, "pesaje"); MostrarDetalle(); };
        Boton foto = AgregarBoton(fotoPesaje != null ? "Repetir con el móvil" : t.FotoObligatoria ? "Foto de progreso con el móvil" : "Foto con el móvil (opcional)",
            Boton.Estilo.Secundario, Glifo.Movil, p, yy, delegate { EmpezarMovil(t, listo); });
        Boton pc = AgregarBoton("Cámara del PC", Boton.Estilo.Fantasma, Glifo.Camara, foto.Right + Tema.D(8), yy, delegate { EmpezarFoto(listo); });
        if (fotoPesaje != null)
            UI.Etiqueta(detalle, "Foto añadida", Tema.Negrita, Tema.Verde, pc.Right + Tema.D(14), yy, Tema.D(160), foto.Height).TextAlign = ContentAlignment.MiddleLeft;
        yy = foto.Bottom + Tema.D(10);
        if (mensajeFoto != null) { Label m = Parrafo(mensajeFoto, p, yy, w, Tema.Ambar); mensajeFoto = null; yy = m.Bottom + Tema.D(6); }
        Label error = UI.Etiqueta(detalle, "", Tema.Normal, Tema.Rojo, p, yy, w, Tema.D(22));
        AgregarBoton("Guardar pesaje", Boton.Estilo.Primario, Glifo.Check, p, yy + Tema.D(28), delegate
        {
            double v;
            if (!Registros.LeerNum(kg.Text, out v) || v < 20 || v > 400) { error.Text = "Escribe un peso válido en kg (por ejemplo 78,4)."; kg.Caja.Focus(); return; }
            List<double> cms = new List<double>();
            for (int i = 0; i < cajasMedida.Count; i++)
            {
                double cm = -1;
                string txt = cajasMedida[i].Text.Trim();
                if (txt.Length > 0 && (!Registros.LeerNum(txt, out cm) || cm < 5 || cm > 300))
                { error.Text = "«" + medidas[i] + "» debe ser un número en cm (o déjalo en blanco)."; cajasMedida[i].Caja.Focus(); return; }
                cms.Add(txt.Length > 0 ? cm : -1);
            }
            if (t.FotoObligatoria && fotoPesaje == null) { error.Text = "Falta la foto de progreso."; return; }
            Registros.Peso(v, fotoPesaje);
            StringBuilder det = new StringBuilder(Registros.Num(v) + " kg");
            for (int i = 0; i < cms.Count; i++)
            {
                if (cms[i] < 0) continue;
                Registros.Medida(medidas[i], cms[i]);
                det.Append(" · ").Append(medidas[i]).Append(' ').Append(Registros.Num(cms[i])).Append(" cm");
            }
            string f = fotoPesaje;
            fotoPesaje = null;
            if (f != null) det.Append(" · foto ").Append(f);
            Completar(t, det.ToString());
        });
        BeginInvoke(new Action(delegate { if (!kg.IsDisposed) kg.Caja.Focus(); }));
    }

    // ------------------------------------------------------------------ modo foto

    void EmpezarFoto(Action<string> listo)
    {
        if (modoFoto) return;
        fotoListo = listo;
        modoFoto = true;
        fotoInicio = DateTime.Now;
        TopMost = false;
        foreach (CubiertaForm c in cubiertas) c.TopMost = false;
        try { Process.Start("microsoft.windows.camera:"); }
        catch (Exception ex) { Log.Error(ex); CancelarFoto("No se pudo abrir la app Cámara."); return; }
        tFoto.Start();
    }

    void TickFoto()
    {
        if (!modoFoto) { tFoto.Stop(); return; }
        string f = Fotos.BuscarNueva(fotoInicio);
        if (f != null) { TerminarFoto(f); return; }
        double s = (DateTime.Now - fotoInicio).TotalSeconds;
        if (s > 300) { CancelarFoto("Se acabó el tiempo para la foto (5 minutos). Vuelve a intentarlo."); return; }
        if (s > 4)
        {
            IntPtr fg = W32.GetForegroundWindow();
            if (fg != IntPtr.Zero && !PermitidoEnFoto(fg)) CancelarFoto("Durante la foto solo puedes usar la Cámara.");
        }
    }

    bool PermitidoEnFoto(IntPtr fg)
    {
        uint p = W32.PidDe(fg);
        if (p == pid || p == 0) return true;
        try
        {
            using (Process pr = Process.GetProcessById((int)p))
            {
                string n = pr.ProcessName;
                return n.Equals("WindowsCamera", StringComparison.OrdinalIgnoreCase) || n.Equals("ApplicationFrameHost", StringComparison.OrdinalIgnoreCase);
            }
        }
        catch { return true; }
    }

    void SalirModoFoto()
    {
        modoFoto = false;
        tFoto.Stop();
        Fotos.CerrarCamara();
        Reafirmar();
    }

    void TerminarFoto(string ruta)
    {
        SalirModoFoto();
        Action<string> cb = fotoListo;
        fotoListo = null;
        if (cb != null) cb(ruta);
    }

    void CancelarFoto(string motivo)
    {
        SalirModoFoto();
        fotoListo = null;
        mensajeFoto = motivo;
        MostrarDetalle();
    }
}

// =============================================================================
//  CONTROLADOR: bandeja, horario, vigilante y recordatorios
// =============================================================================

class Controlador : ApplicationContext
{
    public static Controlador Instancia;

    NotifyIcon icono;
    System.Windows.Forms.Timer tHorario, tVigilante, tRecordatorios;
    BunkerForm bunker;
    VentanaPrincipal ventana;
    Control invocador;
    EventWaitHandle evMostrar, evSalida;
    RegisteredWaitHandle espera;
    bool saliendo, cerrandoSesion;
    string avisadoFecha = "";
    DateTime ultimoVigilante = DateTime.MinValue;

    Dictionary<string, DateTime> proximos = new Dictionary<string, DateTime>();
    List<KeyValuePair<DateTime, Recordatorio>> pospuestos = new List<KeyValuePair<DateTime, Recordatorio>>();
    List<AvisoForm> avisos = new List<AvisoForm>();

    public Controlador(bool mostrarVentana)
    {
        Instancia = this;
        Tema.Iniciar();
        Nucleo.Iniciar();

        invocador = new Control();
        invocador.CreateControl();
        IntPtr forzarHandle = invocador.Handle;

        // Puente con NEXUS-R (solo en este PC).
        ServidorDatos.Resumen = delegate
        {
            try { return (string)invocador.Invoke(new Func<string>(ServidorDatos.GenerarResumen)); }
            catch (Exception ex) { Log.Error(ex); return null; }
        };
        ServidorDatos.Iniciar();
        NexusNube.Iniciar();   // NEXUS-R en internet, si está vinculado

        evMostrar = new EventWaitHandle(false, EventResetMode.AutoReset, Program.EventoMostrar);
        espera = ThreadPool.RegisterWaitForSingleObject(evMostrar, delegate
        {
            try { invocador.BeginInvoke(new Action(MostrarVentana)); } catch { }
        }, null, -1, false);
        evSalida = Program.EventoDeSalida();
        evSalida.Reset();

        // Si nos cerraron a la fuerza durante un búnker, el Administrador puede haberse quedado desactivado.
        AdminTareas.Restaurar();

        icono = new NotifyIcon();
        icono.Icon = Tema.IconoApp;
        icono.Text = "Bunker Diario";
        icono.Visible = true;
        icono.DoubleClick += delegate { MostrarVentana(); };
        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Renderer = new MenuOscuro();
        menu.Items.Add("Abrir Bunker Diario", null, delegate { MostrarVentana(); });
        menu.Items.Add("Hacer las tareas ahora", null, delegate { AdelantarBunker(null); });
        if (ServidorDatos.AccesoNexus != null) menu.Items.Add("Abrir NEXUS-R", null, delegate { ServidorDatos.AbrirNexus(); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("Salir…", null, delegate { Salir(null); });
        menu.Opening += delegate { menu.Items[1].Enabled = Nucleo.PuedeAdelantar && bunker == null; };
        icono.ContextMenuStrip = menu;

        SystemEvents.SessionEnded += delegate { cerrandoSesion = true; try { evSalida.Set(); } catch { } };

        tHorario = new System.Windows.Forms.Timer(); tHorario.Interval = 15000; tHorario.Tick += delegate { Horario(); };
        tVigilante = new System.Windows.Forms.Timer(); tVigilante.Interval = 2000; tVigilante.Tick += delegate { Vigilar(); };
        tRecordatorios = new System.Windows.Forms.Timer(); tRecordatorios.Interval = 10000; tRecordatorios.Tick += delegate { Recordatorios(); };
        tHorario.Start(); tVigilante.Start(); tRecordatorios.Start();

        Vigilar();
        Horario();
        if (bunker == null && (mostrarVentana || !Nucleo.CodigoCreado || Nucleo.AvisoManipulacion != null)) MostrarVentana();
    }

    // ------------------------------------------------------------------ horario

    void Horario()
    {
        try
        {
            DateTime ahora = Nucleo.Ahora();
            Nucleo.RecargarDeseada(false);
            Nucleo.Revisar(ahora);

            if (bunker == null && Nucleo.BunkerPendiente(ahora)) { AbrirBunker(); return; }

            string texto;
            if (!Nucleo.CodigoCreado) texto = "Bunker Diario · crea tu código de emergencia";
            else if (!Nucleo.HoyActivo) texto = "Bunker Diario · hoy es día libre";
            else if (Nucleo.DiaCerrado) texto = "Bunker Diario · " + (Nucleo.EstadoHoy == 'C' ? "día completado" : "día saltado");
            else texto = "Bunker Diario · búnker a las " + Config.FormatoHora(Nucleo.Activa.Hora);
            icono.Text = texto.Length > 63 ? texto.Substring(0, 63) : texto;

            // Aviso previo
            if (Nucleo.CodigoCreado && Nucleo.HoyActivo && !Nucleo.DiaCerrado && Nucleo.Activa.AvisoPrevio > 0 && avisadoFecha != Nucleo.Hoy)
            {
                double faltan = (Nucleo.Activa.Hora - ahora.TimeOfDay).TotalMinutes;
                if (faltan > 0 && faltan <= Nucleo.Activa.AvisoPrevio)
                {
                    avisadoFecha = Nucleo.Hoy;
                    int pend = Nucleo.TareasDeHoy().Count(t => !Nucleo.Hecha(t));
                    icono.ShowBalloonTip(8000, "El búnker se activa en " + Math.Ceiling(faltan) + " min",
                        "A las " + Config.FormatoHora(Nucleo.Activa.Hora) + ". Te quedan " + pend + " tareas. Guarda lo que estés haciendo.", ToolTipIcon.Info);
                }
            }
            Nucleo.E.Guardar();   // guarda la hora vista (protección del reloj)
        }
        catch (Exception ex) { Log.Error(ex); }
    }

    void AbrirBunker()
    {
        if (bunker != null) return;
        if (ventana != null && !ventana.IsDisposed) ventana.Close();
        foreach (AvisoForm a in avisos.ToList()) a.Close();
        if (Nucleo.Activa.BloquearAdministrador) AdminTareas.Desactivar();
        bunker = new BunkerForm();
        bunker.FormClosed += delegate
        {
            bunker = null;
            AdminTareas.Restaurar();
            icono.ShowBalloonTip(4000, "Bunker Diario", Nucleo.EstadoHoy == 'C' ? "¡Día completado! Buen trabajo." : "Búnker desbloqueado.", ToolTipIcon.Info);
            Horario();
        };
        bunker.Show();
    }

    public void AdelantarBunker(IWin32Window owner)
    {
        if (bunker != null || !Nucleo.PuedeAdelantar) return;
        if (!Dialogo.Confirmar(owner, "Hacer las tareas ahora",
            "Se activará el búnker ya mismo y no podrás salir hasta completar las tareas de hoy (o usar el código de emergencia, que rompe la racha).",
            "Entrar al búnker", false)) return;
        AbrirBunker();
    }

    // ------------------------------------------------------------------ vigilante

    void Vigilar()
    {
        if (saliendo || cerrandoSesion) return;
        try
        {
            evSalida.Reset();
            if (!Program.Existe(Program.MutexVigilante) && (DateTime.UtcNow - ultimoVigilante).TotalSeconds > 6)
            {
                ultimoVigilante = DateTime.UtcNow;
                Program.Lanzar("--vigilante");
            }
        }
        catch (Exception ex) { Log.Error(ex); }
    }

    // ------------------------------------------------------------------ ventana y salida

    public void MostrarVentana()
    {
        if (bunker != null) { bunker.Activate(); return; }
        if (ventana == null || ventana.IsDisposed)
        {
            ventana = new VentanaPrincipal();
            ventana.FormClosed += delegate { ventana = null; GC.Collect(); };
        }
        ventana.Show();
        if (ventana.WindowState == FormWindowState.Minimized) ventana.WindowState = FormWindowState.Normal;
        ventana.Activate();
    }

    public void Salir(IWin32Window owner)
    {
        if (bunker != null) return;
        if (Nucleo.CodigoCreado && !Dialogo.PedirCodigo(owner, "Salir de Bunker Diario",
            "Para cerrar el programa (y su vigilante) necesitas el código de emergencia. Volverá a abrirse al iniciar sesión.", "Salir"))
            return;
        saliendo = true;
        try { evSalida.Set(); } catch { }
        tHorario.Stop(); tVigilante.Stop(); tRecordatorios.Stop();
        foreach (AvisoForm a in avisos.ToList()) a.Close();
        if (ventana != null && !ventana.IsDisposed) ventana.Close();
        AdminTareas.Restaurar();
        ServidorDatos.Parar();
        Nucleo.E.Guardar();
        icono.Visible = false;
        icono.Dispose();
        if (espera != null) espera.Unregister(null);
        ExitThread();
    }

    // ------------------------------------------------------------------ recordatorios

    public void RecordatoriosCambiados()
    {
        HashSet<string> claves = new HashSet<string>(Nucleo.Deseada.Recordatorios.Select(r => r.Clave));
        foreach (string k in proximos.Keys.ToList()) if (!claves.Contains(k)) proximos.Remove(k);
    }

    void Recordatorios()
    {
        try
        {
            if (bunker != null) return;
            if (Nucleo.RecargarDeseada(false)) RecordatoriosCambiados();
            DateTime ahora = Nucleo.Ahora();
            foreach (Recordatorio r in Nucleo.Deseada.Recordatorios)
            {
                DateTime prox;
                if (!proximos.TryGetValue(r.Clave, out prox)) { proximos[r.Clave] = r.Primero(ahora); continue; }
                if (ahora < prox) continue;
                proximos[r.Clave] = r.Siguiente(ahora);
                if ((ahora - prox).TotalMinutes < 45) MostrarAviso(r);
            }
            foreach (KeyValuePair<DateTime, Recordatorio> p in pospuestos.ToList())
            {
                if (ahora < p.Key) continue;
                pospuestos.Remove(p);
                MostrarAviso(p.Value);
            }
        }
        catch (Exception ex) { Log.Error(ex); }
    }

    void MostrarAviso(Recordatorio r)
    {
        if (avisos.Any(a => a.Recordatorio.Clave == r.Clave)) return;
        AvisoForm f = new AvisoForm(r);
        f.Pospuesto += delegate { pospuestos.Add(new KeyValuePair<DateTime, Recordatorio>(Nucleo.Ahora().AddMinutes(10), r)); };
        f.Hecho += delegate { Registros.Agregar("recordatorios.csv", "fecha;hora;recordatorio", Nucleo.Hoy, Nucleo.Ahora().ToString("HH:mm"), r.Texto); };
        f.FormClosed += delegate { avisos.Remove(f); ColocarAvisos(); };
        avisos.Add(f);
        ColocarAvisos();
        f.Show();
        SystemSounds.Asterisk.Play();
    }

    void ColocarAvisos()
    {
        Rectangle wa = Screen.PrimaryScreen.WorkingArea;
        int y = wa.Bottom - Tema.D(16);
        foreach (AvisoForm a in avisos)
        {
            y -= a.Height;
            a.Location = new Point(wa.Right - a.Width - Tema.D(16), y);
            y -= Tema.D(10);
        }
    }
}

class MenuOscuro : ToolStripProfessionalRenderer
{
    public MenuOscuro() : base(new ColoresMenu()) { RoundedEdges = false; }

    protected override void OnRenderItemText(ToolStripItemTextRenderEventArgs e)
    {
        e.TextColor = e.Item.Enabled ? Tema.Texto : Tema.TextoTenue;
        base.OnRenderItemText(e);
    }

    class ColoresMenu : ProfessionalColorTable
    {
        public override Color ToolStripDropDownBackground { get { return Tema.Tarjeta; } }
        public override Color MenuItemSelected { get { return Tema.Tarjeta2; } }
        public override Color MenuItemBorder { get { return Tema.Tarjeta2; } }
        public override Color MenuBorder { get { return Tema.Borde; } }
        public override Color ImageMarginGradientBegin { get { return Tema.Tarjeta; } }
        public override Color ImageMarginGradientMiddle { get { return Tema.Tarjeta; } }
        public override Color ImageMarginGradientEnd { get { return Tema.Tarjeta; } }
        public override Color SeparatorDark { get { return Tema.Borde; } }
        public override Color SeparatorLight { get { return Tema.Tarjeta; } }
    }
}

// Aviso en la esquina que no roba el foco.
class AvisoForm : Form
{
    public Recordatorio Recordatorio;
    public event EventHandler Hecho, Pospuesto;
    Rectangle rHecho, rPosponer, rCerrar;
    int hover = -1;
    System.Windows.Forms.Timer tAuto;

    public AvisoForm(Recordatorio r)
    {
        Recordatorio = r;
        FormBorderStyle = FormBorderStyle.None;
        StartPosition = FormStartPosition.Manual;
        ShowInTaskbar = false;
        TopMost = true;
        BackColor = Tema.Fondo;
        DoubleBuffered = true;
        Font = Tema.Normal;
        Width = Tema.D(360);
        int hTexto = TextRenderer.MeasureText(r.Texto, Tema.Negrita, new Size(Width - Tema.D(88), 1000), TextFormatFlags.WordBreak).Height;
        Height = Tema.D(104) + hTexto;
        rCerrar = new Rectangle(Width - Tema.D(36), Tema.D(10), Tema.D(26), Tema.D(26));
        int by = Height - Tema.D(48);
        rPosponer = new Rectangle(Width - Tema.D(16) - Tema.D(110), by, Tema.D(110), Tema.D(34));
        rHecho = new Rectangle(rPosponer.X - Tema.D(8) - Tema.D(96), by, Tema.D(96), Tema.D(34));
        // Se cierra solo a los 10 minutos si no se toca.
        tAuto = new System.Windows.Forms.Timer();
        tAuto.Interval = 10 * 60 * 1000;
        tAuto.Tick += delegate { tAuto.Stop(); Close(); };
        tAuto.Start();
    }

    protected override bool ShowWithoutActivation { get { return true; } }

    protected override CreateParams CreateParams
    {
        get
        {
            CreateParams cp = base.CreateParams;
            cp.ExStyle |= 0x08000000 | 0x00000080 | 0x00000008;   // NOACTIVATE | TOOLWINDOW | TOPMOST
            return cp;
        }
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        RectangleF r = new RectangleF(0.5f, 0.5f, Width - 1.5f, Height - 1.5f);
        g.Clear(Tema.Tarjeta);
        using (Pen p = new Pen(Tema.Borde)) g.DrawRectangle(p, 0, 0, Width - 1, Height - 1);
        using (SolidBrush b = new SolidBrush(Tema.Acento)) g.FillRectangle(b, 0, 0, Tema.D(4), Height);
        Rectangle ri = new Rectangle(Tema.D(20), Tema.D(18), Tema.D(36), Tema.D(36));
        Tema.Rellenar(g, ri, Tema.D(9), Color.FromArgb(45, Tema.Acento));
        Tema.Icono(g, Glifo.Recordatorio, Tema.Iconos, Tema.AcentoClaro, ri);
        Tema.Escribir(g, "Recordatorio · " + Nucleo.Ahora().ToString("HH:mm"), Tema.Pequena, Tema.TextoSec, new Rectangle(Tema.D(68), Tema.D(14), Width - Tema.D(110), Tema.D(20)));
        Tema.Escribir(g, Recordatorio.Texto, Tema.Negrita, Tema.Texto, new Rectangle(Tema.D(68), Tema.D(36), Width - Tema.D(88), Height - Tema.D(92)),
            TextFormatFlags.Left | TextFormatFlags.Top | TextFormatFlags.WordBreak);
        Tema.Icono(g, Glifo.Cerrar, new Font("Segoe MDL2 Assets", 9f), hover == 2 ? Tema.Texto : Tema.TextoTenue, rCerrar);
        Tema.Rellenar(g, rHecho, Tema.D(7), hover == 0 ? Tema.AcentoClaro : Tema.Acento);
        Tema.Escribir(g, "Hecho", Tema.Negrita, Color.White, rHecho, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        Tema.Rellenar(g, rPosponer, Tema.D(7), hover == 1 ? Tema.Mezcla(Tema.Tarjeta2, Color.White, 0.06) : Tema.Tarjeta2);
        Tema.Escribir(g, "10 min más", Tema.Negrita, Tema.Texto, rPosponer, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
    }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        int h = rHecho.Contains(e.Location) ? 0 : rPosponer.Contains(e.Location) ? 1 : rCerrar.Contains(e.Location) ? 2 : -1;
        if (h != hover) { hover = h; Cursor = h >= 0 ? Cursors.Hand : Cursors.Default; Invalidate(); }
        base.OnMouseMove(e);
    }

    protected override void OnMouseLeave(EventArgs e) { hover = -1; Invalidate(); base.OnMouseLeave(e); }

    protected override void OnMouseClick(MouseEventArgs e)
    {
        if (rHecho.Contains(e.Location)) { if (Hecho != null) Hecho(this, EventArgs.Empty); Close(); }
        else if (rPosponer.Contains(e.Location)) { if (Pospuesto != null) Pospuesto(this, EventArgs.Empty); Close(); }
        else if (rCerrar.Contains(e.Location)) Close();
        base.OnMouseClick(e);
    }

    protected override void OnFormClosed(FormClosedEventArgs e) { tAuto.Stop(); base.OnFormClosed(e); }
}

// =============================================================================
//  VENTANA PRINCIPAL
// =============================================================================

class Lateral : ControlPintado
{
    public static readonly string[] Secciones = { "Inicio", "Tareas", "Ejercicio", "Progreso", "Recordatorios", "Frases", "Ajustes", "Historial", "Guía" };
    static readonly string[] glifos = { Glifo.Inicio, Glifo.Tareas, Glifo.Ejercicio, Glifo.Progreso, Glifo.Recordatorio, Glifo.Frases, Glifo.Ajustes, Glifo.Historial, Glifo.Info };
    public string Seleccion = "Inicio";
    public event Action<string> Navegar;
    int hover = -1;
    Bitmap logo;

    public Lateral() { BackColor = Tema.Lateral; logo = Tema.DibujarLogo(Tema.D(34)); }

    Rectangle Item(int i) { return new Rectangle(Tema.D(12), Tema.D(96) + i * Tema.D(46), Width - Tema.D(24), Tema.D(40)); }

    protected override void OnMouseMove(MouseEventArgs e)
    {
        int h = -1;
        for (int i = 0; i < Secciones.Length; i++) if (Item(i).Contains(e.Location)) h = i;
        if (h != hover) { hover = h; Cursor = h >= 0 ? Cursors.Hand : Cursors.Default; Invalidate(); }
        base.OnMouseMove(e);
    }

    protected override void OnMouseLeave(EventArgs e) { hover = -1; Invalidate(); base.OnMouseLeave(e); }

    protected override void OnMouseClick(MouseEventArgs e)
    {
        for (int i = 0; i < Secciones.Length; i++)
            if (Item(i).Contains(e.Location) && Navegar != null) Navegar(Secciones[i]);
        base.OnMouseClick(e);
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.Clear(Tema.Lateral);
        g.DrawImage(logo, Tema.D(20), Tema.D(28));
        Tema.Escribir(g, "Bunker Diario", Tema.Subtitulo, Tema.Texto, new Rectangle(Tema.D(64), Tema.D(24), Width - Tema.D(64), Tema.D(26)));
        int racha = Nucleo.Racha();
        Tema.Escribir(g, "Racha: " + racha + (racha == 1 ? " día" : " días"), Tema.Pequena, Tema.Ambar, new Rectangle(Tema.D(64), Tema.D(48), Width - Tema.D(64), Tema.D(18)));
        for (int i = 0; i < Secciones.Length; i++)
        {
            Rectangle r = Item(i);
            bool s = Secciones[i] == Seleccion;
            if (s) Tema.Rellenar(g, r, Tema.D(9), Color.FromArgb(48, Tema.Acento));
            else if (i == hover) Tema.Rellenar(g, r, Tema.D(9), Tema.Tarjeta);
            if (s) Tema.Rellenar(g, new Rectangle(r.X, r.Y + Tema.D(10), Tema.D(3), r.Height - Tema.D(20)), Tema.D(2), Tema.AcentoClaro);
            Tema.Icono(g, glifos[i], Tema.Iconos, s ? Tema.AcentoClaro : Tema.TextoSec, new Rectangle(r.X + Tema.D(12), r.Y, Tema.D(22), r.Height));
            Tema.Escribir(g, Secciones[i], s ? Tema.Negrita : Tema.Normal, s ? Tema.Texto : Tema.TextoSec, new Rectangle(r.X + Tema.D(46), r.Y, r.Width - Tema.D(46), r.Height));
        }
        Tema.Escribir(g, "v" + Program.Version, Tema.Pequena, Tema.TextoTenue, new Rectangle(Tema.D(24), Height - Tema.D(36), Width, Tema.D(20)));
    }

    protected override void Dispose(bool disposing) { if (disposing && logo != null) logo.Dispose(); base.Dispose(disposing); }
}

// Página con scroll que apila bloques a lo ancho.
class Pagina : Panel
{
    List<Control> bloques = new List<Control>();
    Label lTitulo, lSub;
    bool colocando;

    public Pagina(string titulo, string subtitulo)
    {
        AutoScroll = true;
        BackColor = Tema.Fondo;
        DoubleBuffered = true;
        lTitulo = new Label(); lTitulo.Text = titulo; lTitulo.Font = Tema.Titulo; lTitulo.ForeColor = Tema.Texto; lTitulo.AutoSize = false; lTitulo.UseMnemonic = false;
        lSub = new Label(); lSub.Text = subtitulo; lSub.Font = Tema.Normal; lSub.ForeColor = Tema.TextoSec; lSub.AutoSize = false; lSub.UseMnemonic = false;
        Controls.Add(lTitulo); Controls.Add(lSub);
    }

    public T Agregar<T>(T c) where T : Control
    {
        bloques.Add(c);
        Controls.Add(c);
        return c;
    }

    protected override void OnLayout(LayoutEventArgs levent)
    {
        base.OnLayout(levent);
        Recolocar();
    }

    public void Recolocar()
    {
        if (colocando || lTitulo == null) return;
        colocando = true;
        try
        {
            int m = Tema.D(32);
            int w = Math.Max(Tema.D(300), Math.Min(ClientSize.Width - 2 * m, Tema.D(1100)));
            int dx = AutoScrollPosition.X, dy = AutoScrollPosition.Y;
            int y = Tema.D(26);
            lTitulo.SetBounds(m + dx, y + dy, w, Tema.D(44)); y += Tema.D(44);
            int hs = TextRenderer.MeasureText(lSub.Text, Tema.Normal, new Size(w, 1000), TextFormatFlags.WordBreak).Height + Tema.D(2);
            lSub.SetBounds(m + dx, y + dy, w, hs); y += hs + Tema.D(20);
            foreach (Control c in bloques)
            {
                if (!c.Visible) continue;
                c.SetBounds(m + dx, y + dy, w, c.Height);
                y += c.Height + Tema.D(16);
            }
            AutoScrollMinSize = new Size(0, y + Tema.D(16));
        }
        finally { colocando = false; }
    }
}

// Fila de tarjetas de estadística repartidas a partes iguales.
class FilaTarjetas : Panel
{
    public FilaTarjetas(int alto) { Height = alto; BackColor = Tema.Fondo; }

    protected override void OnLayout(LayoutEventArgs levent)
    {
        base.OnLayout(levent);
        int n = Controls.Count;
        if (n == 0) return;
        int hueco = Tema.D(16);
        int w = (Width - hueco * (n - 1)) / n;
        for (int i = 0; i < n; i++) Controls[i].SetBounds(i * (w + hueco), 0, w, Height);
    }
}

class StatTarjeta : Tarjeta
{
    string glifo, valor, etiqueta; Color color;

    public StatTarjeta(string glifo, string valor, string etiqueta, Color color)
    {
        this.glifo = glifo; this.valor = valor; this.etiqueta = etiqueta; this.color = color;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        Rectangle ri = new Rectangle(Tema.D(18), Tema.D(18), Tema.D(36), Tema.D(36));
        Tema.Rellenar(g, ri, Tema.D(9), Color.FromArgb(40, color));
        Tema.Icono(g, glifo, Tema.Iconos, color, ri);
        Tema.Escribir(g, valor, Tema.Grande, Tema.Texto, new Rectangle(Tema.D(16), Tema.D(58), Width - Tema.D(24), Tema.D(46)));
        Tema.Escribir(g, etiqueta, Tema.Pequena, Tema.TextoSec, new Rectangle(Tema.D(18), Height - Tema.D(30), Width - Tema.D(24), Tema.D(20)));
    }
}

class FraseTarjeta : Tarjeta
{
    Frase f; string cabecera;
    public FraseTarjeta(Frase f, string cabecera) { this.f = f; this.cabecera = cabecera; }

    public int AltoPara(int ancho)
    {
        return Tema.D(70) + TextRenderer.MeasureText("“" + f.Texto + "”", Tema.Cita, new Size(ancho - Tema.D(48), 1000), TextFormatFlags.WordBreak).Height;
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        Tema.Escribir(g, cabecera.ToUpperInvariant(), Tema.Pequena, Tema.AcentoClaro, new Rectangle(Tema.D(24), Tema.D(14), Width - Tema.D(48), Tema.D(18)));
        Tema.Escribir(g, "“" + f.Texto + "”", Tema.Cita, Tema.Texto, new Rectangle(Tema.D(24), Tema.D(36), Width - Tema.D(48), Height - Tema.D(66)),
            TextFormatFlags.Left | TextFormatFlags.Top | TextFormatFlags.WordBreak);
        if (f.Autor.Length > 0)
            Tema.Escribir(g, "— " + f.Autor, Tema.Pequena, Tema.TextoSec, new Rectangle(Tema.D(24), Height - Tema.D(30), Width - Tema.D(48), Tema.D(20)), TextFormatFlags.Right | TextFormatFlags.VerticalCenter);
    }

    protected override void OnResize(EventArgs e)
    {
        base.OnResize(e);
        int h = AltoPara(Width);
        if (Width > 0 && Math.Abs(Height - h) > 2) Height = h;
    }
}

// Aviso en banda con color, texto y botón opcional.
class Banda : Tarjeta
{
    public Banda(Color color, string glifo, string texto, string boton, Action accion)
    {
        Relleno = Tema.Mezcla(Tema.Tarjeta, color, 0.12);
        BackColor = Relleno;
        ColorBorde = Tema.Mezcla(Tema.Tarjeta, color, 0.45);
        Height = Tema.D(62);
        Width = Tema.D(800);
        Label ic = UI.Etiqueta(this, glifo, Tema.Iconos, color, Tema.D(16), 0, Tema.D(24), Height);
        ic.TextAlign = ContentAlignment.MiddleCenter;
        int wBoton = 0;
        if (boton != null)
        {
            Boton b = new Boton(boton, Boton.Estilo.Secundario);
            b.Location = new Point(Width - b.Width - Tema.D(14), (Height - b.Height) / 2);
            b.Anchor = AnchorStyles.Right | AnchorStyles.Top;
            b.Click += delegate { accion(); };
            Controls.Add(b);
            wBoton = b.Width + Tema.D(20);
        }
        Label l = UI.Etiqueta(this, texto, Tema.Normal, Tema.Texto, Tema.D(50), 0, Width - Tema.D(64) - wBoton, Height, AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top);
        l.TextAlign = ContentAlignment.MiddleLeft;
        l.AutoEllipsis = true;
    }
}

class VentanaPrincipal : Form
{
    Lateral lateral;
    Panel contenido;
    public string Seccion = "Inicio";

    public VentanaPrincipal()
    {
        Text = "Bunker Diario";
        Icon = Tema.IconoApp;
        BackColor = Tema.Fondo;
        ForeColor = Tema.Texto;
        Font = Tema.Normal;
        StartPosition = FormStartPosition.CenterScreen;
        Size = new Size(Tema.D(1140), Tema.D(780));
        MinimumSize = new Size(Tema.D(900), Tema.D(600));
        DoubleBuffered = true;

        contenido = new Panel();
        contenido.Dock = DockStyle.Fill;
        contenido.BackColor = Tema.Fondo;
        lateral = new Lateral();
        lateral.Dock = DockStyle.Left;
        lateral.Width = Tema.D(224);
        lateral.Navegar += Mostrar;
        Controls.Add(contenido);
        Controls.Add(lateral);
        Mostrar(Nucleo.CodigoCreado ? "Inicio" : "Guía");   // la primera vez, la guía
    }

    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); W32.BarraOscura(Handle); }

    protected override void OnShown(EventArgs e)
    {
        base.OnShown(e);
        if (Nucleo.AvisoManipulacion != null) { Dialogo.Info(this, "Estado manipulado", Nucleo.AvisoManipulacion); Nucleo.AvisoManipulacion = null; }
        if (!Nucleo.CodigoCreado && Dialogo.CrearCodigo(this)) Mostrar(Seccion);
    }

    public void Mostrar(string s)
    {
        Seccion = s;
        lateral.Seleccion = s;
        lateral.Invalidate();
        contenido.SuspendLayout();
        List<Control> viejos = contenido.Controls.Cast<Control>().ToList();
        contenido.Controls.Clear();
        foreach (Control c in viejos) c.Dispose();
        Pagina p;
        try { p = Paginas.Crear(s, this); }
        catch (Exception ex) { Log.Error(ex); p = new Pagina(s, "Error al cargar esta sección: " + ex.Message); }
        p.Dock = DockStyle.Fill;
        contenido.Controls.Add(p);
        contenido.ResumeLayout();
        p.Recolocar();
    }

    public void Recargar() { Mostrar(Seccion); }
}

// =============================================================================
//  PÁGINAS
// =============================================================================

static class Paginas
{
    public static Pagina Crear(string s, VentanaPrincipal v)
    {
        switch (s)
        {
            case "Tareas": return Tareas(v);
            case "Ejercicio": return Ejercicio(v);
            case "Progreso": return Progreso(v);
            case "Recordatorios": return Recordatorios(v);
            case "Frases": return FrasesPag(v);
            case "Ajustes": return Ajustes(v);
            case "Historial": return Historial(v);
            case "Guía": return Guia(v);
            default: return Inicio(v);
        }
    }

    // Tarjeta con cabecera (título + botón opcional) y contenido debajo.
    static Tarjeta TarjetaConTitulo(string titulo, string subtitulo, Boton boton, Control cuerpo, int altoCuerpo)
    {
        Tarjeta t = new Tarjeta();
        t.Width = Tema.D(800);
        int p = Tema.D(22);
        UI.Etiqueta(t, titulo, Tema.Subtitulo, Tema.Texto, p, Tema.D(16), t.Width - 2 * p - (boton != null ? boton.Width + Tema.D(10) : 0), Tema.D(28), AnchorStyles.Left | AnchorStyles.Top | AnchorStyles.Right);
        int y = Tema.D(48);
        if (!string.IsNullOrEmpty(subtitulo))
        {
            UI.Etiqueta(t, subtitulo, Tema.Pequena, Tema.TextoSec, p, Tema.D(44), t.Width - 2 * p - (boton != null ? boton.Width + Tema.D(10) : 0), Tema.D(20), AnchorStyles.Left | AnchorStyles.Top | AnchorStyles.Right);
            y = Tema.D(72);
        }
        if (boton != null)
        {
            boton.Location = new Point(t.Width - p - boton.Width, Tema.D(16));
            boton.Anchor = AnchorStyles.Top | AnchorStyles.Right;
            t.Controls.Add(boton);
        }
        if (cuerpo != null)
        {
            cuerpo.SetBounds(p, y + Tema.D(6), t.Width - 2 * p, altoCuerpo);
            cuerpo.Anchor = AnchorStyles.Left | AnchorStyles.Top | AnchorStyles.Right;
            t.Controls.Add(cuerpo);
            t.Height = y + Tema.D(6) + altoCuerpo + p;
        }
        else t.Height = y + p;
        return t;
    }

    static void BandaPendientes(Pagina p, VentanaPrincipal v)
    {
        if (!Nucleo.HayPendientes) return;
        p.Agregar(new Banda(Tema.AcentoClaro, Glifo.Info, "Tienes cambios pendientes: se aplicarán mañana automáticamente.", "Aplicar ya", delegate
        {
            if (!Dialogo.PedirCodigo(v, "Aplicar cambios ya", "Los cambios de horario, tareas y rutina se aplican al día siguiente. Para aplicarlos ahora necesitas el código de emergencia (no rompe la racha).", "Aplicar ya")) return;
            Nucleo.AplicarYa();
            v.Recargar();
        }));
    }

    // ------------------------------------------------------------------ Inicio

    static Pagina Inicio(VentanaPrincipal v)
    {
        DateTime ahora = Nucleo.Ahora();
        string saludo = Nucleo.Deseada.Saludo;
        Pagina p = new Pagina(string.IsNullOrEmpty(saludo) ? "Inicio" : saludo, Nucleo.FechaLarga(ahora));

        if (!Nucleo.CodigoCreado)
            p.Agregar(new Banda(Tema.Ambar, Glifo.Aviso, "Crea tu código de emergencia: hasta entonces el búnker no se activará.", "Crear código", delegate
            {
                if (Dialogo.CrearCodigo(v)) v.Recargar();
            }));
        if (Nucleo.RelojAtrasado)
            p.Agregar(new Banda(Tema.Ambar, Glifo.Reloj, "El reloj de Windows está atrasado. Bunker Diario usa la hora real.", null, null));
        BandaPendientes(p, v);

        List<Tarea> hoy = Nucleo.TareasDeHoy();
        int hechas = hoy.Count(Nucleo.Hecha);
        string estadoBunker;
        Color colorBunker = Tema.AcentoClaro;
        if (!Nucleo.HoyActivo) { estadoBunker = "Libre"; colorBunker = Tema.TextoSec; }
        else if (Nucleo.EstadoHoy == 'C') { estadoBunker = "Hecho"; colorBunker = Tema.Verde; }
        else if (Nucleo.EstadoHoy == 'S') { estadoBunker = "Saltado"; colorBunker = Tema.Ambar; }
        else if (Nucleo.EstadoHoy == 'F') { estadoBunker = "Fallado"; colorBunker = Tema.Rojo; }
        else estadoBunker = Config.FormatoHora(Nucleo.Activa.Hora);

        FilaTarjetas fila = p.Agregar(new FilaTarjetas(Tema.D(132)));
        int racha = Nucleo.Racha();
        fila.Controls.Add(new StatTarjeta(Glifo.Rayo, racha.ToString(), racha == 1 ? "día de racha" : "días de racha", Tema.Ambar));
        fila.Controls.Add(new StatTarjeta(Glifo.Estrella, Math.Max(racha, Nucleo.E.MejorRacha).ToString(), "mejor racha", Tema.AcentoClaro));
        fila.Controls.Add(new StatTarjeta(Glifo.Tareas, hechas + "/" + hoy.Count, "tareas de hoy", Tema.Verde));
        fila.Controls.Add(new StatTarjeta(Glifo.Candado, estadoBunker, "búnker de hoy", colorBunker));

        if (Nucleo.PuedeUsarComodin)
        {
            int quedan = Nucleo.ComodinesRestantes();
            p.Agregar(new Banda(Tema.AcentoClaro, Glifo.Comodin,
                (quedan == 1 ? "Te queda 1 comodín" : "Te quedan " + quedan + " comodines") + " esta semana: un día de descanso que no rompe la racha.", "Usar hoy", delegate
            {
                if (!Dialogo.Confirmar(v, "Usar un comodín", "Hoy quedará como día de descanso: el búnker no se activará y la racha no se rompe (pero tampoco suma).", "Usar comodín", false)) return;
                Nucleo.UsarComodin();
                v.Recargar();
            }));
        }

        p.Agregar(new FraseTarjeta(Frases.DeHoy(), "Frase del día"));

        // Resumen: el domingo el de esta semana, el lunes el de la pasada.
        if (ahora.DayOfWeek == DayOfWeek.Sunday) p.Agregar(new ResumenTarjeta("Tu semana", Resumen.LunesDe(ahora)));
        else if (ahora.DayOfWeek == DayOfWeek.Monday) p.Agregar(new ResumenTarjeta("Resumen de la semana pasada", Resumen.LunesDe(ahora).AddDays(-7)));

        ListaFilas lista = new ListaFilas();
        lista.Reordenar = lista.Editar = lista.Borrar = false;
        lista.TextoVacio = Nucleo.HoyActivo ? "No hay tareas configuradas." : "Hoy es día libre.";
        foreach (Tarea t in hoy)
        {
            bool h = Nucleo.Hecha(t);
            lista.Filas.Add(new Fila(h ? Glifo.Check : t.GlifoTipo, t.Nombre, h ? "Hecha" : t.Descripcion, h ? Tema.Verde : Tema.AcentoClaro));
        }
        lista.Ajustar();
        Boton adelantar = new Boton("Hacer las tareas ahora", Boton.Estilo.Primario, Glifo.Play);
        adelantar.Enabled = Nucleo.PuedeAdelantar;
        adelantar.Click += delegate { Controlador.Instancia.AdelantarBunker(v); };
        string sub = !Nucleo.HoyActivo ? "Día libre según tus ajustes." :
            Nucleo.DiaCerrado ? "El día ya está cerrado." :
            "El búnker se activará a las " + Config.FormatoHora(Nucleo.Activa.Hora) + ". Puedes adelantarte cuando quieras.";
        p.Agregar(TarjetaConTitulo("Tareas de hoy", sub, adelantar, lista, lista.Height));

        if (ServidorDatos.AccesoNexus != null)
            p.Agregar(new Banda(Tema.Rojo, Glifo.Rayo, "Tu disciplina también vive en NEXUS-R: racha, XP, misiones e insignias en el mundo Disciplina.", "Abrir NEXUS", delegate { ServidorDatos.AbrirNexus(); }));
        return p;
    }

    // ------------------------------------------------------------------ Guía

    // Tarjeta de la guía: icono, título, texto que se ajusta a lo ancho y, si hace falta, un botón.
    static Tarjeta TarjetaGuia(string glifo, string titulo, string texto, string boton, Action accion)
    {
        Tarjeta t = new Tarjeta();
        t.Width = Tema.D(800);
        UI.Etiqueta(t, glifo, Tema.Iconos, Tema.AcentoClaro, Tema.D(22), Tema.D(20), Tema.D(28), Tema.D(26));
        UI.Etiqueta(t, titulo, Tema.Subtitulo, Tema.Texto, Tema.D(60), Tema.D(16), Tema.D(700), Tema.D(28), AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top);
        int ancho = Tema.D(700);
        int alto = TextRenderer.MeasureText(texto, Tema.Normal, new Size(ancho, 4000), TextFormatFlags.WordBreak).Height + Tema.D(8);
        Label l = UI.Etiqueta(t, texto, Tema.Normal, Tema.TextoSec, Tema.D(60), Tema.D(50), ancho, alto, AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top);
        l.AutoEllipsis = false;
        int y = Tema.D(50) + alto + Tema.D(10);
        if (boton != null && accion != null)
        {
            Boton b = new Boton(boton, Boton.Estilo.Secundario, glifo);
            b.Location = new Point(Tema.D(60), y);
            b.Click += delegate { accion(); };
            t.Controls.Add(b);
            y += b.Height + Tema.D(10);
        }
        t.Height = y + Tema.D(12);
        return t;
    }

    static Pagina Guia(VentanaPrincipal v)
    {
        Pagina p = new Pagina("Guía", "Cómo funciona Bunker Diario, qué hacer el primer día y dónde se guardan tus datos. Puedes volver aquí cuando quieras.");
        if (!Nucleo.CodigoCreado)
            p.Agregar(new Banda(Tema.Ambar, Glifo.Candado, "Primer paso: crea tu código de emergencia. Sin él, el búnker no se activa.", "Crear código",
                delegate { if (Dialogo.CrearCodigo(v)) v.Recargar(); }));

        p.Agregar(TarjetaGuia(Glifo.Reloj, "1. Qué hace el búnker",
            "Cada día activo, a la hora que elijas, Bunker Diario ocupa toda la pantalla y no te deja usar el PC hasta que cumplas tus tareas de ese día. " +
            "Unos minutos antes te avisa. Mientras está activo bloquea los atajos de teclado y el Administrador de tareas. " +
            "Al completar la última tarea se abre solo y el día cuenta para tu racha.", null, null));

        p.Agregar(TarjetaGuia(Glifo.Candado, "2. Tu código de emergencia",
            "Es lo primero que hay que crear (Ajustes → Código de emergencia). Sirve para salir del búnker en una emergencia (rompe la racha), " +
            "para aplicar hoy mismo un cambio de configuración (no rompe la racha) y para cerrar el programa. " +
            "Apúntalo en un sitio seguro: solo se guarda su huella, así que nadie puede recuperarlo, ni siquiera tú.",
            "Ir a Ajustes", delegate { v.Mostrar("Ajustes"); }));

        p.Agregar(TarjetaGuia(Glifo.Tareas, "3. Tus tareas",
            "En Tareas eliges lo que tendrás que hacer cada día. Hay cinco tipos: simple (la marcas como hecha), foto (una foto con el móvil o la cámara del PC, " +
            "por ejemplo de la cama hecha), texto (escribir un mínimo de palabras, como tus objetivos del día), rutina (tu entrenamiento) y pesaje (tu peso y tus medidas un día a la semana, con foto si quieres). " +
            "Para que no puedas hacer trampa en el momento, los cambios se aplican al día siguiente.",
            "Ir a Tareas", delegate { v.Mostrar("Tareas"); }));

        p.Agregar(TarjetaGuia(Glifo.Ejercicio, "4. Tu entrenamiento",
            "En Ejercicio defines la rutina: cada ejercicio con su unidad (repeticiones, segundos…) y su marca inicial. " +
            "Cada día apuntas lo que haces y tienes que igualar tu última marca, o superarla si activas el modo superar en Ajustes. Así la rutina crece contigo.",
            "Ir a Ejercicio", delegate { v.Mostrar("Ejercicio"); }));

        p.Agregar(TarjetaGuia(Glifo.Movil, "5. Fotos con el móvil",
            "Las tareas de foto y el pesaje enseñan un código QR: escanéalo con la cámara del móvil, haz la foto y llega sola al PC. " +
            "El móvil tiene que estar en la misma Wi-Fi que el PC, y la red de Windows marcada como privada. Con Ajustes → Probar ahora compruebas que funciona.",
            "Ir a Ajustes", delegate { v.Mostrar("Ajustes"); }));

        p.Agregar(TarjetaGuia(Glifo.Calendario, "6. Días libres, comodines y racha",
            "En Ajustes eliges los días activos: los demás son libres y no cuentan. Los comodines son días de descanso que puedes usar cada semana sin romper la racha. " +
            "La racha suma cada día completado y se rompe si un día activo no lo completas o sales con el código de emergencia. " +
            "El reloj está vigilado: atrasar la hora del PC no sirve.", null, null));

        p.Agregar(TarjetaGuia(Glifo.Progreso, "7. Tu progreso",
            "Progreso enseña tu peso, tus medidas, las fotos de antes y después y el resumen de la semana. Historial guarda cómo terminó cada día. " +
            "Recordatorios te avisa durante el día (beber agua, comer…) y en Frases eliges las frases que te motivan en el búnker.",
            "Ver mi progreso", delegate { v.Mostrar("Progreso"); }));

        p.Agregar(TarjetaGuia(Glifo.Carpeta, "8. Dónde se guardan tus datos",
            "Todo se queda en este PC, en " + Rutas.Datos + ":\n" +
            "• config.ini: tu horario, tareas, rutina, recordatorios y frases.\n" +
            "• estado.dat: tu racha y tu historial, firmados (si alguien los edita a mano, la racha se reinicia).\n" +
            "• registros: pesajes, medidas, ejercicios, textos y la carpeta fotos.\n" +
            "Para hacer una copia de seguridad o pasarte a otro PC, copia esa carpeta entera. Si usas NEXUS-R, sus copias automáticas ya la incluyen. Nada sale de tu PC: no hay cuentas ni nube.",
            "Abrir la carpeta de datos", delegate { try { Process.Start("explorer.exe", "\"" + Rutas.Datos + "\""); } catch (Exception ex) { Log.Error(ex); } }));

        p.Agregar(TarjetaGuia(Glifo.Rayo, "9. NEXUS-R",
            "Si instalas NEXUS-R en este PC, tu racha, tu peso, tus fotos y tu entrenamiento aparecen solos en su mundo Disciplina, con niveles, misiones e insignias. " +
            "NEXUS solo los lee: nunca puede cambiar el búnker.",
            ServidorDatos.AccesoNexus != null ? "Abrir NEXUS" : null, delegate { ServidorDatos.AbrirNexus(); }));

        p.Agregar(TarjetaGuia(Glifo.Cerrar, "10. Cerrar o desinstalar",
            "Bunker Diario arranca con Windows y vive en la bandeja, junto al reloj. Para cerrarlo hace falta el código de emergencia (Ajustes → Salir). " +
            "Para quitarlo del todo, ejecuta desinstalar.bat de la carpeta del programa: deja el PC como estaba. Tus datos siguen en la carpeta de datos hasta que la borres.", null, null));
        return p;
    }

    // ------------------------------------------------------------------ Tareas

    static Pagina Tareas(VentanaPrincipal v)
    {
        Pagina p = new Pagina("Tareas", "Lo que tendrás que hacer cada día para desbloquear el PC. Los cambios se aplican mañana.");
        BandaPendientes(p, v);
        List<Tarea> lst = Nucleo.Deseada.Tareas;
        ListaFilas lista = new ListaFilas();
        lista.TextoVacio = "No hay tareas. Sin tareas, el búnker no se activa.";
        foreach (Tarea t in lst) lista.Filas.Add(new Fila(t.GlifoTipo, t.Nombre, t.Descripcion));
        lista.Ajustar();
        Action guardar = delegate { Nucleo.GuardarDeseada(); v.Recargar(); };
        lista.AlSubir = delegate(int i) { if (i > 0) { Tarea t = lst[i]; lst.RemoveAt(i); lst.Insert(i - 1, t); guardar(); } };
        lista.AlBajar = delegate(int i) { if (i < lst.Count - 1) { Tarea t = lst[i]; lst.RemoveAt(i); lst.Insert(i + 1, t); guardar(); } };
        lista.AlEditar = delegate(int i) { Tarea t = EditarTarea(v, lst[i]); if (t != null) { lst[i] = t; guardar(); } };
        lista.AlBorrar = delegate(int i)
        {
            if (Dialogo.Confirmar(v, "Borrar tarea", "¿Borrar «" + lst[i].Nombre + "»? Se aplicará mañana.", "Borrar", true)) { lst.RemoveAt(i); guardar(); }
        };
        Boton nueva = new Boton("Añadir tarea", Boton.Estilo.Primario, Glifo.Mas);
        nueva.Click += delegate { Tarea t = EditarTarea(v, null); if (t != null) { lst.Add(t); guardar(); } };
        p.Agregar(TarjetaConTitulo("Tus tareas", lst.Count + (lst.Count == 1 ? " tarea" : " tareas") + " · pasa el ratón por encima para editar", nueva, lista, lista.Height));
        return p;
    }

    static Tarea EditarTarea(VentanaPrincipal v, Tarea original)
    {
        using (FormDialogo d = new FormDialogo(original == null ? "Nueva tarea" : "Editar tarea", null))
        {
            Desplegable tipo = d.Campo("Tipo", new Desplegable(), Tema.D(34));
            foreach (string n in Tarea.NombresTipos) tipo.Items.Add(n);
            CajaTexto nombre = d.Campo("Nombre", new CajaTexto(false), Tema.D(38));
            Label lParam = d.Texto("", Tema.TextoSec);
            CajaTexto param = d.Campo(null, new CajaTexto(false), Tema.D(38));
            tipo.SelectedIndexChanged += delegate
            {
                string t = Tarea.Tipos[Math.Max(0, tipo.SelectedIndex)];
                param.Enabled = t == "temporizador" || t == "texto" || t == "pesaje";
                lParam.Text = t == "temporizador" ? "Minutos reales del temporizador" :
                              t == "texto" ? "Palabras mínimas" :
                              t == "pesaje" ? "Día de la semana (L, M, X, J, V, S o D). Añade «foto» para exigirla: «L foto»" :
                              t == "foto" ? "Abre la Cámara y espera una foto nueva." :
                              t == "rutina" ? "Usa los ejercicios de la sección Ejercicio." : "Se marca con un clic.";
                if (!param.Enabled) param.Text = "";
                else if (param.Text == "") param.Text = t == "temporizador" ? "10" : t == "texto" ? "30" : "L";
            };
            if (original != null)
            {
                tipo.SelectedIndex = Array.IndexOf(Tarea.Tipos, original.Tipo);
                nombre.Text = original.Nombre;
                param.Text = original.Param;
            }
            else tipo.SelectedIndex = 0;
            d.Validar = delegate
            {
                string t = Tarea.Tipos[Math.Max(0, tipo.SelectedIndex)];
                if (nombre.Text.Trim().Length == 0) return "Ponle un nombre.";
                string id = t + ":" + nombre.Text.Trim().ToLowerInvariant();
                if (Nucleo.Deseada.Tareas.Any(x => x != original && x.Id == id)) return "Ya hay una tarea igual.";
                int n;
                if ((t == "temporizador" || t == "texto") && (!int.TryParse(param.Text.Trim(), out n) || n < 1 || n > 600)) return "Escribe un número entre 1 y 600.";
                string pp = param.Text.Trim().ToUpperInvariant();
                if (t == "pesaje" && (pp.Length == 0 || Config.LetrasDias.IndexOf(pp[0]) < 0 || (pp.Length > 1 && pp.Substring(1).Trim() != "FOTO")))
                    return "Escribe una letra (L, M, X, J, V, S o D) y opcionalmente «foto».";
                return null;
            };
            d.Finalizar(original == null ? "Añadir" : "Guardar");
            d.Shown += delegate { nombre.Caja.Focus(); };
            if (d.Mostrar(v) != DialogResult.OK) return null;
            Tarea r = new Tarea();
            r.Tipo = Tarea.Tipos[tipo.SelectedIndex];
            r.Nombre = nombre.Text.Trim();
            string pr = param.Text.Trim().ToUpperInvariant();
            r.Param = r.Tipo == "pesaje" ? pr.Substring(0, 1) + (pr.Length > 1 ? " foto" : "") : param.Enabled ? param.Text.Trim() : "";
            return r;
        }
    }

    // ------------------------------------------------------------------ Ejercicio

    static Pagina Ejercicio(VentanaPrincipal v)
    {
        Pagina p = new Pagina("Ejercicio", "Tu rutina con progresión: cada día te pide igualar o superar lo del último día.");
        BandaPendientes(p, v);
        List<Ejercicio> lst = Nucleo.Deseada.Rutina;
        ListaFilas lista = new ListaFilas();
        lista.TextoVacio = "No hay ejercicios en la rutina.";
        foreach (Ejercicio e in lst)
        {
            List<KeyValuePair<DateTime, double>> s = Registros.SerieEjercicio(e.Nombre);
            string sub = (s.Count == 0 ? "Empieza con " + Registros.Num(e.Inicial) + " " + e.Unidad :
                "Último: " + Registros.Num(s.Last().Value) + " " + e.Unidad + " · mejor: " + Registros.Num(s.Max(x => x.Value)) + " · " + s.Count + " sesiones")
                + " · sube " + Registros.Num(e.Sube) + " por día";
            lista.Filas.Add(new Fila(Glifo.Ejercicio, e.Nombre, sub));
        }
        lista.Ajustar();
        Action guardar = delegate { Nucleo.GuardarDeseada(); v.Recargar(); };
        lista.AlSubir = delegate(int i) { if (i > 0) { Ejercicio t = lst[i]; lst.RemoveAt(i); lst.Insert(i - 1, t); guardar(); } };
        lista.AlBajar = delegate(int i) { if (i < lst.Count - 1) { Ejercicio t = lst[i]; lst.RemoveAt(i); lst.Insert(i + 1, t); guardar(); } };
        lista.AlEditar = delegate(int i) { Ejercicio e = EditarEjercicio(v, lst[i]); if (e != null) { lst[i] = e; guardar(); } };
        lista.AlBorrar = delegate(int i)
        {
            if (Dialogo.Confirmar(v, "Quitar ejercicio", "¿Quitar «" + lst[i].Nombre + "» de la rutina? Su historial se conserva.", "Quitar", true)) { lst.RemoveAt(i); guardar(); }
        };
        Boton nuevo = new Boton("Añadir ejercicio", Boton.Estilo.Primario, Glifo.Mas);
        nuevo.Click += delegate { Ejercicio e = EditarEjercicio(v, null); if (e != null) { lst.Add(e); guardar(); } };
        p.Agregar(TarjetaConTitulo("Rutina", "Se usa en las tareas de tipo «Rutina de ejercicio»", nuevo, lista, lista.Height));

        // Evolución
        List<string> nombres = lst.Select(e => e.Nombre).ToList();
        foreach (string n in Registros.EjerciciosRegistrados()) if (!nombres.Any(x => x.Equals(n, StringComparison.OrdinalIgnoreCase))) nombres.Add(n);
        Panel cuerpo = new Panel();
        cuerpo.BackColor = Tema.Tarjeta;
        cuerpo.Width = Tema.D(700);
        Desplegable selector = new Desplegable();
        selector.SetBounds(0, 0, Tema.D(260), Tema.D(30));
        foreach (string n in nombres) selector.Items.Add(n);
        cuerpo.Controls.Add(selector);
        Grafica graf = new Grafica();
        graf.SetBounds(0, Tema.D(44), cuerpo.Width, Tema.D(260));
        graf.Anchor = AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top;
        cuerpo.Controls.Add(graf);
        selector.SelectedIndexChanged += delegate
        {
            string n = selector.SelectedItem as string;
            graf.Datos = n == null ? new List<KeyValuePair<DateTime, double>>() : Registros.SerieEjercicio(n);
            Ejercicio e = lst.FirstOrDefault(x => x.Nombre.Equals(n, StringComparison.OrdinalIgnoreCase));
            graf.Unidad = e != null ? e.Unidad : "";
            graf.Invalidate();
        };
        if (selector.Items.Count > 0) selector.SelectedIndex = 0;
        else selector.Visible = false;
        p.Agregar(TarjetaConTitulo("Evolución", "Un punto por sesión", null, cuerpo, Tema.D(304)));
        return p;
    }

    static Ejercicio EditarEjercicio(VentanaPrincipal v, Ejercicio original)
    {
        using (FormDialogo d = new FormDialogo(original == null ? "Nuevo ejercicio" : "Editar ejercicio", null))
        {
            CajaTexto nombre = d.Campo("Nombre", new CajaTexto(false), Tema.D(38));
            CajaTexto unidad = d.Campo("Unidad (reps, seg, kg, km…)", new CajaTexto(false), Tema.D(38));
            CajaTexto inicial = d.Campo("Valor del primer día", new CajaTexto(false), Tema.D(38));
            CajaTexto sube = d.Campo("Cuánto sube el objetivo cada día", new CajaTexto(false), Tema.D(38));
            Ejercicio o = original ?? new Ejercicio();
            nombre.Text = o.Nombre;
            unidad.Text = o.Unidad;
            inicial.Text = Registros.Num(o.Inicial);
            sube.Text = Registros.Num(o.Sube);
            double vi = 0, vs = 0;
            d.Validar = delegate
            {
                if (nombre.Text.Trim().Length == 0) return "Ponle un nombre.";
                if (!Registros.LeerNum(inicial.Text, out vi) || vi < 0) return "El valor del primer día debe ser un número.";
                if (!Registros.LeerNum(sube.Text, out vs) || vs < 0) return "Lo que sube cada día debe ser un número (0 o más).";
                if (Nucleo.Deseada.Rutina.Any(x => x != original && x.Nombre.Equals(nombre.Text.Trim(), StringComparison.OrdinalIgnoreCase))) return "Ese ejercicio ya está en la rutina.";
                return null;
            };
            d.Finalizar(original == null ? "Añadir" : "Guardar");
            d.Shown += delegate { nombre.Caja.Focus(); };
            if (d.Mostrar(v) != DialogResult.OK) return null;
            Ejercicio e = new Ejercicio();
            e.Nombre = nombre.Text.Trim();
            e.Unidad = unidad.Text.Trim().Length == 0 ? "reps" : unidad.Text.Trim();
            e.Inicial = vi;
            e.Sube = vs;
            return e;
        }
    }

    // ------------------------------------------------------------------ Recordatorios

    static Pagina Recordatorios(VentanaPrincipal v)
    {
        Pagina p = new Pagina("Recordatorios", "Avisos durante el día en la esquina de la pantalla, sin robarte el foco. Los cambios se aplican al momento.");
        List<Recordatorio> lst = Nucleo.Deseada.Recordatorios;
        ListaFilas lista = new ListaFilas();
        lista.Reordenar = false;
        lista.TextoVacio = "No hay recordatorios.";
        foreach (Recordatorio r in lst) lista.Filas.Add(new Fila(r.Periodico ? Glifo.Cronometro : Glifo.Reloj, r.Texto, r.Descripcion));
        lista.Ajustar();
        Action guardar = delegate { Nucleo.GuardarDeseada(); Controlador.Instancia.RecordatoriosCambiados(); v.Recargar(); };
        lista.AlEditar = delegate(int i) { Recordatorio r = EditarRecordatorio(v, lst[i]); if (r != null) { lst[i] = r; guardar(); } };
        lista.AlBorrar = delegate(int i)
        {
            if (Dialogo.Confirmar(v, "Borrar recordatorio", "¿Borrar «" + lst[i].Texto + "»?", "Borrar", true)) { lst.RemoveAt(i); guardar(); }
        };
        Boton nuevo = new Boton("Añadir recordatorio", Boton.Estilo.Primario, Glifo.Mas);
        nuevo.Click += delegate { Recordatorio r = EditarRecordatorio(v, null); if (r != null) { lst.Add(r); guardar(); } };
        p.Agregar(TarjetaConTitulo("Tus recordatorios", "Botones del aviso: Hecho / 10 min más", nuevo, lista, lista.Height));
        return p;
    }

    static Recordatorio EditarRecordatorio(VentanaPrincipal v, Recordatorio original)
    {
        using (FormDialogo d = new FormDialogo(original == null ? "Nuevo recordatorio" : "Editar recordatorio", null))
        {
            CajaTexto texto = d.Campo("Texto", new CajaTexto(false), Tema.D(38));
            Desplegable tipo = d.Campo("Cuándo", new Desplegable(), Tema.D(34));
            tipo.Items.Add("A una hora fija, todos los días");
            tipo.Items.Add("Cada N minutos, dentro de un horario");
            CajaTexto hora = d.Campo("Hora (HH:mm)", new CajaTexto(false), Tema.D(38));
            CajaTexto minutos = d.Campo("Cada cuántos minutos", new CajaTexto(false), Tema.D(38));
            CajaTexto rango = d.Campo("Horario (HH:mm-HH:mm)", new CajaTexto(false), Tema.D(38));
            Recordatorio o = original ?? new Recordatorio();
            texto.Text = o.Texto;
            hora.Text = Config.FormatoHora(o.Hora);
            minutos.Text = o.Minutos.ToString();
            rango.Text = o.Rango;
            tipo.SelectedIndexChanged += delegate
            {
                bool per = tipo.SelectedIndex == 1;
                hora.Enabled = !per; minutos.Enabled = per; rango.Enabled = per;
                hora.Invalidate(); minutos.Invalidate(); rango.Invalidate();
            };
            tipo.SelectedIndex = o.Periodico ? 1 : 0;
            TimeSpan h, a, b; int n = 0;
            d.Validar = delegate
            {
                if (texto.Text.Trim().Length == 0) return "Escribe el texto del recordatorio.";
                if (tipo.SelectedIndex == 0) { if (!Config.LeerHora(hora.Text, out h)) return "La hora debe ser HH:mm (por ejemplo 14:30)."; }
                else
                {
                    if (!int.TryParse(minutos.Text.Trim(), out n) || n < 1 || n > 1440) return "Los minutos deben estar entre 1 y 1440.";
                    string[] rg = rango.Text.Split('-');
                    if (rg.Length != 2 || !Config.LeerHora(rg[0], out a) || !Config.LeerHora(rg[1], out b)) return "El horario debe ser HH:mm-HH:mm (por ejemplo 09:00-22:00).";
                }
                return null;
            };
            d.Finalizar(original == null ? "Añadir" : "Guardar");
            d.Shown += delegate { texto.Caja.Focus(); };
            if (d.Mostrar(v) != DialogResult.OK) return null;
            Recordatorio r = new Recordatorio();
            r.Texto = texto.Text.Trim();
            r.Periodico = tipo.SelectedIndex == 1;
            if (r.Periodico)
            {
                int.TryParse(minutos.Text.Trim(), out r.Minutos);
                string[] rg = rango.Text.Split('-');
                Config.LeerHora(rg[0], out r.Desde);
                Config.LeerHora(rg[1], out r.Hasta);
            }
            else Config.LeerHora(hora.Text, out r.Hora);
            return r;
        }
    }

    // ------------------------------------------------------------------ Frases

    static Pagina FrasesPag(VentanaPrincipal v)
    {
        int propias = Nucleo.Deseada.Frases.Count;
        Pagina p = new Pagina("Frases", Frases.Incluidas.Length + " incluidas + " + propias + (propias == 1 ? " tuya" : " tuyas") +
            ". Rotación barajada: no se repite ninguna hasta agotarlas (quedan " + Frases.Restantes() + ").");
        p.Agregar(new FraseTarjeta(Frases.DeHoy(), "Frase de hoy"));
        List<Frase> lst = Nucleo.Deseada.Frases;
        ListaFilas lista = new ListaFilas();
        lista.Reordenar = false;
        lista.TextoVacio = "Aún no has añadido frases tuyas.";
        foreach (Frase f in lst) lista.Filas.Add(new Fila(Glifo.Frases, f.Texto, f.Autor.Length > 0 ? f.Autor : "Sin autor"));
        lista.Ajustar();
        Action guardar = delegate { Nucleo.GuardarDeseada(); v.Recargar(); };
        lista.AlEditar = delegate(int i) { Frase f = EditarFrase(v, lst[i]); if (f != null) { lst[i] = f; guardar(); } };
        lista.AlBorrar = delegate(int i)
        {
            if (Dialogo.Confirmar(v, "Borrar frase", "¿Borrar esta frase?", "Borrar", true)) { lst.RemoveAt(i); guardar(); }
        };
        Boton nueva = new Boton("Añadir frase", Boton.Estilo.Primario, Glifo.Mas);
        nueva.Click += delegate { Frase f = EditarFrase(v, null); if (f != null) { lst.Add(f); guardar(); } };
        p.Agregar(TarjetaConTitulo("Tus frases", "Entran en la rotación junto a las incluidas", nueva, lista, lista.Height));
        return p;
    }

    static Frase EditarFrase(VentanaPrincipal v, Frase original)
    {
        using (FormDialogo d = new FormDialogo(original == null ? "Nueva frase" : "Editar frase", null))
        {
            CajaTexto texto = d.Campo("Frase", new CajaTexto(true), Tema.D(90));
            CajaTexto autor = d.Campo("Autor (opcional)", new CajaTexto(false), Tema.D(38));
            if (original != null) { texto.Text = original.Texto; autor.Text = original.Autor; }
            d.Validar = delegate { return texto.Text.Trim().Length == 0 ? "Escribe la frase." : null; };
            d.Finalizar(original == null ? "Añadir" : "Guardar");
            d.Shown += delegate { texto.Caja.Focus(); };
            if (d.Mostrar(v) != DialogResult.OK) return null;
            return new Frase(texto.Text.Trim().Replace("\r", " ").Replace("\n", " "), autor.Text.Trim());
        }
    }

    // ------------------------------------------------------------------ Ajustes

    static Label Rotulo(Control padre, string titulo, string ayuda, int y)
    {
        UI.Etiqueta(padre, titulo, Tema.Negrita, Tema.Texto, Tema.D(22), y, Tema.D(330), Tema.D(22));
        return UI.Etiqueta(padre, ayuda, Tema.Pequena, Tema.TextoSec, Tema.D(22), y + Tema.D(22), Tema.D(330), Tema.D(18));
    }

    static Pagina Ajustes(VentanaPrincipal v)
    {
        Pagina p = new Pagina("Ajustes", "Configuración protegida: lo que cambies hoy se aplica mañana (o ya, con el código de emergencia).");
        BandaPendientes(p, v);
        Config c = Nucleo.Deseada;
        int xc = Tema.D(380);

        // --- Búnker ---
        Tarjeta tb = new Tarjeta();
        tb.Width = Tema.D(800);
        UI.Etiqueta(tb, "Búnker", Tema.Subtitulo, Tema.Texto, Tema.D(22), Tema.D(16), Tema.D(400), Tema.D(28));
        int y = Tema.D(62);
        Rotulo(tb, "Hora de activación", "Formato HH:mm", y);
        CajaTexto hora = new CajaTexto(false); hora.SetBounds(xc, y + Tema.D(2), Tema.D(100), Tema.D(36)); hora.Text = Config.FormatoHora(c.Hora); tb.Controls.Add(hora);
        y += Tema.D(62);
        Rotulo(tb, "Días activos", "Los demás son días libres (no rompen la racha)", y);
        ChipsDias dias = new ChipsDias(); dias.Location = new Point(xc, y); dias.Dias = c.Dias; tb.Controls.Add(dias);
        y += Tema.D(62);
        Rotulo(tb, "Aviso previo", "Minutos antes de activarse (0 = sin aviso)", y);
        CajaTexto aviso = new CajaTexto(false); aviso.SetBounds(xc, y + Tema.D(2), Tema.D(100), Tema.D(36)); aviso.Text = c.AvisoPrevio.ToString(); tb.Controls.Add(aviso);
        y += Tema.D(62);
        Label ayudaAdmin = Rotulo(tb, "Bloquear Administrador de tareas", AdminTareas.PuedeBloquear ? "Solo mientras el búnker está activo" : "Falta el permiso: vuelve a ejecutar instalar.bat", y);
        if (!AdminTareas.PuedeBloquear) ayudaAdmin.ForeColor = Tema.Ambar;
        Interruptor admin = new Interruptor(); admin.Location = new Point(xc, y + Tema.D(6)); admin.Activo = c.BloquearAdministrador; tb.Controls.Add(admin);
        y += Tema.D(62);
        Rotulo(tb, "Rutina en modo superar", "Apagado: basta con igualar tu último día", y);
        Interruptor superar = new Interruptor(); superar.Location = new Point(xc, y + Tema.D(6)); superar.Activo = c.EjercicioSuperar; tb.Controls.Add(superar);
        y += Tema.D(62);
        Rotulo(tb, "Saludo", "Aparece en el búnker y en Inicio", y);
        CajaTexto saludo = new CajaTexto(false); saludo.SetBounds(xc, y + Tema.D(2), Tema.D(300), Tema.D(36)); saludo.Text = c.Saludo; tb.Controls.Add(saludo);
        y += Tema.D(62);
        Rotulo(tb, "Comodines por semana", "Días de descanso que no rompen la racha (0-7)", y);
        CajaTexto comodines = new CajaTexto(false); comodines.SetBounds(xc, y + Tema.D(2), Tema.D(100), Tema.D(36)); comodines.Text = c.Comodines.ToString(); tb.Controls.Add(comodines);
        y += Tema.D(62);
        Rotulo(tb, "Medidas corporales", "Se apuntan en el pesaje, en cm (separadas por comas)", y);
        CajaTexto medidas = new CajaTexto(false); medidas.SetBounds(xc, y + Tema.D(2), Tema.D(300), Tema.D(36)); medidas.Text = string.Join(", ", c.Medidas); tb.Controls.Add(medidas);
        y += Tema.D(62);
        Label error = UI.Etiqueta(tb, "", Tema.Normal, Tema.Rojo, Tema.D(22), y, Tema.D(700), Tema.D(22));
        y += Tema.D(28);
        Boton guardar = new Boton("Guardar (se aplica mañana)", Boton.Estilo.Primario, Glifo.Check);
        guardar.Location = new Point(Tema.D(22), y);
        Boton aplicar = new Boton("Guardar y aplicar ya", Boton.Estilo.Secundario, Glifo.Candado);
        aplicar.Location = new Point(guardar.Right + Tema.D(10), y);
        tb.Controls.Add(guardar); tb.Controls.Add(aplicar);
        tb.Height = y + guardar.Height + Tema.D(22);
        Func<bool> volcar = delegate
        {
            TimeSpan h; int a, cm;
            if (!Config.LeerHora(hora.Text, out h)) { error.Text = "La hora debe ser HH:mm (por ejemplo 08:00)."; return false; }
            if (!int.TryParse(aviso.Text.Trim(), out a) || a < 0 || a > 120) { error.Text = "El aviso previo debe estar entre 0 y 120 minutos."; return false; }
            if (dias.Dias.Length == 0) { error.Text = "Elige al menos un día activo."; return false; }
            if (!int.TryParse(comodines.Text.Trim(), out cm) || cm < 0 || cm > 7) { error.Text = "Los comodines por semana deben estar entre 0 y 7."; return false; }
            c.Hora = h; c.AvisoPrevio = a; c.Dias = dias.Dias; c.BloquearAdministrador = admin.Activo;
            c.EjercicioSuperar = superar.Activo; c.Saludo = saludo.Text.Trim(); c.Comodines = cm;
            c.Medidas = medidas.Text.Split(',').Select(x => x.Trim().Replace("|", "/")).Where(x => x.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Take(8).ToList();
            Nucleo.GuardarDeseada();
            return true;
        };
        guardar.Click += delegate { if (volcar()) v.Recargar(); };
        aplicar.Click += delegate
        {
            if (!volcar()) return;
            if (Nucleo.HayPendientes && Dialogo.PedirCodigo(v, "Aplicar ya", "Para aplicar los cambios hoy mismo necesitas el código de emergencia (no rompe la racha).", "Aplicar ya"))
                Nucleo.AplicarYa();
            v.Recargar();
        };
        p.Agregar(tb);

        // --- NEXUS-R en internet ---
        Tarjeta tn = new Tarjeta();
        tn.Width = Tema.D(800);
        UI.Etiqueta(tn, "NEXUS en internet", Tema.Subtitulo, Tema.Texto, Tema.D(22), Tema.D(16), Tema.D(400), Tema.D(28));
        y = Tema.D(62);
        string origenNexus = NexusNube.Origen;
        if (origenNexus == null)
        {
            Rotulo(tn, "Clave de vínculo", "NEXUS → Conexiones → Bunker Diario → Vincular", y);
            CajaTexto clave = new CajaTexto(false); clave.SetBounds(xc, y + Tema.D(2), Tema.D(380), Tema.D(36)); tn.Controls.Add(clave);
            y += Tema.D(62);
            Label avisoN = UI.Etiqueta(tn, "Tu resumen y tus fotos de progreso se enviarán a tu NEXUS para verlos en el móvil, también con el PC apagado.", Tema.Normal, Tema.TextoTenue, Tema.D(22), y, Tema.D(740), Tema.D(22));
            y += Tema.D(32);
            Boton vincular = new Boton("Vincular", Boton.Estilo.Primario, Glifo.Rayo);
            vincular.Location = new Point(Tema.D(22), y);
            vincular.Click += delegate
            {
                string e;
                if (NexusNube.Vincular(clave.Text, out e)) v.Recargar();
                else { avisoN.Text = e; avisoN.ForeColor = Tema.Rojo; }
            };
            tn.Controls.Add(vincular);
            y += vincular.Height + Tema.D(22);
        }
        else
        {
            Rotulo(tn, "Vinculado", new Uri(origenNexus).Host, y);
            Label est = UI.Etiqueta(tn, NexusNube.TextoEstado(), Tema.Normal, Tema.AcentoClaro, xc, y + Tema.D(8), Tema.D(400), Tema.D(22));
            y += Tema.D(62);
            Boton ahora = new Boton("Enviar ahora", Boton.Estilo.Secundario, Glifo.Rayo);
            ahora.Location = new Point(Tema.D(22), y);
            ahora.Click += delegate { est.Text = "Enviando…"; NexusNube.EnviarPronto(); };
            Boton quitar = new Boton("Desvincular", Boton.Estilo.Peligro, Glifo.Cerrar);
            quitar.Location = new Point(ahora.Right + Tema.D(10), y);
            quitar.Click += delegate
            {
                if (Dialogo.Confirmar(v, "Desvincular", "El búnker dejará de enviar su resumen a NEXUS. ¿Seguro?", "Desvincular", true))
                { NexusNube.Desvincular(); v.Recargar(); }
            };
            tn.Controls.Add(ahora); tn.Controls.Add(quitar);
            NexusNube.Cambio = delegate
            {
                try { if (!est.IsDisposed) est.BeginInvoke(new Action(delegate { est.Text = NexusNube.TextoEstado(); })); } catch { }
            };
            y += ahora.Height + Tema.D(22);
        }
        tn.Height = y;
        p.Agregar(tn);

        // --- Sistema ---
        Tarjeta ts = new Tarjeta();
        ts.Width = Tema.D(800);
        UI.Etiqueta(ts, "Sistema", Tema.Subtitulo, Tema.Texto, Tema.D(22), Tema.D(16), Tema.D(400), Tema.D(28));
        y = Tema.D(62);
        Rotulo(ts, "Iniciar con Windows", "Arranca en silencio en la bandeja al iniciar sesión", y);
        Interruptor auto = new Interruptor(); auto.Location = new Point(xc, y + Tema.D(6)); auto.Activo = Nucleo.Autoarranque; ts.Controls.Add(auto);
        auto.Cambio += delegate
        {
            if (!auto.Activo && !Dialogo.PedirCodigo(v, "Quitar del arranque", "Para que deje de arrancar con Windows necesitas el código de emergencia.", "Quitar"))
            { auto.Activo = true; return; }
            Nucleo.Autoarranque = auto.Activo;
        };
        y += Tema.D(62);
        Rotulo(ts, "Carpeta de datos", Rutas.Datos, y).AutoEllipsis = true;
        Boton carpeta = new Boton("Abrir carpeta", Boton.Estilo.Secundario, Glifo.Carpeta);
        carpeta.Location = new Point(xc, y);
        carpeta.Click += delegate { try { Process.Start("explorer.exe", "\"" + Rutas.Datos + "\""); } catch (Exception ex) { Log.Error(ex); } };
        Boton ini = new Boton("Editar config.ini", Boton.Estilo.Secundario, Glifo.Documento);
        ini.Location = new Point(carpeta.Right + Tema.D(10), y);
        ini.Click += delegate { try { Process.Start("notepad.exe", "\"" + Rutas.Config + "\""); } catch (Exception ex) { Log.Error(ex); } };
        ts.Controls.Add(carpeta); ts.Controls.Add(ini);
        y += Tema.D(62);
        Rotulo(ts, "Fotos con el móvil", "Prueba que el móvil llega al PC por la Wi-Fi", y);
        Boton probar = new Boton("Probar ahora", Boton.Estilo.Secundario, Glifo.Movil);
        probar.Location = new Point(xc, y);
        probar.Click += delegate { ProbarMovil(v); };
        ts.Controls.Add(probar);
        y += Tema.D(62);
        Rotulo(ts, "Código de emergencia", Nucleo.CodigoCreado ? "Creado · solo se guarda su huella SHA-256" : "Sin crear: el búnker no se activará", y);
        Boton codigo = new Boton(Nucleo.CodigoCreado ? "Cambiar código" : "Crear código", Nucleo.CodigoCreado ? Boton.Estilo.Secundario : Boton.Estilo.Primario, Glifo.Candado);
        codigo.Location = new Point(xc, y);
        codigo.Click += delegate { if (Dialogo.CrearCodigo(v)) v.Recargar(); };
        ts.Controls.Add(codigo);
        y += Tema.D(62);
        Rotulo(ts, "Cerrar el programa", "Requiere el código de emergencia", y);
        Boton salir = new Boton("Salir…", Boton.Estilo.Peligro, Glifo.Cerrar);
        salir.Location = new Point(xc, y);
        salir.Click += delegate { Controlador.Instancia.Salir(v); };
        ts.Controls.Add(salir);
        y += Tema.D(56);
        long mb;
        using (Process pr = Process.GetCurrentProcess()) mb = pr.WorkingSet64 / (1024 * 1024);
        UI.Etiqueta(ts, "Bunker Diario v" + Program.Version + " · " + mb + " MB de RAM · " + Application.ExecutablePath, Tema.Pequena, Tema.TextoTenue, Tema.D(22), y, Tema.D(740), Tema.D(20), AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top);
        ts.Height = y + Tema.D(40);
        p.Agregar(ts);
        return p;
    }

    static void ProbarMovil(VentanaPrincipal v)
    {
        using (ServidorFotos s = new ServidorFotos())
        {
            string err;
            if (!s.Iniciar("Foto de prueba", out err)) { Dialogo.Info(v, "Fotos con el móvil", err); return; }
            using (FormDialogo d = new FormDialogo("Probar fotos con el móvil",
                "Escanea el código con la cámara del móvil (en la misma Wi-Fi que el PC) y haz una foto. " +
                "Si Windows pregunta por el Firewall, permite el acceso en redes privadas."))
            {
                d.Campo(null, new CodigoQR(s.Url), Tema.D(240));
                d.Texto(s.Url, Tema.TextoTenue);
                Label estado = d.Texto("Esperando la foto…", Tema.AcentoClaro);
                s.FotoRecibida += delegate(string ruta)
                {
                    long kb = 0;
                    try { kb = new FileInfo(ruta).Length / 1024; File.Delete(ruta); } catch { }
                    try
                    {
                        d.BeginInvoke(new Action(delegate
                        {
                            estado.Text = "¡Funciona! Foto recibida (" + kb + " KB).";
                            estado.ForeColor = Tema.Verde;
                            SystemSounds.Asterisk.Play();
                        }));
                    }
                    catch { }
                };
                d.Finalizar("Cerrar", null, Boton.Estilo.Secundario);
                d.Mostrar(v);
            }
        }
    }

    // ------------------------------------------------------------------ Progreso

    static Pagina Progreso(VentanaPrincipal v)
    {
        Pagina p = new Pagina("Progreso", "Tu cambio físico: fotos de antes y después, peso y medidas.");

        // Antes y después
        List<Pesaje> conFoto = Registros.Pesajes().Where(x => x.TieneFoto).ToList();
        Panel cuerpo = new Panel();
        cuerpo.BackColor = Tema.Tarjeta;
        cuerpo.Width = Tema.D(700);
        Desplegable antes = new Desplegable(), despues = new Desplegable();
        antes.SetBounds(0, 0, Tema.D(230), Tema.D(30));
        despues.SetBounds(Tema.D(250), 0, Tema.D(230), Tema.D(30));
        foreach (Pesaje x in conFoto)
        {
            string t = x.Fecha.ToString("dd/MM/yyyy") + " · " + Registros.Num(x.Kg) + " kg";
            antes.Items.Add(t); despues.Items.Add(t);
        }
        ComparadorFotos comp = new ComparadorFotos();
        comp.SetBounds(0, Tema.D(44), cuerpo.Width, Tema.D(440));
        comp.Anchor = AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top;
        cuerpo.Controls.Add(comp);
        if (conFoto.Count > 0)
        {
            cuerpo.Controls.Add(antes); cuerpo.Controls.Add(despues);
            EventHandler cambiar = delegate
            {
                comp.Poner(antes.SelectedIndex >= 0 ? conFoto[antes.SelectedIndex] : null,
                           despues.SelectedIndex >= 0 ? conFoto[despues.SelectedIndex] : null);
            };
            antes.SelectedIndex = 0;
            despues.SelectedIndex = conFoto.Count - 1;
            antes.SelectedIndexChanged += cambiar;
            despues.SelectedIndexChanged += cambiar;
            cambiar(null, null);
        }
        else comp.Top = 0;
        p.Agregar(TarjetaConTitulo("Antes y después", conFoto.Count + (conFoto.Count == 1 ? " foto de progreso" : " fotos de progreso"), null, cuerpo, Tema.D(484)));

        // Peso
        Grafica peso = new Grafica();
        peso.Datos = Registros.SeriePeso();
        peso.Unidad = "kg";
        peso.ColorLinea = Tema.Verde;
        peso.TextoVacio = "Aún no hay pesajes. Añade una tarea de tipo «Pesaje semanal».";
        string sub = null;
        if (peso.Datos.Count > 1)
        {
            double dif = peso.Datos.Last().Value - peso.Datos.First().Value;
            sub = "Desde el primer pesaje: " + (dif > 0 ? "+" : "") + Registros.Num(dif) + " kg";
        }
        p.Agregar(TarjetaConTitulo("Peso", sub, null, peso, Tema.D(240)));

        // Medidas
        List<string> nombres = Nucleo.Deseada.Medidas.ToList();
        foreach (string n in Registros.MedidasRegistradas()) if (!nombres.Any(x => x.Equals(n, StringComparison.OrdinalIgnoreCase))) nombres.Add(n);
        Panel cm = new Panel();
        cm.BackColor = Tema.Tarjeta;
        cm.Width = Tema.D(700);
        Desplegable selector = new Desplegable();
        selector.SetBounds(0, 0, Tema.D(230), Tema.D(30));
        foreach (string n in nombres) selector.Items.Add(n);
        Grafica graf = new Grafica();
        graf.SetBounds(0, Tema.D(44), cm.Width, Tema.D(240));
        graf.Anchor = AnchorStyles.Left | AnchorStyles.Right | AnchorStyles.Top;
        graf.Unidad = "cm";
        graf.ColorLinea = Tema.Ambar;
        graf.TextoVacio = "Aún no hay medidas. Se apuntan en el pesaje semanal.";
        cm.Controls.Add(selector);
        cm.Controls.Add(graf);
        selector.SelectedIndexChanged += delegate
        {
            string n = selector.SelectedItem as string;
            graf.Datos = n == null ? new List<KeyValuePair<DateTime, double>>() : Registros.SerieMedida(n);
            graf.Invalidate();
        };
        if (selector.Items.Count > 0) selector.SelectedIndex = 0; else selector.Visible = false;
        p.Agregar(TarjetaConTitulo("Medidas", "Configúralas en Ajustes", null, cm, Tema.D(284)));
        return p;
    }

    // ------------------------------------------------------------------ Historial

    static Pagina Historial(VentanaPrincipal v)
    {
        Pagina p = new Pagina("Historial", "Tus días, tu racha y tu evolución. Todo se guarda también en CSV en la carpeta de registros.");
        int racha = Nucleo.Racha();
        FilaTarjetas fila = p.Agregar(new FilaTarjetas(Tema.D(132)));
        fila.Controls.Add(new StatTarjeta(Glifo.Rayo, racha.ToString(), "racha actual", Tema.Ambar));
        fila.Controls.Add(new StatTarjeta(Glifo.Estrella, Math.Max(racha, Nucleo.E.MejorRacha).ToString(), "mejor racha", Tema.AcentoClaro));
        fila.Controls.Add(new StatTarjeta(Glifo.Check, Nucleo.Contar('C').ToString(), "días completados", Tema.Verde));
        fila.Controls.Add(new StatTarjeta(Glifo.Abierto, (Nucleo.Contar('S') + Nucleo.Contar('F')).ToString(), "saltados o fallados", Tema.Rojo));

        MapaDias mapa = new MapaDias();
        p.Agregar(TarjetaConTitulo("Últimas 53 semanas", null, null, mapa, Tema.D(156)));

        DateTime lunes = Resumen.LunesDe(Nucleo.Ahora());
        ResumenTarjeta esta = new ResumenTarjeta("Esta semana", lunes);
        ResumenTarjeta pasada = new ResumenTarjeta("Semana pasada", lunes.AddDays(-7));
        FilaTarjetas resumen = p.Agregar(new FilaTarjetas(Math.Max(esta.AltoNecesario, pasada.AltoNecesario)));
        resumen.Controls.Add(esta);
        resumen.Controls.Add(pasada);

        ListaFilas ult = new ListaFilas();
        ult.Reordenar = ult.Editar = ult.Borrar = false;
        ult.TextoVacio = "Todavía no hay días registrados.";
        foreach (KeyValuePair<string, char> d in Nucleo.E.Dias.Reverse().Take(14))
        {
            DateTime f = Nucleo.DeFecha(d.Key);
            string t = d.Value == 'C' ? "Completado" : d.Value == 'W' ? "Comodín (día de descanso)" : d.Value == 'S' ? "Saltado con el código" : "Fallado";
            Color c = d.Value == 'C' ? Tema.Verde : d.Value == 'W' ? Tema.AcentoClaro : d.Value == 'S' ? Tema.Ambar : Tema.Rojo;
            ult.Filas.Add(new Fila(d.Value == 'C' ? Glifo.Check : d.Value == 'W' ? Glifo.Comodin : Glifo.Cerrar, Nucleo.FechaLarga(f), t, c));
        }
        ult.Ajustar();
        p.Agregar(TarjetaConTitulo("Últimos días", null, null, ult, ult.Height));
        return p;
    }
}

// =============================================================================
//  CÓDIGO QR (nivel M, versiones 1-10, modo byte) hecho a mano
// =============================================================================

static class QR
{
    static readonly int[] ecPorBloque = { 0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26 };
    // { bloques grupo 1, datos por bloque g1, bloques grupo 2, datos por bloque g2 }
    static readonly int[][] bloques =
    {
        null, new[] { 1, 16, 0, 0 }, new[] { 1, 28, 0, 0 }, new[] { 1, 44, 0, 0 }, new[] { 2, 32, 0, 0 }, new[] { 2, 43, 0, 0 },
        new[] { 4, 27, 0, 0 }, new[] { 4, 31, 0, 0 }, new[] { 2, 38, 2, 39 }, new[] { 3, 36, 2, 37 }, new[] { 4, 43, 1, 44 }
    };
    static readonly int[][] alineacion =
    {
        null, new int[0], new[] { 6, 18 }, new[] { 6, 22 }, new[] { 6, 26 }, new[] { 6, 30 }, new[] { 6, 34 },
        new[] { 6, 22, 38 }, new[] { 6, 24, 42 }, new[] { 6, 26, 46 }, new[] { 6, 28, 50 }
    };

    // Devuelve la matriz [fila, columna]; true = módulo oscuro.
    public static bool[,] Codificar(string texto)
    {
        byte[] datos = Encoding.UTF8.GetBytes(texto);
        int v = 1, capacidad = 0;
        for (; v <= 10; v++)
        {
            capacidad = bloques[v][0] * bloques[v][1] + bloques[v][2] * bloques[v][3];
            if (4 + (v < 10 ? 8 : 16) + datos.Length * 8 <= capacidad * 8) break;
        }
        if (v > 10) throw new ArgumentException("Texto demasiado largo para el QR");

        List<bool> bits = new List<bool>();
        Action<int, int> poner = delegate(int val, int n) { for (int i = n - 1; i >= 0; i--) bits.Add(((val >> i) & 1) != 0); };
        poner(4, 4);
        poner(datos.Length, v < 10 ? 8 : 16);
        foreach (byte b in datos) poner(b, 8);
        poner(0, Math.Min(4, capacidad * 8 - bits.Count));
        while (bits.Count % 8 != 0) bits.Add(false);
        byte[] cw = new byte[capacidad];
        for (int i = 0; i < bits.Count; i++) if (bits[i]) cw[i >> 3] |= (byte)(0x80 >> (i & 7));
        for (int i = bits.Count / 8, k = 0; i < capacidad; i++, k++) cw[i] = (byte)(k % 2 == 0 ? 0xEC : 0x11);

        int ec = ecPorBloque[v];
        byte[] divisor = Divisor(ec);
        List<byte[]> bd = new List<byte[]>(), be = new List<byte[]>();
        int pos = 0;
        for (int g = 0; g < 2; g++)
            for (int b = 0; b < bloques[v][g * 2]; b++)
            {
                int n = bloques[v][g * 2 + 1];
                byte[] d = new byte[n];
                Array.Copy(cw, pos, d, 0, n);
                pos += n;
                bd.Add(d);
                be.Add(Resto(d, divisor));
            }
        List<byte> fin = new List<byte>();
        int maxD = bd.Max(x => x.Length);
        for (int i = 0; i < maxD; i++) foreach (byte[] d in bd) if (i < d.Length) fin.Add(d[i]);
        for (int i = 0; i < ec; i++) foreach (byte[] e in be) fin.Add(e[i]);

        int tam = 17 + 4 * v;
        bool[,] m = new bool[tam, tam], f = new bool[tam, tam];
        Action<int, int, bool> set = delegate(int x, int y, bool val) { m[y, x] = val; f[y, x] = true; };

        for (int i = 0; i < tam; i++) { set(6, i, i % 2 == 0); set(i, 6, i % 2 == 0); }
        Action<int, int> buscador = delegate(int cx, int cy)
        {
            for (int dy = -4; dy <= 4; dy++)
                for (int dx = -4; dx <= 4; dx++)
                {
                    int x = cx + dx, y = cy + dy;
                    if (x < 0 || y < 0 || x >= tam || y >= tam) continue;
                    int dist = Math.Max(Math.Abs(dx), Math.Abs(dy));
                    set(x, y, dist != 2 && dist != 4);
                }
        };
        buscador(3, 3); buscador(tam - 4, 3); buscador(3, tam - 4);
        int[] al = alineacion[v];
        for (int i = 0; i < al.Length; i++)
            for (int j = 0; j < al.Length; j++)
            {
                if ((i == 0 && j == 0) || (i == 0 && j == al.Length - 1) || (i == al.Length - 1 && j == 0)) continue;
                for (int dy = -2; dy <= 2; dy++)
                    for (int dx = -2; dx <= 2; dx++)
                        set(al[i] + dx, al[j] + dy, Math.Max(Math.Abs(dx), Math.Abs(dy)) != 1);
            }
        Formato(tam, 0, set);
        if (v >= 7)
        {
            int rem = v;
            for (int i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >> 11) * 0x1F25);
            int bv = (v << 12) | rem;
            for (int i = 0; i < 18; i++)
            {
                bool bit = ((bv >> i) & 1) != 0;
                int a = tam - 11 + i % 3, b = i / 3;
                set(a, b, bit); set(b, a, bit);
            }
        }

        int bi = 0, totalBits = fin.Count * 8;
        for (int derecha = tam - 1; derecha >= 1; derecha -= 2)
        {
            if (derecha == 6) derecha = 5;
            for (int vert = 0; vert < tam; vert++)
                for (int j = 0; j < 2; j++)
                {
                    int x = derecha - j;
                    bool arriba = ((derecha + 1) & 2) == 0;
                    int y = arriba ? tam - 1 - vert : vert;
                    if (!f[y, x] && bi < totalBits)
                    {
                        m[y, x] = ((fin[bi >> 3] >> (7 - (bi & 7))) & 1) != 0;
                        bi++;
                    }
                }
        }

        int mejor = 0, menor = int.MaxValue;
        for (int k = 0; k < 8; k++)
        {
            Mascara(m, f, tam, k);
            Formato(tam, k, set);
            int p = Penalizacion(m, tam);
            if (p < menor) { menor = p; mejor = k; }
            Mascara(m, f, tam, k);
        }
        Mascara(m, f, tam, mejor);
        Formato(tam, mejor, set);
        return m;
    }

    static void Formato(int tam, int mascara, Action<int, int, bool> set)
    {
        int datos = mascara;   // nivel M = 00
        int rem = datos;
        for (int i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);
        int bits = ((datos << 10) | rem) ^ 0x5412;
        Func<int, bool> b = i => ((bits >> i) & 1) != 0;
        for (int i = 0; i <= 5; i++) set(8, i, b(i));
        set(8, 7, b(6)); set(8, 8, b(7)); set(7, 8, b(8));
        for (int i = 9; i < 15; i++) set(14 - i, 8, b(i));
        for (int i = 0; i < 8; i++) set(tam - 1 - i, 8, b(i));
        for (int i = 8; i < 15; i++) set(8, tam - 15 + i, b(i));
        set(8, tam - 8, true);
    }

    static void Mascara(bool[,] m, bool[,] f, int tam, int k)
    {
        for (int y = 0; y < tam; y++)
            for (int x = 0; x < tam; x++)
            {
                if (f[y, x]) continue;
                bool inv;
                switch (k)
                {
                    case 0: inv = (x + y) % 2 == 0; break;
                    case 1: inv = y % 2 == 0; break;
                    case 2: inv = x % 3 == 0; break;
                    case 3: inv = (x + y) % 3 == 0; break;
                    case 4: inv = (x / 3 + y / 2) % 2 == 0; break;
                    case 5: inv = x * y % 2 + x * y % 3 == 0; break;
                    case 6: inv = (x * y % 2 + x * y % 3) % 2 == 0; break;
                    default: inv = ((x + y) % 2 + x * y % 3) % 2 == 0; break;
                }
                if (inv) m[y, x] = !m[y, x];
            }
    }

    static int Penalizacion(bool[,] m, int tam)
    {
        int p = 0, oscuros = 0;
        for (int y = 0; y < tam; y++)
        {
            int run = 1;
            for (int x = 1; x < tam; x++)
            {
                if (m[y, x] == m[y, x - 1]) { run++; if (run == 5) p += 3; else if (run > 5) p++; }
                else run = 1;
            }
        }
        for (int x = 0; x < tam; x++)
        {
            int run = 1;
            for (int y = 1; y < tam; y++)
            {
                if (m[y, x] == m[y - 1, x]) { run++; if (run == 5) p += 3; else if (run > 5) p++; }
                else run = 1;
            }
        }
        for (int y = 0; y < tam - 1; y++)
            for (int x = 0; x < tam - 1; x++)
            {
                bool c = m[y, x];
                if (c == m[y, x + 1] && c == m[y + 1, x] && c == m[y + 1, x + 1]) p += 3;
            }
        foreach (bool c in m) if (c) oscuros++;
        int total = tam * tam;
        int k2 = (Math.Abs(oscuros * 20 - total * 10) + total - 1) / total - 1;
        return p + k2 * 10;
    }

    static int Mult(int x, int y)
    {
        int z = 0;
        for (int i = 7; i >= 0; i--)
        {
            z = (z << 1) ^ ((z >> 7) * 0x11D);
            z ^= ((y >> i) & 1) * x;
        }
        return z;
    }

    static byte[] Divisor(int grado)
    {
        byte[] r = new byte[grado];
        r[grado - 1] = 1;
        int raiz = 1;
        for (int i = 0; i < grado; i++)
        {
            for (int j = 0; j < r.Length; j++)
            {
                r[j] = (byte)Mult(r[j], raiz);
                if (j + 1 < r.Length) r[j] ^= r[j + 1];
            }
            raiz = Mult(raiz, 0x02);
        }
        return r;
    }

    static byte[] Resto(byte[] datos, byte[] divisor)
    {
        byte[] r = new byte[divisor.Length];
        foreach (byte b in datos)
        {
            int factor = b ^ r[0];
            Array.Copy(r, 1, r, 0, r.Length - 1);
            r[r.Length - 1] = 0;
            for (int i = 0; i < r.Length; i++) r[i] ^= (byte)Mult(divisor[i], factor);
        }
        return r;
    }
}

class CodigoQR : ControlPintado
{
    bool[,] m;
    public CodigoQR(string texto) { m = QR.Codificar(texto); }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.Clear(FondoPadre);
        int n = m.GetLength(0) + 8;            // 4 módulos de margen a cada lado
        int lado = Math.Min(Width, Height);
        int celda = Math.Max(1, lado / n);
        int real = celda * n;
        int x0 = (Width - real) / 2, y0 = (Height - real) / 2;
        Tema.Rellenar(g, new Rectangle(x0, y0, real, real), Tema.D(10), Color.White);
        using (SolidBrush b = new SolidBrush(Color.FromArgb(14, 16, 22)))
            for (int y = 0; y < m.GetLength(0); y++)
                for (int x = 0; x < m.GetLength(1); x++)
                    if (m[y, x]) g.FillRectangle(b, x0 + (x + 4) * celda, y0 + (y + 4) * celda, celda, celda);
    }
}

// =============================================================================
//  SERVIDOR DE FOTOS: el móvil abre una página por la Wi-Fi de casa y sube la foto.
//  Solo escucha mientras se espera una foto, con una clave aleatoria de un solo uso.
// =============================================================================

class ServidorFotos : IDisposable
{
    TcpListener escucha;
    Thread hilo;
    volatile bool activo, usado;
    string titulo;
    public string Token, Url;
    public static IPAddress InterfazPorDefecto = IPAddress.Any;   // las pruebas usan Loopback
    public IPAddress Interfaz = InterfazPorDefecto;
    public event Action<string> FotoRecibida;      // se llama desde otro hilo
    const long MaxBytes = 25L * 1024 * 1024;

    public static IPAddress IpLocal()
    {
        IPAddress mejor = null;
        int puntos = -1;
        try
        {
            foreach (NetworkInterface ni in NetworkInterface.GetAllNetworkInterfaces())
            {
                if (ni.OperationalStatus != OperationalStatus.Up) continue;
                if (ni.NetworkInterfaceType == NetworkInterfaceType.Loopback || ni.NetworkInterfaceType == NetworkInterfaceType.Tunnel) continue;
                string desc = (ni.Description + " " + ni.Name).ToLowerInvariant();
                if (desc.Contains("virtual") || desc.Contains("vmware") || desc.Contains("hyper-v") || desc.Contains("vpn") || desc.Contains("wsl")) continue;
                IPInterfaceProperties pr = ni.GetIPProperties();
                bool puerta = pr.GatewayAddresses.Any(g => g.Address.AddressFamily == AddressFamily.InterNetwork && !g.Address.Equals(IPAddress.Any));
                foreach (UnicastIPAddressInformation u in pr.UnicastAddresses)
                {
                    if (u.Address.AddressFamily != AddressFamily.InterNetwork || IPAddress.IsLoopback(u.Address)) continue;
                    if (u.Address.ToString().StartsWith("169.254.")) continue;
                    int p = (puerta ? 10 : 0) + (ni.NetworkInterfaceType == NetworkInterfaceType.Wireless80211 ? 2 : 1);
                    if (p > puntos) { puntos = p; mejor = u.Address; }
                }
            }
        }
        catch (Exception ex) { Log.Error(ex); }
        return mejor;
    }

    public bool Iniciar(string tituloFoto, out string error)
    {
        error = null;
        titulo = tituloFoto;
        IPAddress ip = Interfaz.Equals(IPAddress.Loopback) ? IPAddress.Loopback : IpLocal();
        if (ip == null) { error = "No se encontró ninguna red Wi-Fi o Ethernet. Usa la cámara del PC."; return false; }
        byte[] b = new byte[12];
        using (RandomNumberGenerator rng = RandomNumberGenerator.Create()) rng.GetBytes(b);
        Token = Convert.ToBase64String(b).Replace('+', 'x').Replace('/', 'y').Replace("=", "");
        try
        {
            escucha = new TcpListener(Interfaz, 0);
            escucha.Start();
        }
        catch (Exception ex) { Log.Error(ex); error = "No se pudo abrir la conexión para el móvil."; return false; }
        int puerto = ((IPEndPoint)escucha.LocalEndpoint).Port;
        Url = "http://" + ip + ":" + puerto + "/f/" + Token;
        activo = true;
        hilo = new Thread(Bucle);
        hilo.IsBackground = true;
        hilo.Start();
        return true;
    }

    void Bucle()
    {
        while (activo)
        {
            TcpClient c;
            try { c = escucha.AcceptTcpClient(); }
            catch { break; }
            ThreadPool.QueueUserWorkItem(delegate { Atender(c); });
        }
    }

    static int FinCabeceras(byte[] b, int n)
    {
        for (int i = 3; i < n; i++)
            if (b[i - 3] == 13 && b[i - 2] == 10 && b[i - 1] == 13 && b[i] == 10) return i - 3;
        return -1;
    }

    static void Responder(NetworkStream ns, int codigo, string tipo, string cuerpo)
    {
        byte[] c = Encoding.UTF8.GetBytes(cuerpo);
        string estado = codigo == 200 ? "OK" : codigo == 404 ? "Not Found" : codigo == 413 ? "Payload Too Large" : "Bad Request";
        byte[] h = Encoding.ASCII.GetBytes("HTTP/1.1 " + codigo + " " + estado + "\r\nContent-Type: " + tipo +
            "\r\nContent-Length: " + c.Length + "\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n");
        ns.Write(h, 0, h.Length);
        ns.Write(c, 0, c.Length);
        ns.Flush();
    }

    void Atender(TcpClient cliente)
    {
        string tmp = null;
        try
        {
            using (cliente)
            {
                cliente.ReceiveTimeout = 20000;
                cliente.SendTimeout = 20000;
                NetworkStream ns = cliente.GetStream();
                byte[] buf = new byte[16384];
                MemoryStream cab = new MemoryStream();
                int fin = -1;
                while (fin < 0 && cab.Length < 32768)
                {
                    int n = ns.Read(buf, 0, buf.Length);
                    if (n <= 0) return;
                    cab.Write(buf, 0, n);
                    fin = FinCabeceras(cab.GetBuffer(), (int)cab.Length);
                }
                if (fin < 0) return;
                string[] lineas = Encoding.ASCII.GetString(cab.GetBuffer(), 0, fin).Split(new[] { "\r\n" }, StringSplitOptions.None);
                string[] pr = lineas[0].Split(' ');
                if (pr.Length < 2) return;
                string metodo = pr[0].ToUpperInvariant(), ruta = pr[1];
                int q = ruta.IndexOf('?');
                if (q >= 0) ruta = ruta.Substring(0, q);
                long largo = 0;
                foreach (string l in lineas)
                    if (l.StartsWith("content-length:", StringComparison.OrdinalIgnoreCase)) long.TryParse(l.Substring(15).Trim(), out largo);

                if (!activo || ruta != "/f/" + Token) { Responder(ns, 404, "text/plain; charset=utf-8", "Este enlace ya no es válido."); return; }
                if (metodo == "GET") { Responder(ns, 200, "text/html; charset=utf-8", Pagina()); return; }
                if (metodo != "POST") { Responder(ns, 400, "text/plain", "?"); return; }
                if (usado) { Responder(ns, 400, "text/plain; charset=utf-8", "Ya se recibió una foto."); return; }
                if (largo <= 0 || largo > MaxBytes) { Responder(ns, 413, "text/plain; charset=utf-8", "La foto es demasiado grande."); return; }

                tmp = Path.Combine(Path.GetTempPath(), "bunker_movil_" + Guid.NewGuid().ToString("N") + ".jpg");
                long resto = largo;
                using (FileStream fs = File.Create(tmp))
                {
                    int ya = (int)Math.Min(cab.Length - (fin + 4), largo);
                    fs.Write(cab.GetBuffer(), fin + 4, ya);
                    resto -= ya;
                    while (resto > 0)
                    {
                        int n = ns.Read(buf, 0, (int)Math.Min(buf.Length, resto));
                        if (n <= 0) break;
                        fs.Write(buf, 0, n);
                        resto -= n;
                    }
                }
                if (resto > 0) { Responder(ns, 400, "text/plain; charset=utf-8", "La foto llegó incompleta."); return; }
                using (Image img = Image.FromFile(tmp)) { }   // comprueba que de verdad es una imagen
                usado = true;
                Responder(ns, 200, "application/json", "{\"ok\":true}");
                Action<string> h = FotoRecibida;
                string listo = tmp;
                tmp = null;
                if (h != null) h(listo);
            }
        }
        catch (Exception ex) { Log.Error(ex); }
        finally { if (tmp != null) try { File.Delete(tmp); } catch { } }
    }

    string Pagina()
    {
        string t = System.Security.SecurityElement.Escape(titulo ?? "Foto");
        return "<!doctype html><html lang=\"es\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">" +
            "<title>Bunker Diario</title><style>" +
            "body{margin:0;background:#0e1016;color:#e8eaf1;font-family:system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;display:flex;min-height:100vh;align-items:center;justify-content:center}" +
            ".c{width:min(420px,90vw);text-align:center}.k{color:#8184f8;font-weight:700;font-size:13px;letter-spacing:.08em;margin:0 0 10px}" +
            "h1{font-size:24px;margin:0 0 8px}p{color:#969eb2;margin:0 0 30px;line-height:1.4}" +
            "label{display:block;background:#6366f1;color:#fff;padding:20px;border-radius:16px;font-size:19px;font-weight:600;cursor:pointer}" +
            "label.off{background:#2e3446;color:#969eb2}input{display:none}#e{margin-top:22px;color:#969eb2;line-height:1.4}</style></head><body><div class=\"c\">" +
            "<div class=\"k\">MODO BÚNKER</div><h1>" + t + "</h1><p>Haz la foto con el móvil y se enviará sola al ordenador.</p>" +
            "<label id=\"l\">📷 Hacer foto<input id=\"f\" type=\"file\" accept=\"image/*\" capture=\"environment\"></label><div id=\"e\"></div></div><script>" +
            "var f=document.getElementById('f'),e=document.getElementById('e'),l=document.getElementById('l');" +
            "function reducir(a){return new Promise(function(ok,ko){var i=new Image();i.onload=function(){var s=Math.min(1,1600/Math.max(i.naturalWidth,i.naturalHeight));" +
            "var c=document.createElement('canvas');c.width=Math.round(i.naturalWidth*s);c.height=Math.round(i.naturalHeight*s);c.getContext('2d').drawImage(i,0,0,c.width,c.height);" +
            "URL.revokeObjectURL(i.src);c.toBlob(function(x){x?ok(x):ko()},'image/jpeg',0.88)};i.onerror=ko;i.src=URL.createObjectURL(a)})}" +
            "f.onchange=function(){var a=f.files[0];if(!a)return;e.style.color='#969eb2';e.textContent='Enviando…';" +
            "reducir(a).catch(function(){return a}).then(function(b){return fetch(location.pathname,{method:'POST',body:b,headers:{'Content-Type':'image/jpeg'}})})" +
            ".then(function(r){if(!r.ok)throw 0;e.style.color='#22c55e';e.textContent='✔ Foto enviada. Ya puedes volver al ordenador.';l.className='off';f.disabled=true})" +
            ".catch(function(){e.style.color='#ef4444';e.textContent='No se pudo enviar. Comprueba que estás en la misma Wi-Fi e inténtalo otra vez.';f.value=''})};" +
            "</script></body></html>";
    }

    public void Dispose()
    {
        activo = false;
        try { if (escucha != null) escucha.Stop(); } catch { }
    }
}

// =============================================================================
//  PROGRESO: comparador de fotos y resumen semanal
// =============================================================================

class Pesaje
{
    public DateTime Fecha;
    public double Kg;
    public string Foto = "";
    public string RutaFoto { get { return Foto.Length == 0 ? null : Path.Combine(Rutas.Fotos, Foto); } }
    public bool TieneFoto { get { string r = RutaFoto; return r != null && File.Exists(r); } }
}

class ComparadorFotos : ControlPintado
{
    Image a, b;
    string ta = "", tb = "", sa = "", sb = "";
    public string TextoVacio = "Aún no hay fotos de progreso. Se guardan al hacer el pesaje semanal con foto.";

    public void Poner(Pesaje pa, Pesaje pb)
    {
        Liberar();
        if (pa != null) { a = Fotos.Miniatura(pa.RutaFoto, Tema.D(700)); ta = pa.Fecha.ToString("dd/MM/yyyy"); sa = Registros.Num(pa.Kg) + " kg"; }
        if (pb != null) { b = Fotos.Miniatura(pb.RutaFoto, Tema.D(700)); tb = pb.Fecha.ToString("dd/MM/yyyy"); sb = Registros.Num(pb.Kg) + " kg"; }
        if (pa != null && pb != null)
        {
            double d = pb.Kg - pa.Kg;
            int dias = (int)(pb.Fecha - pa.Fecha).TotalDays;
            sb += "   (" + (d > 0 ? "+" : "") + Registros.Num(d) + " kg en " + dias + (dias == 1 ? " día)" : " días)");
        }
        Invalidate();
    }

    void Liberar()
    {
        if (a != null) { a.Dispose(); a = null; }
        if (b != null) { b.Dispose(); b = null; }
    }

    protected override void Dispose(bool disposing) { if (disposing) Liberar(); base.Dispose(disposing); }

    void Mitad(Graphics g, Rectangle r, Image img, string etiqueta, string fecha, string sub)
    {
        Tema.Rellenar(g, r, Tema.D(10), Tema.Entrada);
        Rectangle zona = new Rectangle(r.X + Tema.D(10), r.Y + Tema.D(34), r.Width - Tema.D(20), r.Height - Tema.D(84));
        Tema.Escribir(g, etiqueta, Tema.Negrita, Tema.AcentoClaro, new Rectangle(r.X + Tema.D(14), r.Y + Tema.D(6), r.Width, Tema.D(24)));
        if (img != null)
        {
            double s = Math.Min((double)zona.Width / img.Width, (double)zona.Height / img.Height);
            int w = (int)(img.Width * s), h = (int)(img.Height * s);
            g.InterpolationMode = InterpolationMode.HighQualityBicubic;
            g.DrawImage(img, zona.X + (zona.Width - w) / 2, zona.Y + (zona.Height - h) / 2, w, h);
        }
        else Tema.Escribir(g, "Sin foto", Tema.Normal, Tema.TextoTenue, zona, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter);
        Tema.Escribir(g, fecha, Tema.Negrita, Tema.Texto, new Rectangle(r.X + Tema.D(14), r.Bottom - Tema.D(46), r.Width - Tema.D(28), Tema.D(22)));
        Tema.Escribir(g, sub, Tema.Pequena, Tema.TextoSec, new Rectangle(r.X + Tema.D(14), r.Bottom - Tema.D(24), r.Width - Tema.D(28), Tema.D(20)));
    }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        g.Clear(FondoPadre);
        if (a == null && b == null && ta.Length == 0)
        {
            Tema.Escribir(g, TextoVacio, Tema.Normal, Tema.TextoTenue, ClientRectangle, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.WordBreak);
            return;
        }
        int hueco = Tema.D(14), w = (Width - hueco) / 2;
        Mitad(g, new Rectangle(0, 0, w, Height - 1), a, "ANTES", ta, sa);
        Mitad(g, new Rectangle(w + hueco, 0, w, Height - 1), b, "DESPUÉS", tb, sb);
    }
}

static class Resumen
{
    static string Signo(double d) { return (d > 0 ? "+" : "") + Registros.Num(d); }

    static void Comparar(List<KeyValuePair<string, Color>> r, string nombre, string unidad, List<KeyValuePair<DateTime, double>> serie, DateTime lunes, bool masEsMejor)
    {
        DateTime domingo = lunes.AddDays(7);
        List<KeyValuePair<DateTime, double>> dentro = serie.Where(x => x.Key >= lunes && x.Key < domingo).ToList();
        if (dentro.Count == 0) return;
        double fin = dentro.Last().Value;
        List<KeyValuePair<DateTime, double>> antes = serie.Where(x => x.Key < lunes).ToList();
        string t = nombre + ": " + Registros.Num(fin) + " " + unidad;
        Color c = Tema.Texto;
        if (antes.Count > 0)
        {
            double d = fin - antes.Last().Value;
            t += "  (" + Signo(d) + ")";
            if (masEsMejor) c = d > 0 ? Tema.Verde : d < 0 ? Tema.Rojo : Tema.Texto;
        }
        r.Add(new KeyValuePair<string, Color>(t, c));
    }

    public static List<KeyValuePair<string, Color>> Semana(DateTime lunes)
    {
        List<KeyValuePair<string, Color>> r = new List<KeyValuePair<string, Color>>();
        DateTime hoy = Nucleo.Ahora().Date;
        int activos = 0, cumplidos = 0, comodines = 0, fallos = 0;
        for (int i = 0; i < 7; i++)
        {
            DateTime d = lunes.AddDays(i);
            if (d > hoy) break;
            char c;
            bool hay = Nucleo.E.Dias.TryGetValue(Nucleo.Fecha(d), out c);
            if (!hay && !Nucleo.Activa.DiaActivo(d)) continue;
            if (!hay && d == hoy) continue;
            activos++;
            if (c == 'C') cumplidos++;
            else if (c == 'W') comodines++;
            else fallos++;
        }
        r.Add(new KeyValuePair<string, Color>("Días cumplidos: " + cumplidos + " de " + activos, cumplidos == activos && activos > 0 ? Tema.Verde : Tema.Texto));
        if (comodines > 0) r.Add(new KeyValuePair<string, Color>("Comodines usados: " + comodines, Tema.AcentoClaro));
        if (fallos > 0) r.Add(new KeyValuePair<string, Color>("Saltados o fallados: " + fallos, Tema.Rojo));
        foreach (Ejercicio e in Nucleo.Deseada.Rutina) Comparar(r, e.Nombre, e.Unidad, Registros.SerieEjercicio(e.Nombre), lunes, true);
        Comparar(r, "Peso", "kg", Registros.SeriePeso(), lunes, false);
        foreach (string m in Nucleo.Deseada.Medidas) Comparar(r, m, "cm", Registros.SerieMedida(m), lunes, false);
        return r;
    }

    public static DateTime LunesDe(DateTime d) { return d.Date.AddDays(-(((int)d.DayOfWeek + 6) % 7)); }
}

class ResumenTarjeta : Tarjeta
{
    string titulo, sub;
    List<KeyValuePair<string, Color>> lineas;

    public ResumenTarjeta(string titulo, DateTime lunes)
    {
        this.titulo = titulo;
        sub = lunes.ToString("d MMM", new CultureInfo("es-ES")) + " – " + lunes.AddDays(6).ToString("d MMM", new CultureInfo("es-ES"));
        lineas = Resumen.Semana(lunes);
        Height = AltoNecesario;
    }

    public int AltoNecesario { get { return Tema.D(76) + lineas.Count * Tema.D(26) + Tema.D(12); } }

    protected override void OnPaint(PaintEventArgs e)
    {
        Graphics g = e.Graphics;
        Tema.Escribir(g, titulo, Tema.Subtitulo, Tema.Texto, new Rectangle(Tema.D(22), Tema.D(14), Width - Tema.D(44), Tema.D(28)));
        Tema.Escribir(g, sub, Tema.Pequena, Tema.TextoSec, new Rectangle(Tema.D(22), Tema.D(42), Width - Tema.D(44), Tema.D(20)));
        int y = Tema.D(74);
        foreach (KeyValuePair<string, Color> l in lineas)
        {
            using (SolidBrush b = new SolidBrush(l.Value)) g.FillEllipse(b, Tema.D(24), y + Tema.D(9), Tema.D(6), Tema.D(6));
            Tema.Escribir(g, l.Key, Tema.Normal, l.Value == Tema.Texto ? Tema.Texto : l.Value, new Rectangle(Tema.D(40), y, Width - Tema.D(62), Tema.D(24)));
            y += Tema.D(26);
        }
    }
}

// =============================================================================
//  PUENTE CON NEXUS-R: API local de solo lectura en http://127.0.0.1:47913/v1/
//   GET /v1/resumen       -> JSON con hoy, racha, días, ejercicio, peso, medidas
//   GET /v1/foto/<nombre> -> una foto de progreso de registros\fotos
//  Solo escucha en 127.0.0.1 (sin red ni Firewall), solo responde si la cabecera Host
//  es la local (contra DNS rebinding) y solo da permiso CORS a páginas de localhost.
// =============================================================================

static class Json
{
    public static string Str(string s)
    {
        if (s == null) return "null";
        StringBuilder sb = new StringBuilder("\"");
        foreach (char c in s)
        {
            switch (c)
            {
                case '"': sb.Append("\\\""); break;
                case '\\': sb.Append("\\\\"); break;
                case '\n': sb.Append("\\n"); break;
                case '\r': sb.Append("\\r"); break;
                case '\t': sb.Append("\\t"); break;
                default:
                    if (c < 0x20 || (int)c == 0x2028 || (int)c == 0x2029) sb.Append("\\u").Append(((int)c).ToString("x4"));
                    else sb.Append(c);
                    break;
            }
        }
        return sb.Append('"').ToString();
    }

    public static string Num(double v)
    {
        if (double.IsNaN(v) || double.IsInfinity(v)) return "null";
        return Math.Round(v, 2).ToString("0.##", CultureInfo.InvariantCulture);
    }

    public static string Serie(List<KeyValuePair<DateTime, double>> serie)
    {
        return "[" + string.Join(",", serie.Select(p => "[" + Str(Nucleo.Fecha(p.Key)) + "," + Num(p.Value) + "]")) + "]";
    }
}

static class ServidorDatos
{
    public const int Puerto = 47913;
    static TcpListener escucha;
    static volatile bool activo;
    public static Func<string> Resumen;   // lo pone el Controlador: genera el JSON en el hilo de la interfaz

    public static void Iniciar()
    {
        try
        {
            escucha = new TcpListener(IPAddress.Loopback, Puerto);
            escucha.Start();
            activo = true;
            Thread t = new Thread(delegate()
            {
                while (activo)
                {
                    TcpClient c;
                    try { c = escucha.AcceptTcpClient(); } catch { break; }
                    ThreadPool.QueueUserWorkItem(delegate { Atender(c); });
                }
            });
            t.IsBackground = true;
            t.Start();
        }
        catch (Exception ex) { Log.Error(ex); }   // puerto ocupado: NEXUS dirá que el búnker no está conectado
    }

    public static void Parar()
    {
        activo = false;
        try { if (escucha != null) escucha.Stop(); } catch { }
    }

    public static bool OrigenLocal(string origen)
    {
        if (string.IsNullOrEmpty(origen)) return false;
        Uri u;
        return Uri.TryCreate(origen, UriKind.Absolute, out u) && (u.Scheme == "http" || u.Scheme == "https")
            && (u.Host == "127.0.0.1" || u.Host == "localhost") && u.AbsolutePath == "/";
    }

    static void Enviar(NetworkStream ns, int codigo, string tipo, byte[] cuerpo, string origen, bool cache)
    {
        string estado = codigo == 200 ? "OK" : codigo == 204 ? "No Content" : codigo == 403 ? "Forbidden" : "Not Found";
        StringBuilder h = new StringBuilder();
        h.Append("HTTP/1.1 ").Append(codigo).Append(' ').Append(estado).Append("\r\n");
        if (tipo != null) h.Append("Content-Type: ").Append(tipo).Append("\r\n");
        h.Append("Content-Length: ").Append(cuerpo == null ? 0 : cuerpo.Length).Append("\r\n");
        h.Append(cache ? "Cache-Control: private, max-age=86400\r\n" : "Cache-Control: no-store\r\n");
        if (OrigenLocal(origen))
        {
            h.Append("Access-Control-Allow-Origin: ").Append(origen).Append("\r\n");
            h.Append("Access-Control-Allow-Methods: GET\r\nAccess-Control-Allow-Private-Network: true\r\n");
        }
        h.Append("Vary: Origin\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n");
        byte[] hb = Encoding.ASCII.GetBytes(h.ToString());
        ns.Write(hb, 0, hb.Length);
        if (cuerpo != null && cuerpo.Length > 0) ns.Write(cuerpo, 0, cuerpo.Length);
        ns.Flush();
    }

    static void Atender(TcpClient cliente)
    {
        try
        {
            using (cliente)
            {
                cliente.ReceiveTimeout = 5000;
                cliente.SendTimeout = 10000;
                NetworkStream ns = cliente.GetStream();
                byte[] buf = new byte[8192];
                int n = 0;
                while (n < buf.Length)
                {
                    int r = ns.Read(buf, n, buf.Length - n);
                    if (r <= 0) break;
                    n += r;
                    if (Encoding.ASCII.GetString(buf, 0, n).Contains("\r\n\r\n")) break;
                }
                string[] lineas = Encoding.ASCII.GetString(buf, 0, n).Split(new[] { "\r\n" }, StringSplitOptions.None);
                string[] pr = lineas[0].Split(' ');
                if (pr.Length < 2) return;
                string metodo = pr[0].ToUpperInvariant(), ruta = pr[1];
                int q = ruta.IndexOf('?');
                if (q >= 0) ruta = ruta.Substring(0, q);
                string host = "", origen = null;
                foreach (string l in lineas)
                {
                    if (l.StartsWith("host:", StringComparison.OrdinalIgnoreCase)) host = l.Substring(5).Trim().ToLowerInvariant();
                    else if (l.StartsWith("origin:", StringComparison.OrdinalIgnoreCase)) origen = l.Substring(7).Trim();
                }
                if (host != "127.0.0.1:" + Puerto && host != "localhost:" + Puerto) { Enviar(ns, 403, "text/plain", null, null, false); return; }
                if (origen != null && origen != "null" && !OrigenLocal(origen)) { Enviar(ns, 403, "text/plain", null, null, false); return; }
                if (metodo == "OPTIONS") { Enviar(ns, 204, null, null, origen, false); return; }
                if (metodo != "GET") { Enviar(ns, 404, "text/plain", null, origen, false); return; }

                if (ruta == "/v1/resumen")
                {
                    Func<string> f = Resumen;
                    string json = f == null ? null : f();
                    if (json == null) { Enviar(ns, 404, "text/plain", null, origen, false); return; }
                    Enviar(ns, 200, "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json), origen, false);
                    return;
                }
                if (ruta.StartsWith("/v1/foto/"))
                {
                    string nombre = Uri.UnescapeDataString(ruta.Substring(9));
                    string ext = Path.GetExtension(nombre).ToLowerInvariant();
                    bool valido = nombre.Length > 0 && nombre.Length < 200 && nombre.IndexOfAny(Path.GetInvalidFileNameChars()) < 0
                        && !nombre.Contains("..") && (ext == ".jpg" || ext == ".jpeg" || ext == ".png");
                    string archivo = valido ? Path.Combine(Rutas.Fotos, nombre) : null;
                    if (archivo == null || !File.Exists(archivo)) { Enviar(ns, 404, "text/plain", null, origen, false); return; }
                    Enviar(ns, 200, ext == ".png" ? "image/png" : "image/jpeg", File.ReadAllBytes(archivo), origen, true);
                    return;
                }
                Enviar(ns, 404, "text/plain", null, origen, false);
            }
        }
        catch (Exception ex) { if (!(ex is IOException)) Log.Error(ex); }
    }

    // El JSON del resumen. Se llama en el hilo de la interfaz (ahí vive el estado).
    public static string GenerarResumen()
    {
        DateTime ahora = Nucleo.Ahora();
        Nucleo.Revisar(ahora);
        List<Tarea> tareas = Nucleo.TareasDeHoy();
        char est = Nucleo.EstadoHoy;
        string estado = !Nucleo.HoyActivo && est == ' ' ? "libre" : est == 'C' ? "completado" : est == 'W' ? "comodin" : est == 'S' ? "saltado" : est == 'F' ? "fallado" : "pendiente";
        int racha = Nucleo.Racha();
        StringBuilder j = new StringBuilder();
        j.Append("{\"app\":\"BunkerDiario\",\"version\":").Append(Json.Str(Program.Version));
        j.Append(",\"generado\":").Append(Json.Str(ahora.ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture)));
        j.Append(",\"saludo\":").Append(Json.Str(Nucleo.Deseada.Saludo));
        j.Append(",\"hoy\":{\"fecha\":").Append(Json.Str(Nucleo.Hoy)).Append(",\"activo\":").Append(Nucleo.HoyActivo ? "true" : "false");
        j.Append(",\"estado\":").Append(Json.Str(estado)).Append(",\"hora\":").Append(Json.Str(Config.FormatoHora(Nucleo.Activa.Hora)));
        j.Append(",\"hechas\":").Append(tareas.Count(Nucleo.Hecha)).Append(",\"total\":").Append(tareas.Count);
        j.Append(",\"tareas\":[").Append(string.Join(",", tareas.Select(t =>
            "{\"nombre\":" + Json.Str(t.Nombre) + ",\"tipo\":" + Json.Str(t.Tipo) + ",\"hecha\":" + (Nucleo.Hecha(t) ? "true" : "false") + "}"))).Append("]}");
        j.Append(",\"racha\":").Append(racha).Append(",\"mejorRacha\":").Append(Math.Max(racha, Nucleo.E.MejorRacha));
        j.Append(",\"inicio\":").Append(Json.Str(Nucleo.E.Inicio));
        j.Append(",\"dias\":{").Append(string.Join(",", Nucleo.E.Dias.Select(kv => Json.Str(kv.Key) + ":" + Json.Str(kv.Value.ToString())))).Append('}');
        j.Append(",\"comodines\":{\"porSemana\":").Append(Nucleo.Activa.Comodines).Append(",\"restantes\":").Append(Nucleo.ComodinesRestantes()).Append('}');
        List<string> ejercicios = Nucleo.Deseada.Rutina.Select(e => e.Nombre).ToList();
        foreach (string n in Registros.EjerciciosRegistrados()) if (!ejercicios.Any(x => x.Equals(n, StringComparison.OrdinalIgnoreCase))) ejercicios.Add(n);
        j.Append(",\"ejercicios\":[").Append(string.Join(",", ejercicios.Select(n =>
        {
            Ejercicio e = Nucleo.Deseada.Rutina.FirstOrDefault(x => x.Nombre.Equals(n, StringComparison.OrdinalIgnoreCase));
            return "{\"nombre\":" + Json.Str(n) + ",\"unidad\":" + Json.Str(e != null ? e.Unidad : "") + ",\"enRutina\":" + (e != null ? "true" : "false") +
                   ",\"serie\":" + Json.Serie(Registros.SerieEjercicio(n)) + "}";
        }))).Append(']');
        j.Append(",\"peso\":[").Append(string.Join(",", Registros.Pesajes().Select(p =>
            "{\"fecha\":" + Json.Str(Nucleo.Fecha(p.Fecha)) + ",\"kg\":" + Json.Num(p.Kg) + ",\"foto\":" + (p.TieneFoto ? Json.Str(p.Foto) : "null") + "}"))).Append(']');
        List<string> medidas = Nucleo.Deseada.Medidas.ToList();
        foreach (string n in Registros.MedidasRegistradas()) if (!medidas.Any(x => x.Equals(n, StringComparison.OrdinalIgnoreCase))) medidas.Add(n);
        j.Append(",\"medidas\":[").Append(string.Join(",", medidas.Select(n =>
            "{\"nombre\":" + Json.Str(n) + ",\"serie\":" + Json.Serie(Registros.SerieMedida(n)) + "}"))).Append(']');
        Frase f = Frases.DeHoy();
        j.Append(",\"frase\":{\"texto\":").Append(Json.Str(f.Texto)).Append(",\"autor\":").Append(Json.Str(f.Autor)).Append("}}");
        return j.ToString();
    }

    // Acceso directo de NEXUS-R en el escritorio, si existe.
    public static string AccesoNexus
    {
        get
        {
            string[] dirs = { Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                              Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.UserProfile), "OneDrive", "Escritorio") };
            foreach (string d in dirs)
            {
                try { string r = Path.Combine(d, "NEXUS-R.lnk"); if (File.Exists(r)) return r; } catch { }
            }
            return null;
        }
    }

    public static void AbrirNexus()
    {
        string r = AccesoNexus;
        if (r == null) return;
        try { ProcessStartInfo psi = new ProcessStartInfo(r); psi.UseShellExecute = true; Process.Start(psi); }
        catch (Exception ex) { Log.Error(ex); }
    }
}

// =============================================================================
//  NEXUS-R EN INTERNET (2.3): envía el resumen y las fotos al NEXUS de esta persona
// =============================================================================
// La clave de vínculo (NEXUS1.<origen en base64url>.<token>) sale de NEXUS → Conexiones →
// Bunker Diario. Se guarda cifrada con DPAPI (solo este usuario de Windows) en nexus.dat.
// Cada 2 minutos se genera el resumen; se envía si cambió o si pasaron 14 minutos (NEXUS lo da
// por «en vivo» durante 20). Después se suben las fotos de progreso que NEXUS diga que le faltan.
// Es solo de salida: nada de internet puede leer ni cambiar el búnker.

static class NexusNube
{
    static string Archivo { get { return Path.Combine(Rutas.Datos, "nexus.dat"); } }
    static readonly byte[] Entropia = Encoding.UTF8.GetBytes("BunkerDiario/NEXUS-R/1");
    static readonly object cerrojo = new object();
    static System.Threading.Timer temporizador;
    static bool enviando;
    static string ultimoHash;
    static DateTime ultimoEnvio = DateTime.MinValue;
    public static DateTime UltimoExito = DateTime.MinValue;
    public static string UltimoError;
    public static Action Cambio;   // lo pone la página de Ajustes; se llama desde cualquier hilo

    public static string Origen { get { string o, t; return Leer(out o, out t) ? o : null; } }

    static bool Leer(out string origen, out string token)
    {
        origen = null; token = null;
        try
        {
            if (!File.Exists(Archivo)) return false;
            byte[] datos = ProtectedData.Unprotect(File.ReadAllBytes(Archivo), Entropia, DataProtectionScope.CurrentUser);
            string[] p = Encoding.UTF8.GetString(datos).Split('\n');
            if (p.Length != 2) return false;
            origen = p[0]; token = p[1];
            return true;
        }
        catch (Exception ex) { Log.Error(ex); return false; }
    }

    static bool TokenValido(string t)
    {
        if (t == null || t.Length != 47 || !t.StartsWith("nxb_")) return false;
        for (int i = 4; i < t.Length; i++)
        {
            char c = t[i];
            if (!((c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z') || (c >= '0' && c <= '9') || c == '-' || c == '_')) return false;
        }
        return true;
    }

    public static bool Interpretar(string clave, out string origen, out string token)
    {
        origen = null; token = null;
        if (clave == null) return false;
        string[] p = clave.Trim().Split('.');
        if (p.Length != 3 || p[0] != "NEXUS1" || !TokenValido(p[2])) return false;
        try
        {
            string b = p[1].Replace('-', '+').Replace('_', '/');
            while (b.Length % 4 != 0) b += "=";
            string o = Encoding.UTF8.GetString(Convert.FromBase64String(b));
            Uri u;
            if (!Uri.TryCreate(o, UriKind.Absolute, out u) || u.Scheme != "https" || u.GetLeftPart(UriPartial.Authority) != o) return false;
            origen = o; token = p[2];
            return true;
        }
        catch { return false; }
    }

    public static bool Vincular(string clave, out string error)
    {
        string o, t;
        error = null;
        if (!Interpretar(clave, out o, out t)) { error = "Esa clave no es válida. Cópiala entera desde NEXUS → Conexiones → Bunker Diario."; return false; }
        try
        {
            Rutas.Asegurar();
            File.WriteAllBytes(Archivo, ProtectedData.Protect(Encoding.UTF8.GetBytes(o + "\n" + t), Entropia, DataProtectionScope.CurrentUser));
        }
        catch (Exception ex) { Log.Error(ex); error = "No se pudo guardar la clave."; return false; }
        ultimoHash = null; UltimoError = null; UltimoExito = DateTime.MinValue;
        EnviarPronto();
        return true;
    }

    public static void Desvincular()
    {
        try { if (File.Exists(Archivo)) File.Delete(Archivo); } catch (Exception ex) { Log.Error(ex); }
        ultimoHash = null; UltimoError = null; UltimoExito = DateTime.MinValue;
        Avisar();
    }

    public static string TextoEstado()
    {
        if (Origen == null) return "Sin vincular";
        if (UltimoError != null) return UltimoError;
        if (UltimoExito != DateTime.MinValue) return "Último envío: " + UltimoExito.ToString("HH:mm", CultureInfo.InvariantCulture);
        return "Vinculado · enviando…";
    }

    public static void Iniciar()
    {
        try { ServicePointManager.SecurityProtocol |= (SecurityProtocolType)3072; } catch { }   // TLS 1.2
        temporizador = new System.Threading.Timer(delegate { Revisar(false); }, null, TimeSpan.FromSeconds(20), TimeSpan.FromMinutes(2));
    }

    public static void EnviarPronto() { ThreadPool.QueueUserWorkItem(delegate { Revisar(true); }); }

    static void Avisar() { Action a = Cambio; if (a != null) try { a(); } catch { } }

    // La hora de "generado" cambia en cada llamada: no cuenta para saber si el resumen cambió.
    static string Huella(string json)
    {
        int i = json.IndexOf("\"generado\":\"", StringComparison.Ordinal);
        if (i >= 0) { int f = json.IndexOf('"', i + 12); if (f > i) json = json.Remove(i, f - i + 1); }
        using (SHA256 sha = SHA256.Create())
            return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(json))).Replace("-", "");
    }

    static bool NombreFotoValido(string nombre)
    {
        string ext = Path.GetExtension(nombre).ToLowerInvariant();
        return nombre.Length > 0 && nombre.Length < 120 && nombre.IndexOfAny(Path.GetInvalidFileNameChars()) < 0
            && !nombre.Contains("..") && (ext == ".jpg" || ext == ".jpeg" || ext == ".png");
    }

    public static List<string> Faltan(string json)
    {
        List<string> r = new List<string>();
        int i = json == null ? -1 : json.IndexOf("\"faltan\":[", StringComparison.Ordinal);
        if (i < 0) return r;
        int fin = json.IndexOf(']', i);
        if (fin < 0) return r;
        foreach (string parte in json.Substring(i + 10, fin - i - 10).Split(','))
        {
            string n = parte.Trim().Trim('"');
            if (n.Length > 0 && NombreFotoValido(n)) r.Add(n);
        }
        return r;
    }

    static string Peticion(string metodo, string url, string token, string tipo, byte[] cuerpo)
    {
        HttpWebRequest q = (HttpWebRequest)WebRequest.Create(url);
        q.Method = metodo;
        q.ContentType = tipo;
        q.Timeout = 30000;
        q.ReadWriteTimeout = 30000;
        q.UserAgent = "BunkerDiario/" + Program.Version;
        q.AllowAutoRedirect = false;
        q.Headers["Authorization"] = "Bearer " + token;
        q.ContentLength = cuerpo.Length;
        using (Stream s = q.GetRequestStream()) s.Write(cuerpo, 0, cuerpo.Length);
        using (HttpWebResponse r = (HttpWebResponse)q.GetResponse())
        using (StreamReader sr = new StreamReader(r.GetResponseStream(), Encoding.UTF8))
        {
            if ((int)r.StatusCode >= 300)
                throw new IOException("NEXUS pidió iniciar sesión: falta la excepción de Cloudflare Access para /api/bunker/sync.");
            return sr.ReadToEnd();
        }
    }

    static void Revisar(bool forzar)
    {
        lock (cerrojo) { if (enviando) return; enviando = true; }
        try
        {
            string origen, token;
            if (!Leer(out origen, out token)) return;
            Func<string> f = ServidorDatos.Resumen;
            string json = f == null ? null : f();
            if (json == null) return;
            string huella = Huella(json);
            if (!forzar && huella == ultimoHash && DateTime.UtcNow - ultimoEnvio < TimeSpan.FromMinutes(14)) return;
            string respuesta = Peticion("POST", origen + "/api/bunker/sync", token, "application/json; charset=utf-8", Encoding.UTF8.GetBytes(json));
            foreach (string nombre in Faltan(respuesta))
            {
                string archivo = Path.Combine(Rutas.Fotos, nombre);
                if (!File.Exists(archivo) || new FileInfo(archivo).Length > 10 * 1024 * 1024) continue;
                string ext = Path.GetExtension(nombre).ToLowerInvariant();
                Peticion("PUT", origen + "/api/bunker/sync?foto=" + Uri.EscapeDataString(nombre), token, ext == ".png" ? "image/png" : "image/jpeg", File.ReadAllBytes(archivo));
            }
            ultimoHash = huella; ultimoEnvio = DateTime.UtcNow; UltimoExito = DateTime.Now; UltimoError = null;
            Avisar();
        }
        catch (WebException ex)
        {
            HttpWebResponse r = ex.Response as HttpWebResponse;
            UltimoError = r != null && r.StatusCode == HttpStatusCode.Unauthorized ? "NEXUS no reconoce la clave: vuelve a vincular el búnker."
                : r != null ? "NEXUS respondió " + (int)r.StatusCode + ". Se reintentará solo."
                : "Sin conexión con NEXUS. Se reintentará solo.";
            Avisar();
        }
        catch (Exception ex) { Log.Error(ex); UltimoError = "No se pudo enviar: " + ex.Message; Avisar(); }
        finally { lock (cerrojo) enviando = false; }
    }
}
