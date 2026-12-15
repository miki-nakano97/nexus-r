// NEXUS-R, el programa (14/12/2026). NEXUS deja de abrirse en un navegador: esta es su ventana.
//
// Qué hace:
//  - arranca NEXUS con el lanzador de siempre (scripts\abrir-nexus.ps1 -NoOpen), que repara lo que haga falta;
//  - enseña NEXUS en una ventana propia (WebView2, el motor que Windows 11 ya trae), sin barra de direcciones;
//  - pone la cookie con la clave del bloqueo «solo el programa» (build/mobile-access.ts), así que ningún
//    navegador ni otra aplicación de este PC puede abrir NEXUS;
//  - al cerrar la ventana se queda en la bandeja (el móvil y las copias siguen); «Salir» apaga NEXUS;
//  - vigila el servidor: si se cae, lo vuelve a arrancar;
//  - «siempre encendido» (--bandeja, lo llama la tarea de Windows «NEXUS-R siempre encendido» al iniciar
//    sesión y cada 5 minutos): arranca NEXUS sin enseñar la ventana ni avisos. Si el usuario eligió «Salir»,
//    no vuelve hasta que lo abra él o inicie sesión de nuevo.
//
// Se compila con el compilador de C# que trae Windows (scripts\instalar-programa.ps1), igual que
// Bunker Diario: por eso el código es C# 5 (sin interpolación de cadenas ni acceso condicional).
//
// Parámetros (pruebas): --raiz <carpeta de NEXUS> --puerto <n> --datos <carpeta> --captura <png>
// --salir-tras <segundos> (cierra la ventana sola; con --apagar, además apaga NEXUS como hace «Salir»)
// --bandeja (arranca sin enseñar la ventana; es lo que usa «siempre encendido»)
// --puerto-rutina <n> (el de la API del observador; por defecto 47915 para el NEXUS de 5173) --sin-observador
//
// Desde el 15/12/2026 lleva dentro el observador de la Rutina (Observador.cs): apagado hasta que el
// usuario lo enciende en NEXUS, y siempre a la vista y pausable en el menú de la bandeja.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace NexusR
{
    internal sealed class Options
    {
        public string Root = "";
        public int Port = 5173;
        public string Data = "";
        public string Capture = "";
        public int ExitAfter = 0;
        public bool ExitStops = false;
        public bool Tray = false;
        public int RoutinePort = 0;
        public bool NoObserver = false;

        public static Options Read(string[] args)
        {
            Options o = new Options();
            string here = Path.GetDirectoryName(Application.ExecutablePath);
            o.Data = here;
            string config = Path.Combine(here, "nexus-r.json");
            if (File.Exists(config))
            {
                Dictionary<string, object> json = Json.Parse(File.ReadAllText(config, Encoding.UTF8));
                if (json != null)
                {
                    if (json.ContainsKey("raiz")) o.Root = Convert.ToString(json["raiz"]);
                    if (json.ContainsKey("puerto")) o.Port = Convert.ToInt32(json["puerto"]);
                }
            }
            for (int i = 0; i < args.Length; i++)
            {
                string next = i + 1 < args.Length ? args[i + 1] : "";
                if (args[i] == "--raiz") { o.Root = next; i++; }
                else if (args[i] == "--puerto") { o.Port = int.Parse(next); i++; }
                else if (args[i] == "--datos") { o.Data = next; i++; }
                else if (args[i] == "--captura") { o.Capture = next; i++; }
                else if (args[i] == "--salir-tras") { o.ExitAfter = int.Parse(next); i++; }
                else if (args[i] == "--apagar") o.ExitStops = true;
                else if (args[i] == "--bandeja") o.Tray = true;
                else if (args[i] == "--puerto-rutina") { o.RoutinePort = int.Parse(next); i++; }
                else if (args[i] == "--sin-observador") o.NoObserver = true;
            }
            if (o.Root == "" || !File.Exists(Path.Combine(o.Root, "scripts", "abrir-nexus.ps1")))
                throw new InvalidOperationException("No encuentro NEXUS" + (o.Root == "" ? "." : " en " + o.Root + ".") + "\n\nEjecuta scripts\\instalar-programa.ps1 desde la carpeta de NEXUS para volver a instalar el programa.");
            if (o.Port < 1 || o.Port > 65535) throw new InvalidOperationException("Puerto no válido.");
            // El observador de cada NEXUS (el de verdad en 5173, una copia de pruebas en 5174) escucha en su propio puerto.
            if (o.RoutinePort == 0) o.RoutinePort = 47915 + (o.Port - 5173);
            if (o.RoutinePort < 1024 || o.RoutinePort > 65535 || o.RoutinePort == o.Port) o.RoutinePort = 47915;
            Directory.CreateDirectory(o.Data);
            return o;
        }
    }

    internal static class Json
    {
        public static Dictionary<string, object> Parse(string text)
        {
            try { return new JavaScriptSerializer().DeserializeObject(text) as Dictionary<string, object>; }
            catch { return null; }
        }
        public static string Write(Dictionary<string, object> data) { return new JavaScriptSerializer().Serialize(data); }
    }

    /// <summary>«Salir» apaga NEXUS hasta que el usuario lo abra o vuelva a iniciar sesión en Windows.</summary>
    internal static class Session
    {
        [DllImport("advapi32.dll", SetLastError = true)]
        private static extern bool GetTokenInformation(IntPtr token, int kind, IntPtr info, int length, out int needed);

        /// <summary>Identificador del inicio de sesión de Windows en curso: es otro cada vez que el usuario entra.</summary>
        public static string Id()
        {
            try
            {
                using (System.Security.Principal.WindowsIdentity me = System.Security.Principal.WindowsIdentity.GetCurrent())
                {
                    int size;
                    GetTokenInformation(me.Token, 10, IntPtr.Zero, 0, out size); // 10 = TokenStatistics
                    if (size < 16) return "";
                    IntPtr buffer = Marshal.AllocHGlobal(size);
                    try { return GetTokenInformation(me.Token, 10, buffer, size, out size) ? Marshal.ReadInt64(buffer, 8).ToString("x") : ""; }
                    finally { Marshal.FreeHGlobal(buffer); }
                }
            }
            catch { return ""; }
        }

        public static string OffFile(Options o) { return Path.Combine(o.Data, "apagado-a-mano"); }

        public static bool IsOff(Options o)
        {
            try { string id = Id(); return id != "" && File.Exists(OffFile(o)) && File.ReadAllText(OffFile(o)).Trim() == id; }
            catch { return false; }
        }

        public static void TurnOff(Options o) { try { File.WriteAllText(OffFile(o), Id()); } catch { } }
        public static void TurnOn(Options o) { try { File.Delete(OffFile(o)); } catch { } }
    }

    internal static class Program
    {
        [DllImport("shell32.dll", CharSet = CharSet.Unicode)]
        private static extern int SetCurrentProcessExplicitAppUserModelID(string id);

        [STAThread]
        private static int Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Options options;
            try { options = Options.Read(args); }
            catch (Exception e) { MessageBox.Show(e.Message, "NEXUS-R", MessageBoxButtons.OK, MessageBoxIcon.Error); return 2; }

            // Siempre encendido: la tarea de Windows no lo resucita si el usuario eligió «Salir» en esta sesión;
            // abrirlo él mismo lo vuelve a dejar encendido.
            if (options.Tray) { if (Session.IsOff(options)) return 0; }
            else Session.TurnOn(options);

            // Una sola ventana por NEXUS: abrirlo otra vez trae la que ya hay.
            string wakeName = "Local\\NEXUS-R-Programa-Abrir-" + options.Port;
            bool first;
            using (Mutex only = new Mutex(true, "Local\\NEXUS-R-Programa-" + options.Port, out first))
            {
                if (!first)
                {
                    // La comprobación de «siempre encendido» no trae la ventana al frente: ya está encendido.
                    if (!options.Tray) { try { using (EventWaitHandle other = EventWaitHandle.OpenExisting(wakeName)) other.Set(); } catch { } }
                    return 0;
                }
                try { SetCurrentProcessExplicitAppUserModelID("NEXUSR.Programa." + options.Port); } catch { }
                using (EventWaitHandle wake = new EventWaitHandle(false, EventResetMode.AutoReset, wakeName))
                    Application.Run(new MainForm(options, wake));
                GC.KeepAlive(only);
            }
            return 0;
        }
    }

    /// <summary>Lo que se ve mientras NEXUS arranca o si algo falla: el nombre, un mensaje y «Reintentar».</summary>
    internal sealed class Splash : Panel
    {
        public string Message = "";
        public readonly Button Retry = new Button();
        private readonly Font title = new Font("Segoe UI", 34f, FontStyle.Bold);
        private readonly Font body = new Font("Segoe UI", 11f);

        public Splash()
        {
            DoubleBuffered = true;
            BackColor = Color.FromArgb(12, 12, 15);
            Dock = DockStyle.Fill;
            Retry.Text = "REINTENTAR";
            Retry.FlatStyle = FlatStyle.Flat;
            Retry.FlatAppearance.BorderSize = 0;
            Retry.BackColor = Color.FromArgb(255, 38, 63);
            Retry.ForeColor = Color.White;
            Retry.Font = new Font("Segoe UI", 10f, FontStyle.Bold);
            Retry.Size = new Size(190, 44);
            Retry.Visible = false;
            Retry.Cursor = Cursors.Hand;
            Controls.Add(Retry);
            Resize += delegate { Place(); Invalidate(); };
        }

        private void Place() { Retry.Location = new Point((Width - Retry.Width) / 2, Height / 2 + 110); }

        public void Set(string message, bool retry)
        {
            Message = message;
            Retry.Visible = retry;
            Place();
            Invalidate();
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            base.OnPaint(e);
            Graphics g = e.Graphics;
            g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
            SizeF a = g.MeasureString("NEXUS", title), b = g.MeasureString("-R", title);
            float overlap = a.Height * 0.18f;
            float x = (Width - (a.Width + b.Width - overlap)) / 2f, y = Height / 2f - a.Height - 10f;
            using (Brush white = new SolidBrush(Color.FromArgb(242, 238, 240)))
            using (Brush red = new SolidBrush(Color.FromArgb(255, 38, 63)))
            using (Brush grey = new SolidBrush(Color.FromArgb(201, 196, 204)))
            using (StringFormat center = new StringFormat())
            {
                g.DrawString("NEXUS", title, white, x, y);
                g.DrawString("-R", title, red, x + a.Width - overlap, y);
                center.Alignment = StringAlignment.Center;
                float w = Math.Min(Width - 60f, 620f);
                g.DrawString(Message, body, grey, new RectangleF((Width - w) / 2f, Height / 2f + 6f, w, 96f), center);
            }
        }
    }

    internal sealed class MainForm : Form
    {
        private readonly Options options;
        private readonly string baseUrl;
        private readonly string stateDir;
        private readonly string logFile;
        private readonly WebView2 web = new WebView2();
        private readonly Splash splash = new Splash();
        private readonly NotifyIcon tray = new NotifyIcon();
        private readonly System.Windows.Forms.Timer watchdog = new System.Windows.Forms.Timer();
        private readonly object logLock = new object();
        private RegisteredWaitHandle wakeWait;
        private bool webReady, busy, quitting, hinted, splashOn = true, retried403, captured, checking;
        private bool startHidden, started, needsPage;
        private int failures, failedStarts;
        private DateTime nextTry = DateTime.MinValue;
        private string lastKey = "";
        private Observer observer;
        private ToolStripItem watchState, watchHour, watchHold, watchResume;
        private FormBorderStyle borderBefore;
        private FormWindowState stateBefore;
        private Rectangle boundsBefore;
        private bool fullScreen;

        public MainForm(Options o, EventWaitHandle wake)
        {
            options = o;
            baseUrl = "http://127.0.0.1:" + o.Port;
            stateDir = Path.Combine(o.Root, ".sites-runtime");
            logFile = Path.Combine(o.Data, "programa.log");
            Text = "NEXUS-R";
            BackColor = Color.FromArgb(12, 12, 15);
            MinimumSize = new Size(480, 520);
            try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
            LoadBounds();
            startHidden = o.Tray;

            web.Dock = DockStyle.Fill;
            web.DefaultBackgroundColor = Color.FromArgb(12, 12, 15);
            web.Visible = false;
            Controls.Add(web);
            Controls.Add(splash);
            splash.BringToFront();
            splash.Set("Abriendo NEXUS-R…", false);
            splash.Retry.Click += delegate { Start(false, false); };

            tray.Icon = Icon;
            tray.Text = "NEXUS-R";
            tray.Visible = true;
            tray.MouseClick += delegate(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) ShowWindow(); };
            ContextMenuStrip menu = new ContextMenuStrip();
            ToolStripItem open = menu.Items.Add("Abrir NEXUS-R");
            open.Font = new Font(open.Font, FontStyle.Bold);
            open.Click += delegate { ShowWindow(); };
            menu.Items.Add("Reiniciar NEXUS").Click += delegate { needsPage = false; splash.Retry.Visible = false; ShowWindow(); Start(true, false); };
            menu.Items.Add(new ToolStripSeparator());
            // El observador (Observador.cs) se enciende en NEXUS → Rutina; aquí siempre se ve cómo está y se pausa.
            watchState = menu.Items.Add("Observador apagado");
            watchState.Enabled = false;
            watchHour = menu.Items.Add("Pausar el observador 1 hora");
            watchHour.Click += delegate { if (observer != null) observer.Pause(60); RefreshTray(); };
            watchHold = menu.Items.Add("Pausar el observador hasta que yo diga");
            watchHold.Click += delegate { if (observer != null) observer.Pause(-1); RefreshTray(); };
            watchResume = menu.Items.Add("Reanudar el observador");
            watchResume.Click += delegate { if (observer != null) observer.Pause(0); RefreshTray(); };
            menu.Opening += delegate { RefreshTray(); };
            menu.Items.Add(new ToolStripSeparator());
            menu.Items.Add("Salir (apaga NEXUS)").Click += delegate { Quit(true); };
            tray.ContextMenuStrip = menu;

            wakeWait = ThreadPool.RegisterWaitForSingleObject(wake, delegate { try { BeginInvoke((MethodInvoker)ShowWindow); } catch { } }, null, -1, false);
            watchdog.Interval = 20000;
            watchdog.Tick += delegate { Watch(); RefreshTray(); };
            Shown += delegate { if (!started) Start(false, false); };
            Log("Programa abierto (NEXUS en " + options.Root + ", puerto " + options.Port + (o.Tray ? ", en la bandeja" : "") + ")");
            if (!o.NoObserver)
            {
                try { observer = new Observer(Path.Combine(o.Data, "rutina"), stateDir, o.RoutinePort, Log); observer.Start(); }
                catch (Exception e) { if (observer != null) observer.Dispose(); observer = null; Log("El observador no ha podido arrancar: " + e.Message); }
            }
            RefreshTray();
        }

        /// <summary>El icono de la bandeja dice siempre si el observador está mirando.</summary>
        private void RefreshTray()
        {
            bool on = observer != null && observer.Active, paused = on && observer.IsPaused;
            watchState.Text = observer == null ? "Observador no disponible" : !on ? "Observador apagado (se enciende en Rutina)" : paused ? "Observador en pausa" : "Observador encendido";
            watchHour.Visible = on && !paused;
            watchHold.Visible = on && !paused;
            watchResume.Visible = paused;
            string text = "NEXUS-R" + (!on ? "" : paused ? " · observador en pausa" : " · observador encendido");
            if (tray.Text != text) tray.Text = text;
        }

        // Con --bandeja la ventana no se enseña al arrancar: solo el icono junto al reloj, y NEXUS encendido.
        protected override void SetVisibleCore(bool value)
        {
            if (value && startHidden)
            {
                startHidden = false;
                if (!IsHandleCreated) CreateHandle();
                BeginInvoke((MethodInvoker)delegate { Start(false, true); });
                base.SetVisibleCore(false);
                return;
            }
            base.SetVisibleCore(value);
        }

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr window, int attribute, ref int value, int size);

        // Barra de título oscura, del negro de NEXUS (Windows 11; en Windows 10 solo el modo oscuro).
        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            try
            {
                int dark = 1, caption = 0x000F0C0C, text = 0x00F0EEF2;
                DwmSetWindowAttribute(Handle, 20, ref dark, 4);
                DwmSetWindowAttribute(Handle, 35, ref caption, 4);
                DwmSetWindowAttribute(Handle, 36, ref text, 4);
            }
            catch { }
        }

        // ---------- registro y ajustes de la ventana ----------
        private void Log(string text)
        {
            try
            {
                lock (logLock)
                {
                    if (File.Exists(logFile) && new FileInfo(logFile).Length > 1000000) File.Delete(logFile);
                    File.AppendAllText(logFile, DateTime.Now.ToString("s") + " " + text + Environment.NewLine, Encoding.UTF8);
                }
            }
            catch { }
        }

        private string WindowFile { get { return Path.Combine(options.Data, "ventana.json"); } }

        private void LoadBounds()
        {
            StartPosition = FormStartPosition.Manual;
            Rectangle area = Screen.PrimaryScreen.WorkingArea;
            Size size = new Size(Math.Min(1440, area.Width), Math.Min(900, area.Height));
            Rectangle wanted = new Rectangle(area.X + (area.Width - size.Width) / 2, area.Y + (area.Height - size.Height) / 2, size.Width, size.Height);
            bool max = false;
            try
            {
                Dictionary<string, object> j = File.Exists(WindowFile) ? Json.Parse(File.ReadAllText(WindowFile, Encoding.UTF8)) : null;
                if (j != null)
                {
                    Rectangle saved = new Rectangle(Convert.ToInt32(j["x"]), Convert.ToInt32(j["y"]), Convert.ToInt32(j["w"]), Convert.ToInt32(j["h"]));
                    bool visible = false;
                    foreach (Screen s in Screen.AllScreens) if (Rectangle.Intersect(s.WorkingArea, saved).Width > 200 && Rectangle.Intersect(s.WorkingArea, saved).Height > 150) visible = true;
                    if (visible && saved.Width >= 480 && saved.Height >= 520) wanted = saved;
                    max = j.ContainsKey("max") && Convert.ToBoolean(j["max"]);
                    hinted = j.ContainsKey("aviso") && Convert.ToBoolean(j["aviso"]);
                }
            }
            catch { }
            Bounds = wanted;
            if (max) WindowState = FormWindowState.Maximized;
        }

        private void SaveBounds()
        {
            try
            {
                if (fullScreen) return;
                Rectangle r = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                Dictionary<string, object> j = new Dictionary<string, object>();
                j["x"] = r.X; j["y"] = r.Y; j["w"] = r.Width; j["h"] = r.Height;
                j["max"] = WindowState == FormWindowState.Maximized;
                j["aviso"] = hinted;
                File.WriteAllText(WindowFile, Json.Write(j), Encoding.UTF8);
            }
            catch { }
        }

        // ---------- hablar con NEXUS (siempre fuera del hilo de la ventana) ----------
        private string Get(string path, int timeout, out int status)
        {
            status = 0;
            try
            {
                HttpWebRequest r = (HttpWebRequest)WebRequest.Create(baseUrl + path);
                r.Proxy = null; r.Timeout = timeout; r.ReadWriteTimeout = timeout; r.KeepAlive = false;
                using (HttpWebResponse response = (HttpWebResponse)r.GetResponse())
                using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                {
                    status = (int)response.StatusCode;
                    return reader.ReadToEnd();
                }
            }
            catch (WebException e)
            {
                HttpWebResponse response = e.Response as HttpWebResponse;
                if (response != null) { status = (int)response.StatusCode; response.Close(); }
                return "";
            }
            catch { return ""; }
        }

        private bool Healthy()
        {
            int status;
            Dictionary<string, object> j = Json.Parse(Get("/api/health", 5000, out status));
            return status == 200 && j != null && j.ContainsKey("application") && Convert.ToString(j["application"]) == "NEXUS-R"
                && j.ContainsKey("ready") && j["ready"] is bool && (bool)j["ready"];
        }

        /// <summary>1 = bloqueo puesto, 0 = quitado, -1 = el servidor no lo conoce (versión anterior) o no responde.</summary>
        private int LockState()
        {
            int status;
            Dictionary<string, object> j = Json.Parse(Get("/__nexus/programa/estado", 5000, out status));
            if (status != 200 || j == null || !j.ContainsKey("bloqueo") || !(j["bloqueo"] is bool)) return -1;
            return (bool)j["bloqueo"] ? 1 : 0;
        }

        private bool LockWanted { get { return File.Exists(Path.Combine(stateDir, "solo-programa")); } }

        private string ReadKey()
        {
            try { return File.ReadAllText(Path.Combine(stateDir, "programa.clave")).Trim(); } catch { return ""; }
        }

        private int RunLauncher(string extra, int waitMs)
        {
            ProcessStartInfo info = new ProcessStartInfo();
            info.FileName = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.System), "WindowsPowerShell\\v1.0\\powershell.exe");
            info.Arguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + Path.Combine(options.Root, "scripts", "abrir-nexus.ps1") + "\" -Port " + options.Port + " " + extra;
            info.WorkingDirectory = options.Root;
            info.UseShellExecute = false;
            info.CreateNoWindow = true;
            Log("Lanzador: " + extra);
            using (Process p = Process.Start(info))
            {
                if (waitMs <= 0) p.WaitForExit();
                else if (!p.WaitForExit(waitMs)) { Log("El lanzador no ha terminado a tiempo"); return -1; }
                Log("Lanzador terminado (código " + p.ExitCode + ")");
                return p.ExitCode;
            }
        }

        /// <summary>Deja NEXUS encendido y con el bloqueo que toca. Devuelve null si todo va bien, o el aviso.
        /// Con quiet (arranque en la bandeja, vigía) el lanzador trabaja sin ventana de progreso ni avisos.</summary>
        private string Prepare(bool restart, bool quiet)
        {
            bool healthy = Healthy();
            bool stale = false;
            if (healthy && !restart && LockWanted)
            {
                // El servidor mira la marca del bloqueo cada 2 s: se le da un momento antes de reiniciarlo.
                int state = LockState();
                for (int i = 0; i < 3 && state == 0; i++) { Thread.Sleep(1200); state = LockState(); }
                stale = state != 1;
                if (stale) Log("El servidor encendido no tiene el bloqueo (estado " + state + "): se reinicia");
            }
            if (!healthy || restart || stale)
            {
                int code = RunLauncher((quiet ? "-NoBrowser" : "-NoOpen") + (healthy ? " -Restart" : ""), 0);
                if (code != 0) return quiet
                    ? "NEXUS-R no ha podido arrancar solo.\nPulsa Reintentar para ver qué pasa; el detalle está en .sites-runtime\\launcher.log."
                    : "NEXUS-R no ha podido arrancar.\nEl aviso que acaba de salir explica por qué; el detalle está en .sites-runtime\\launcher.log.";
                if (!Healthy()) return "NEXUS-R ha arrancado pero no responde. Pulsa Reintentar.";
            }
            LockState(); // hace que el servidor escriba la clave si acaba de activarse el bloqueo
            return null;
        }

        // ---------- la ventana ----------
        private void ShowSplash(string message, bool retry)
        {
            splashOn = true;
            splash.Set(message, retry);
            splash.Visible = true;
            splash.BringToFront();
            web.Visible = false;
        }

        private void HideSplash()
        {
            splashOn = false;
            web.Visible = Visible;
            splash.Visible = false;
            web.Focus();
        }

        private async void Start(bool restart, bool quiet)
        {
            if (busy) return;
            busy = true;
            started = true;
            watchdog.Stop();
            ShowSplash(restart ? "Reiniciando NEXUS-R…" : "Abriendo NEXUS-R…", false);
            string error = await Task.Run(() => Prepare(restart, quiet));
            if (error == null && !Visible && !webReady)
            {
                // En la bandeja y sin haber abierto la ventana: NEXUS queda encendido (móvil y copias) y el motor
                // de la ventana no se crea hasta que haga falta.
                needsPage = true;
                failures = 0; failedStarts = 0;
                busy = false;
                watchdog.Start();
                Log("NEXUS encendido, con la ventana en la bandeja");
                if (options.ExitAfter > 0) { await Task.Delay(options.ExitAfter * 1000); Quit(options.ExitStops); }
                return;
            }
            if (error == null)
            {
                try { await EnsureWeb(); }
                catch (WebView2RuntimeNotFoundException) { error = "Falta «Microsoft Edge WebView2 Runtime», el motor de la ventana.\nInstálalo desde la página de Microsoft y vuelve a abrir NEXUS-R."; }
                catch (Exception e) { error = "No se pudo crear la ventana de NEXUS-R: " + e.Message; }
            }
            if (error != null)
            {
                Log("ERROR: " + error.Replace("\n", " "));
                ShowSplash(error, true);
                busy = false;
                // El vigía lo sigue intentando, sin avisos y cada vez más espaciado (30 s, 1 min… hasta 10 min).
                failedStarts++;
                nextTry = DateTime.Now.AddSeconds(Math.Min(600, 15 * (1 << Math.Min(failedStarts, 6))));
                watchdog.Start();
                return;
            }
            ApplyKey();
            needsPage = false;
            retried403 = false;
            failures = 0; failedStarts = 0;
            // El inicio de sesión local pone su cookie y vuelve a la portada: en este PC no hay contraseña.
            web.CoreWebView2.Navigate(baseUrl + "/signin-with-chatgpt?return_to=%2F");
            busy = false;
            watchdog.Start();
        }

        private async Task EnsureWeb()
        {
            if (webReady) return;
            CoreWebView2EnvironmentOptions eo = new CoreWebView2EnvironmentOptions();
            eo.Language = "es";
            CoreWebView2Environment env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(options.Data, "perfil"), eo);
            await web.EnsureCoreWebView2Async(env);
            CoreWebView2 core = web.CoreWebView2;
            core.Settings.AreDevToolsEnabled = false;
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsSwipeNavigationEnabled = false;
            core.Settings.UserAgent = core.Settings.UserAgent + " NEXUS-R-Programa/1";
            core.NavigationStarting += OnNavigationStarting;
            core.NavigationCompleted += OnNavigationCompleted;
            core.NewWindowRequested += OnNewWindow;
            core.DocumentTitleChanged += delegate
            {
                string t = core.DocumentTitle ?? "";
                Text = t.StartsWith("NEXUS-R") ? t : (t == "" || t.StartsWith("127.0.0.1") ? "NEXUS-R" : t + " · NEXUS-R");
            };
            core.ContainsFullScreenElementChanged += delegate { SetFullScreen(core.ContainsFullScreenElement); };
            core.ProcessFailed += delegate(object s, CoreWebView2ProcessFailedEventArgs e)
            {
                Log("El motor de la ventana ha fallado: " + e.ProcessFailedKind);
                if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { try { core.Reload(); } catch { } }
            };
            webReady = true;
            Log("Ventana lista (WebView2 " + env.BrowserVersionString + ")");
        }

        /// <summary>Pone en la ventana la clave del bloqueo. Sin bloqueo no hay clave y no hace falta.</summary>
        private void ApplyKey()
        {
            if (!webReady) return;
            string key = ReadKey();
            if (key == "" || !LockWanted) { lastKey = key; return; }
            CoreWebView2Cookie cookie = web.CoreWebView2.CookieManager.CreateCookie("nexus_programa", key, "127.0.0.1", "/");
            cookie.IsHttpOnly = true;
            cookie.SameSite = CoreWebView2CookieSameSiteKind.Strict;
            web.CoreWebView2.CookieManager.AddOrUpdateCookie(cookie);
            if (key != lastKey) Log("Clave del bloqueo puesta en la ventana");
            lastKey = key;
        }

        private bool IsOurs(string uri) { return uri == baseUrl || uri.StartsWith(baseUrl + "/") || uri.StartsWith(baseUrl + "?") || uri.StartsWith(baseUrl + "#"); }

        private void OpenOutside(string uri)
        {
            Uri parsed;
            if (!Uri.TryCreate(uri, UriKind.Absolute, out parsed) || (parsed.Scheme != "http" && parsed.Scheme != "https")) return;
            try { ProcessStartInfo info = new ProcessStartInfo(parsed.AbsoluteUri); info.UseShellExecute = true; Process.Start(info); Log("Enlace abierto en el navegador: " + parsed.Host); }
            catch (Exception e) { Log("No se pudo abrir el enlace: " + e.Message); }
        }

        // Dentro de la ventana solo vive NEXUS: cualquier otra dirección se abre en el navegador del sistema.
        private void OnNavigationStarting(object sender, CoreWebView2NavigationStartingEventArgs e)
        {
            if (IsOurs(e.Uri) || e.Uri.StartsWith("about:") || e.Uri.StartsWith("data:") || e.Uri.StartsWith("blob:")) return;
            e.Cancel = true;
            OpenOutside(e.Uri);
        }

        private void OnNewWindow(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            if (IsOurs(e.Uri)) return; // imágenes y archivos propios: en una ventana auxiliar del mismo programa
            e.Handled = true;
            OpenOutside(e.Uri);
        }

        private async void OnNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
        {
            if (!e.IsSuccess)
            {
                if (e.WebErrorStatus == CoreWebView2WebErrorStatus.OperationCanceled || e.WebErrorStatus == CoreWebView2WebErrorStatus.ConnectionAborted) return;
                Log("La página no ha cargado: " + e.WebErrorStatus);
                ShowSplash("NEXUS-R no responde. Comprobando qué ha pasado…", false);
                failures = 99; // el vigía lo arregla en su próxima vuelta
                Watch();
                return;
            }
            if (e.HttpStatusCode == 403 && IsOurs(web.Source.AbsoluteUri))
            {
                // La clave ha cambiado (el servidor se reinició por su cuenta): se lee otra vez y se repite una vez.
                if (!retried403)
                {
                    retried403 = true;
                    await Task.Run(() => LockState());
                    ApplyKey();
                    web.CoreWebView2.Navigate(baseUrl + "/signin-with-chatgpt?return_to=%2F");
                    return;
                }
                Log("El servidor rechaza la clave del programa");
                ShowSplash("NEXUS-R no reconoce a su programa.\nPulsa Reintentar; si sigue igual, usa «Reiniciar NEXUS» en el icono de la bandeja.", true);
                return;
            }
            retried403 = false;
            if (splashOn) { HideSplash(); Log("NEXUS a la vista (" + e.HttpStatusCode + ")"); }
            if (options.Capture != "" && !captured)
            {
                captured = true;
                await Task.Delay(7000);
                try
                {
                    using (FileStream file = File.Create(options.Capture))
                        await web.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png, file);
                    Log("Captura guardada");
                }
                catch (Exception error) { Log("Captura fallida: " + error.Message); }
            }
            if (options.ExitAfter > 0)
            {
                await Task.Delay(options.ExitAfter * 1000);
                Quit(options.ExitStops);
            }
        }

        private void SetFullScreen(bool on)
        {
            if (on == fullScreen) return;
            if (on)
            {
                borderBefore = FormBorderStyle; stateBefore = WindowState; boundsBefore = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds;
                fullScreen = true;
                WindowState = FormWindowState.Normal;
                FormBorderStyle = FormBorderStyle.None;
                Bounds = Screen.FromControl(this).Bounds;
            }
            else
            {
                fullScreen = false;
                FormBorderStyle = borderBefore;
                Bounds = boundsBefore;
                WindowState = stateBefore;
            }
        }

        // ---------- vigía: si NEXUS se cae, se levanta; si cambia la clave, se actualiza ----------
        private async void Watch()
        {
            if (busy || checking || quitting) return;
            checking = true;
            bool healthy = await Task.Run(() => Healthy());
            checking = false;
            if (busy || quitting) return;
            if (healthy)
            {
                failures = 0;
                if (webReady && LockWanted && ReadKey() != lastKey) { ApplyKey(); if (splashOn && !splash.Retry.Visible) Start(false, true); }
                return;
            }
            failures++;
            if (failures < 2 || DateTime.Now < nextTry) return;
            Log("NEXUS no responde: se vuelve a arrancar");
            Start(false, true);
        }

        private void ShowWindow()
        {
            if (quitting) return;
            if (!Visible)
            {
                Show();
                if (webReady) { try { web.CoreWebView2.Resume(); } catch { } }
                if (!splashOn) web.Visible = true;
            }
            if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
            Activate();
            BringToFront();
            if ((needsPage || (splashOn && splash.Retry.Visible)) && !busy) Start(false, false);
        }

        protected override async void OnFormClosing(FormClosingEventArgs e)
        {
            if (!quitting && e.CloseReason == CloseReason.UserClosing)
            {
                // Cerrar la ventana no apaga NEXUS: se queda en la bandeja para el móvil y las copias.
                e.Cancel = true;
                bool first = !hinted;
                hinted = true;
                SaveBounds();
                Hide();
                web.Visible = false;
                if (first) tray.ShowBalloonTip(6000, "NEXUS-R sigue encendido", "Está aquí, junto al reloj, para tu móvil y tus copias. Para apagarlo del todo: clic derecho en el icono → Salir.", ToolTipIcon.Info);
                Log("Ventana a la bandeja");
                if (webReady && !splashOn) { try { await web.CoreWebView2.TrySuspendAsync(); } catch { } }
                return;
            }
            SaveBounds();
            base.OnFormClosing(e);
        }

        /// <summary>Salir de verdad. Con stop, además apaga el servidor de NEXUS (lo hace el lanzador, que sabe cuál es).</summary>
        private void Quit(bool stop)
        {
            if (quitting) return;
            quitting = true;
            watchdog.Stop();
            SaveBounds();
            tray.Visible = false;
            Hide();
            if (wakeWait != null) wakeWait.Unregister(null);
            if (observer != null) { try { observer.Dispose(); } catch { } } // guarda el tramo abierto y deja de mirar
            if (stop)
            {
                Session.TurnOff(options); // «siempre encendido» no lo vuelve a arrancar en esta sesión
                try { RunLauncher("-Stop", 40000); } catch (Exception e) { Log("No se pudo apagar NEXUS: " + e.Message); }
            }
            Log(stop ? "Programa cerrado y NEXUS apagado" : "Programa cerrado (NEXUS sigue encendido)");
            tray.Dispose();
            Application.Exit();
        }
    }
}
