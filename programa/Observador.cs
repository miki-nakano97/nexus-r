// NEXUS-R, el observador (15/12/2026). El usuario pidió que NEXUS vea lo que hace en su PC para conocer su
// rutina, con capturas leídas por una IA que corre en su propio equipo.
//
// Qué hace, dentro del programa NEXUS-R (que ya está siempre encendido en la bandeja):
//  - cada 5 s apunta qué ventana está delante (programa y título) y si el usuario está activo, mirando
//    (sin tocar teclado ni ratón, pero con sonido o a pantalla completa) o ausente. Nunca registra teclas;
//  - cada minuto, más o menos, guarda una captura de la pantalla y el texto que se lee en ella (el lector
//    de texto que trae Windows, en local);
//  - cada 10 minutos una IA local (Ollama, en 127.0.0.1:11434) describe las capturas pendientes y, al acabar
//    el día, escribe un resumen. Nunca mientras se juega ni con la gráfica ocupada. Nada sale del PC;
//  - todo se guarda cifrado (AES-256 + HMAC; la clave la protege Windows para este usuario, DPAPI) en
//    <carpeta del programa>\rutina, fuera de OneDrive. Las capturas caducan solas;
//  - lo enseña NEXUS (sección Rutina) a través de una API local, solo en 127.0.0.1 y con una clave nueva en
//    cada arranque que solo conoce el servidor de NEXUS (.sites-runtime\rutina.json).
//
// Está apagado hasta que el usuario lo enciende en NEXUS → Rutina. Se pausa desde el icono de la bandeja.
// Lo privado (ventanas de incógnito, gestores de contraseñas, bancos y lo que el usuario añada) no se
// captura ni se apunta su título.
//
// Es C# 5 (lo compila el csc de Windows). El lector de Windows es WinRT: se usa sin
// System.Runtime.WindowsRuntime (que exige el Windows.winmd del SDK), esperando las operaciones a mano.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

namespace NexusR
{
    /// <summary>JSON con diccionarios, que es lo que da el serializador que trae .NET Framework.</summary>
    internal static class J
    {
        private static JavaScriptSerializer Make() { JavaScriptSerializer s = new JavaScriptSerializer(); s.MaxJsonLength = int.MaxValue; s.RecursionLimit = 64; return s; }
        public static string Write(object value) { return Make().Serialize(value); }
        public static Dictionary<string, object> Read(string text)
        {
            try { return Make().DeserializeObject(text) as Dictionary<string, object>; }
            catch { return null; }
        }
        public static string S(Dictionary<string, object> d, string key, string fallback)
        {
            object v;
            return d != null && d.TryGetValue(key, out v) && v != null ? Convert.ToString(v, CultureInfo.InvariantCulture) : fallback;
        }
        public static int I(Dictionary<string, object> d, string key, int fallback)
        {
            object v;
            if (d == null || !d.TryGetValue(key, out v) || v == null || v is bool || v is string) return fallback;
            try { return Convert.ToInt32(v, CultureInfo.InvariantCulture); } catch { return fallback; }
        }
        public static bool B(Dictionary<string, object> d, string key, bool fallback)
        {
            object v;
            return d != null && d.TryGetValue(key, out v) && v is bool ? (bool)v : fallback;
        }
        public static bool Has(Dictionary<string, object> d, string key) { return d != null && d.ContainsKey(key); }
        public static List<string> L(Dictionary<string, object> d, string key)
        {
            List<string> list = new List<string>();
            object v;
            if (d == null || !d.TryGetValue(key, out v)) return null;
            System.Collections.IEnumerable items = v as System.Collections.IEnumerable;
            if (items == null || v is string) return null;
            foreach (object item in items) if (item is string) list.Add((string)item);
            return list;
        }
        public static Dictionary<string, object> D(Dictionary<string, object> d, string key)
        {
            object v;
            return d != null && d.TryGetValue(key, out v) ? v as Dictionary<string, object> : null;
        }
    }

    /// <summary>Cifra lo que el observador guarda en disco. La clave solo se puede abrir con este usuario de Windows.</summary>
    internal sealed class Vault
    {
        private static readonly byte[] Entropy = Encoding.UTF8.GetBytes("NEXUS-R rutina v1");
        private readonly byte[] aesKey = new byte[32], macKey = new byte[32];

        public Vault(string file, Action<string> log)
        {
            byte[] keys = null;
            if (File.Exists(file))
            {
                try { keys = ProtectedData.Unprotect(File.ReadAllBytes(file), Entropy, DataProtectionScope.CurrentUser); }
                catch (Exception e)
                {
                    log("La clave de la rutina no se puede abrir (" + e.Message + "): se aparta y se crea otra. Lo guardado con la anterior queda ilegible.");
                    try { File.Move(file, file + ".ilegible-" + DateTime.Now.ToString("yyyyMMdd-HHmmss")); } catch { }
                }
            }
            if (keys == null || keys.Length != 64)
            {
                keys = new byte[64];
                using (RandomNumberGenerator random = RandomNumberGenerator.Create()) random.GetBytes(keys);
                File.WriteAllBytes(file, ProtectedData.Protect(keys, Entropy, DataProtectionScope.CurrentUser));
            }
            Buffer.BlockCopy(keys, 0, aesKey, 0, 32);
            Buffer.BlockCopy(keys, 32, macKey, 0, 32);
        }

        /// <summary>vector (16) + cifrado + firma (32).</summary>
        public byte[] Seal(byte[] plain)
        {
            using (Aes aes = Aes.Create())
            {
                aes.KeySize = 256; aes.Mode = CipherMode.CBC; aes.Padding = PaddingMode.PKCS7; aes.Key = aesKey;
                aes.GenerateIV();
                byte[] body;
                using (ICryptoTransform transform = aes.CreateEncryptor()) body = transform.TransformFinalBlock(plain, 0, plain.Length);
                byte[] sealedBytes = new byte[16 + body.Length + 32];
                Buffer.BlockCopy(aes.IV, 0, sealedBytes, 0, 16);
                Buffer.BlockCopy(body, 0, sealedBytes, 16, body.Length);
                using (HMACSHA256 mac = new HMACSHA256(macKey))
                    Buffer.BlockCopy(mac.ComputeHash(sealedBytes, 0, 16 + body.Length), 0, sealedBytes, 16 + body.Length, 32);
                return sealedBytes;
            }
        }

        /// <summary>null si no es nuestro o lo han tocado.</summary>
        public byte[] Open(byte[] data)
        {
            if (data == null || data.Length < 64 || (data.Length - 48) % 16 != 0) return null;
            byte[] expected;
            using (HMACSHA256 mac = new HMACSHA256(macKey)) expected = mac.ComputeHash(data, 0, data.Length - 32);
            int difference = 0;
            for (int i = 0; i < 32; i++) difference |= expected[i] ^ data[data.Length - 32 + i];
            if (difference != 0) return null;
            using (Aes aes = Aes.Create())
            {
                aes.KeySize = 256; aes.Mode = CipherMode.CBC; aes.Padding = PaddingMode.PKCS7; aes.Key = aesKey;
                byte[] iv = new byte[16];
                Buffer.BlockCopy(data, 0, iv, 0, 16);
                aes.IV = iv;
                try { using (ICryptoTransform transform = aes.CreateDecryptor()) return transform.TransformFinalBlock(data, 16, data.Length - 48); }
                catch { return null; }
            }
        }

        public string SealLine(string text) { return Convert.ToBase64String(Seal(Encoding.UTF8.GetBytes(text))); }
        public string OpenLine(string line)
        {
            try { byte[] plain = Open(Convert.FromBase64String(line)); return plain == null ? null : Encoding.UTF8.GetString(plain); }
            catch { return null; }
        }
    }

    [ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")]
    internal class MMDeviceEnumerator { }

    [ComImport, Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDeviceEnumerator
    {
        [PreserveSig] int EnumAudioEndpoints(int flow, int mask, out IntPtr devices);
        [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IMMDevice device);
    }

    [ComImport, Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IMMDevice
    {
        [PreserveSig] int Activate(ref Guid iid, int context, IntPtr activation, [MarshalAs(UnmanagedType.IUnknown)] out object instance);
    }

    [ComImport, Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    internal interface IAudioMeterInformation
    {
        [PreserveSig] int GetPeakValue(out float peak);
    }

    /// <summary>Lo que se le pregunta a Windows: qué ventana está delante, si hay alguien y si suena algo.</summary>
    internal static class Native
    {
        [DllImport("kernel32.dll", SetLastError = true)] private static extern bool SetHandleInformation(IntPtr handle, uint mask, uint flags);

        // Process.Start con UseShellExecute=false pasa al hijo todo lo heredable: el lanzador y, a través de él, el servidor de NEXUS
        // se quedaban con el puerto de la API y, si NEXUS-R se cerraba de golpe, el siguiente arranque no podía abrirlo.
        public static void NoInherit(IntPtr handle) { SetHandleInformation(handle, 1, 0); }

        [DllImport("kernel32.dll")] private static extern bool GetSystemTimes(out long idle, out long kernel, out long user);
        [StructLayout(LayoutKind.Sequential)]
        private struct MEMORYSTATUSEX { public uint dwLength, dwMemoryLoad; public ulong ullTotalPhys, ullAvailPhys, ullTotalPageFile, ullAvailPageFile, ullTotalVirtual, ullAvailVirtual, ullAvailExtendedVirtual; }
        [DllImport("kernel32.dll")] private static extern bool GlobalMemoryStatusEx(ref MEMORYSTATUSEX status);

        /// <summary>Uso del procesador de todo el PC (0 a 1) durante los próximos ms milisegundos.</summary>
        public static double CpuLoad(int ms)
        {
            long idle1, kernel1, user1, idle2, kernel2, user2;
            if (!GetSystemTimes(out idle1, out kernel1, out user1)) return 0;
            Thread.Sleep(ms);
            if (!GetSystemTimes(out idle2, out kernel2, out user2)) return 0;
            long total = (kernel2 - kernel1) + (user2 - user1), idle = idle2 - idle1; // el tiempo del núcleo incluye el ocioso
            return total <= 0 ? 0 : Math.Max(0, Math.Min(1, 1 - idle / (double)total));
        }

        public static long FreeMemory()
        {
            MEMORYSTATUSEX status = new MEMORYSTATUSEX();
            status.dwLength = (uint)Marshal.SizeOf(typeof(MEMORYSTATUSEX));
            return GlobalMemoryStatusEx(ref status) ? (long)status.ullAvailPhys : -1;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct JOBOBJECT_BASIC_LIMIT_INFORMATION
        {
            public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
            public uint LimitFlags;
            public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
            public uint ActiveProcessLimit;
            public UIntPtr Affinity;
            public uint PriorityClass, SchedulingClass;
        }
        [StructLayout(LayoutKind.Sequential)]
        private struct IO_COUNTERS { public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount, ReadTransferCount, WriteTransferCount, OtherTransferCount; }
        [StructLayout(LayoutKind.Sequential)]
        private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
            public IO_COUNTERS IoInfo;
            public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
        }
        [StructLayout(LayoutKind.Sequential)]
        private struct JOBOBJECT_CPU_RATE_CONTROL_INFORMATION { public uint ControlFlags, CpuRate; }
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr CreateJobObject(IntPtr attributes, string name);
        [DllImport("kernel32.dll")] private static extern bool SetInformationJobObject(IntPtr job, int infoClass, IntPtr info, uint length);
        [DllImport("kernel32.dll")] private static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);

        private static bool SetJob(IntPtr job, int infoClass, object value)
        {
            int size = Marshal.SizeOf(value);
            IntPtr buffer = Marshal.AllocHGlobal(size);
            try { Marshal.StructureToPtr(value, buffer, false); return SetInformationJobObject(job, infoClass, buffer, (uint)size); }
            finally { Marshal.FreeHGlobal(buffer); }
        }

        /// <summary>
        /// Un trabajo de Windows para la IA ligera: todo lo que entre va con la prioridad mínima (Windows no deja que se la suba),
        /// usa como mucho cpuPercent % del procesador de todo el PC y se cierra entero al cerrar el trabajo o si NEXUS-R muere.
        /// </summary>
        public static IntPtr LightJob(int cpuPercent)
        {
            IntPtr job = CreateJobObject(IntPtr.Zero, null);
            if (job == IntPtr.Zero) return IntPtr.Zero;
            JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION();
            limits.BasicLimitInformation.LimitFlags = 0x2000 | 0x20; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_PRIORITY_CLASS
            limits.BasicLimitInformation.PriorityClass = 0x40;       // IDLE_PRIORITY_CLASS
            if (!SetJob(job, 9, limits)) { CloseHandle(job); return IntPtr.Zero; } // JobObjectExtendedLimitInformation
            JOBOBJECT_CPU_RATE_CONTROL_INFORMATION rate = new JOBOBJECT_CPU_RATE_CONTROL_INFORMATION();
            rate.ControlFlags = 0x1 | 0x4; // JOB_OBJECT_CPU_RATE_CONTROL_ENABLE | JOB_OBJECT_CPU_RATE_CONTROL_HARD_CAP
            rate.CpuRate = (uint)(Math.Max(1, Math.Min(100, cpuPercent)) * 100);
            SetJob(job, 15, rate); // JobObjectCpuRateControlInformation; si no se puede, quedan la prioridad mínima y los hilos limitados
            return job;
        }

        public static bool AddToJob(IntPtr job, Process process) { return job != IntPtr.Zero && AssignProcessToJobObject(job, process.Handle); }
        public static void CloseJob(IntPtr job) { if (job != IntPtr.Zero) CloseHandle(job); }

        [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
        [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr window, StringBuilder text, int max);
        [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr window, out uint pid);
        [DllImport("kernel32.dll")] private static extern IntPtr OpenProcess(uint access, bool inherit, uint pid);
        [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern bool QueryFullProcessImageName(IntPtr process, uint flags, StringBuilder name, ref uint size);
        [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr handle);
        [DllImport("shell32.dll")] private static extern int SHQueryUserNotificationState(out int state);
        [StructLayout(LayoutKind.Sequential)] private struct LASTINPUTINFO { public uint cbSize; public uint dwTime; }
        [DllImport("user32.dll")] private static extern bool GetLastInputInfo(ref LASTINPUTINFO info);
        private delegate bool EnumProc(IntPtr window, IntPtr param);
        [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr parent, EnumProc callback, IntPtr param);
        [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc callback, IntPtr param);
        [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr window);
        [DllImport("user32.dll")] private static extern bool IsIconic(IntPtr window);
        [DllImport("user32.dll", EntryPoint = "GetWindowLongW")] private static extern int GetWindowLong(IntPtr window, int index);
        [StructLayout(LayoutKind.Sequential)] private struct RECT { public int Left, Top, Right, Bottom; }
        [DllImport("user32.dll")] private static extern bool GetWindowRect(IntPtr window, out RECT rect);
        [DllImport("dwmapi.dll")] private static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out int value, int size);
        [DllImport("dwmapi.dll", EntryPoint = "DwmGetWindowAttribute")] private static extern int DwmGetWindowBounds(IntPtr window, int attribute, out RECT value, int size);

        private static string ProcessPath(uint pid)
        {
            if (pid == 0) return "";
            IntPtr process = OpenProcess(0x1000, false, pid); // PROCESS_QUERY_LIMITED_INFORMATION
            if (process == IntPtr.Zero) return "";
            try
            {
                StringBuilder name = new StringBuilder(1024);
                uint size = 1024;
                return QueryFullProcessImageName(process, 0, name, ref size) ? name.ToString() : "";
            }
            finally { CloseHandle(process); }
        }

        public static void Foreground(out IntPtr window, out string path, out string title)
        {
            window = GetForegroundWindow(); path = ""; title = "";
            if (window == IntPtr.Zero) return;
            title = WindowTitle(window);
            path = WindowPath(window);
        }

        private static string WindowTitle(IntPtr window)
        {
            StringBuilder text = new StringBuilder(600);
            GetWindowText(window, text, 600);
            return text.ToString();
        }

        /// <summary>
        /// Las ventanas que se ven ahora, de la de delante a la de detrás. Outer: su rectángulo entero (con los bordes invisibles,
        /// para tapar de más); Inner: lo que de verdad pinta (para tapar lo de debajo, de menos). Opaque: no deja ver lo de debajo
        /// (las capas transparentes y las superpuestas siempre encima, como las de los juegos, no cuentan como tapa).
        /// </summary>
        public static List<VisibleWindow> VisibleWindows()
        {
            List<IntPtr> handles = new List<IntPtr>();
            EnumWindows(delegate(IntPtr w, IntPtr param) { handles.Add(w); return true; }, IntPtr.Zero);
            List<VisibleWindow> list = new List<VisibleWindow>();
            foreach (IntPtr w in handles)
            {
                if (!IsWindowVisible(w) || IsIconic(w)) continue;
                int cloaked;
                if (DwmGetWindowAttribute(w, 14, out cloaked, 4) == 0 && cloaked != 0) continue; // DWMWA_CLOAKED: en otro escritorio o escondida
                RECT r;
                if (!GetWindowRect(w, out r)) continue;
                Rectangle outer = Rectangle.FromLTRB(r.Left, r.Top, r.Right, r.Bottom);
                if (outer.Width <= 0 || outer.Height <= 0) continue;
                Rectangle inner = outer;
                RECT frame;
                if (DwmGetWindowBounds(w, 9, out frame, 16) == 0) // DWMWA_EXTENDED_FRAME_BOUNDS
                {
                    Rectangle drawn = Rectangle.FromLTRB(frame.Left, frame.Top, frame.Right, frame.Bottom);
                    if (drawn.Width > 0 && drawn.Height > 0 && outer.Contains(drawn)) inner = drawn;
                }
                int ex = GetWindowLong(w, -20); // GWL_EXSTYLE
                bool seeThrough = (ex & (0x80000 | 0x20)) != 0;                     // WS_EX_LAYERED, WS_EX_TRANSPARENT
                bool overlay = (ex & 0x8) != 0 && (ex & (0x200000 | 0x80)) != 0;     // WS_EX_TOPMOST con NOREDIRECTIONBITMAP o TOOLWINDOW
                VisibleWindow v = new VisibleWindow();
                v.Outer = outer; v.Inner = inner; v.Opaque = !seeThrough && !overlay;
                v.Title = WindowTitle(w); v.Path = WindowPath(w);
                list.Add(v);
            }
            return list;
        }

        /// <summary>La ruta del programa de una ventana (las de la Tienda, la del programa de dentro de su marco).</summary>
        public static string WindowPath(IntPtr window)
        {
            uint pid;
            GetWindowThreadProcessId(window, out pid);
            string found = ProcessPath(pid);
            if (found.EndsWith("\\ApplicationFrameHost.exe", StringComparison.OrdinalIgnoreCase))
            {
                // Las aplicaciones de la Tienda viven dentro de un marco: el proceso de verdad es el de una ventana hija.
                uint frame = pid, real = 0;
                EnumChildWindows(window, delegate(IntPtr child, IntPtr param)
                {
                    uint owner;
                    GetWindowThreadProcessId(child, out owner);
                    if (owner != 0 && owner != frame) { real = owner; return false; }
                    return true;
                }, IntPtr.Zero);
                string inner = ProcessPath(real);
                if (inner != "") found = inner;
            }
            return found;
        }

        public static int IdleSeconds()
        {
            LASTINPUTINFO info = new LASTINPUTINFO();
            info.cbSize = 8;
            if (!GetLastInputInfo(ref info)) return 0;
            return (int)(unchecked((uint)Environment.TickCount - info.dwTime) / 1000);
        }

        /// <summary>2 = una aplicación a pantalla completa, 3 = un juego a pantalla completa exclusiva.</summary>
        public static int ScreenState()
        {
            int state;
            try { return SHQueryUserNotificationState(out state) == 0 ? state : 0; } catch { return 0; }
        }

        /// <summary>Volumen que está sonando ahora mismo (0 a 1), o -1 si no se puede saber.</summary>
        public static float AudioPeak()
        {
            object all = null, meter = null;
            IMMDevice device = null;
            try
            {
                all = new MMDeviceEnumerator();
                if (((IMMDeviceEnumerator)all).GetDefaultAudioEndpoint(0, 1, out device) != 0 || device == null) return -1f;
                Guid iid = new Guid("C02216F6-8C67-4B5B-9D00-D008E73E0064");
                if (device.Activate(ref iid, 23, IntPtr.Zero, out meter) != 0 || meter == null) return -1f;
                float peak;
                return ((IAudioMeterInformation)meter).GetPeakValue(out peak) == 0 ? peak : -1f;
            }
            catch { return -1f; }
            finally
            {
                if (meter != null) Marshal.ReleaseComObject(meter);
                if (device != null) Marshal.ReleaseComObject(device);
                if (all != null) Marshal.ReleaseComObject(all);
            }
        }
    }

    /// <summary>El lector de texto que trae Windows (Windows.Media.Ocr). Todo en local.</summary>
    internal static class ScreenReader
    {
        private static Windows.Media.Ocr.OcrEngine engine;
        private static bool tried;
        private static readonly object engineLock = new object();
        public static string Language = "";

        private static T Wait<T>(Windows.Foundation.IAsyncOperation<T> operation)
        {
            Stopwatch watch = Stopwatch.StartNew();
            while (operation.Status == Windows.Foundation.AsyncStatus.Started)
            {
                if (watch.ElapsedMilliseconds > 20000) { operation.Cancel(); throw new TimeoutException("El lector de Windows no responde."); }
                Thread.Sleep(5);
            }
            if (operation.Status != Windows.Foundation.AsyncStatus.Completed) throw operation.ErrorCode ?? new InvalidOperationException("El lector de Windows se ha cancelado.");
            return operation.GetResults();
        }

        public static bool Available()
        {
            lock (engineLock)
            {
                if (!tried)
                {
                    tried = true;
                    try
                    {
                        engine = Windows.Media.Ocr.OcrEngine.TryCreateFromUserProfileLanguages();
                        if (engine != null) Language = engine.RecognizerLanguage.LanguageTag;
                    }
                    catch { engine = null; }
                }
                return engine != null;
            }
        }

        /// <summary>El texto de la imagen, línea a línea. Cadena vacía si no hay lector o falla.</summary>
        public static string Read(Bitmap bitmap)
        {
            if (!Available()) return "";
            Rectangle all = new Rectangle(0, 0, bitmap.Width, bitmap.Height);
            BitmapData data = bitmap.LockBits(all, ImageLockMode.ReadOnly, PixelFormat.Format32bppPArgb);
            byte[] pixels;
            try
            {
                pixels = new byte[Math.Abs(data.Stride) * data.Height];
                Marshal.Copy(data.Scan0, pixels, 0, pixels.Length);
            }
            finally { bitmap.UnlockBits(data); }
            Windows.Storage.Streams.IBuffer buffer = Windows.Security.Cryptography.CryptographicBuffer.CreateFromByteArray(pixels);
            using (Windows.Graphics.Imaging.SoftwareBitmap soft = Windows.Graphics.Imaging.SoftwareBitmap.CreateCopyFromBuffer(buffer,
                Windows.Graphics.Imaging.BitmapPixelFormat.Bgra8, bitmap.Width, bitmap.Height, Windows.Graphics.Imaging.BitmapAlphaMode.Premultiplied))
            {
                Windows.Media.Ocr.OcrResult result;
                lock (engineLock) result = Wait(engine.RecognizeAsync(soft));
                StringBuilder text = new StringBuilder();
                foreach (Windows.Media.Ocr.OcrLine line in result.Lines)
                {
                    string clean = Observer.Clean(line.Text, 400);
                    if (clean.Length < 2) continue;
                    if (text.Length + clean.Length > 6000) break;
                    if (text.Length > 0) text.Append('\n');
                    text.Append(clean);
                }
                return text.ToString();
            }
        }
    }

    internal sealed class RoutineSettings
    {
        public bool Active = false, Captures = true, Reader = true, Ai = true, AllScreens = true, PausedForever = false, AiWhilePlaying = true, AiNow = true;
        public int Interval = 60, Width = 1600, AiEvery = 10, CaptureDays = 14, LogDays = 0, AwayAfter = 180;
        public string Model = "gemma4:12b", LightModel = "gemma3:4b";
        public DateTime PausedUntil = DateTime.MinValue;
        public List<string> PrivateApps = new List<string>(new string[] { "keepass.exe", "keepassxc.exe", "1password.exe", "bitwarden.exe", "lastpass.exe", "credentialuibroker.exe", "consent.exe" });
        public List<string> PrivateTitles = new List<string>(new string[] { "InPrivate", "Incógnito", "Incognito", "Navegación privada", "Ventana privada", "Private Browsing",
            "KeePass", "1Password", "Bitwarden", "LastPass", "Contraseña", "Password", "Banca", "Banco", "Bank", "CaixaBank", "BBVA", "Santander", "Sabadell", "PayPal", "Revolut" });
        public List<string> Games = new List<string>();

        private static int Clamp(int value, int min, int max) { return value < min ? min : value > max ? max : value; }

        private static List<string> Tidy(List<string> items, bool lower)
        {
            List<string> clean = new List<string>();
            foreach (string item in items)
            {
                string value = Observer.Clean(item, 80);
                if (lower) value = value.ToLowerInvariant();
                if (value.Length >= 2 && !clean.Contains(value) && clean.Count < 200) clean.Add(value);
            }
            return clean;
        }

        /// <summary>Aplica solo lo que venga y sea válido; lo demás se queda como estaba.</summary>
        public void Apply(Dictionary<string, object> j)
        {
            if (j == null) return;
            Active = J.B(j, "activo", Active);
            Captures = J.B(j, "capturas", Captures);
            Reader = J.B(j, "lector", Reader);
            Ai = J.B(j, "ia", Ai);
            AllScreens = J.Has(j, "pantallas") ? J.S(j, "pantallas", "") == "todas" : AllScreens;
            Interval = Clamp(J.I(j, "intervalo", Interval), 20, 900);
            Width = Clamp(J.I(j, "ancho", Width), 800, 3840);
            AiEvery = Clamp(J.I(j, "iaCada", AiEvery), 2, 240);
            CaptureDays = Clamp(J.I(j, "diasCapturas", CaptureDays), 1, 365);
            LogDays = Clamp(J.I(j, "diasRegistro", LogDays), 0, 3650);
            AwayAfter = Clamp(J.I(j, "ausenteTras", AwayAfter), 60, 1800);
            string model = Observer.Clean(J.S(j, "modelo", Model), 80);
            if (Regex.IsMatch(model, "^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}\\z")) Model = model;
            AiWhilePlaying = J.B(j, "iaJugando", AiWhilePlaying);
            AiNow = J.B(j, "iaAlMomento", AiNow);
            string light = Observer.Clean(J.S(j, "modeloLigero", LightModel), 80);
            if (Regex.IsMatch(light, "^[A-Za-z0-9][A-Za-z0-9._:/-]{0,79}\\z")) LightModel = light;
            List<string> list = J.L(j, "privadoApps"); if (list != null) PrivateApps = Tidy(list, true);
            list = J.L(j, "privadoTitulos"); if (list != null) PrivateTitles = Tidy(list, false);
            list = J.L(j, "juegos"); if (list != null) Games = Tidy(list, true);
            if (J.Has(j, "pausaIndefinida")) PausedForever = J.B(j, "pausaIndefinida", false);
            if (J.Has(j, "pausaHasta"))
            {
                DateTime until;
                PausedUntil = DateTime.TryParse(J.S(j, "pausaHasta", ""), CultureInfo.InvariantCulture, DateTimeStyles.AssumeLocal, out until) ? until : DateTime.MinValue;
            }
        }

        public Dictionary<string, object> ToJson()
        {
            Dictionary<string, object> j = new Dictionary<string, object>();
            j["activo"] = Active; j["capturas"] = Captures; j["lector"] = Reader; j["ia"] = Ai;
            j["pantallas"] = AllScreens ? "todas" : "activa";
            j["intervalo"] = Interval; j["ancho"] = Width; j["iaCada"] = AiEvery; j["diasCapturas"] = CaptureDays; j["diasRegistro"] = LogDays; j["ausenteTras"] = AwayAfter;
            j["modelo"] = Model; j["iaJugando"] = AiWhilePlaying; j["modeloLigero"] = LightModel; j["iaAlMomento"] = AiNow;
            j["privadoApps"] = PrivateApps; j["privadoTitulos"] = PrivateTitles; j["juegos"] = Games;
            j["pausaIndefinida"] = PausedForever;
            j["pausaHasta"] = PausedUntil == DateTime.MinValue ? "" : PausedUntil.ToString("s");
            return j;
        }

        public static RoutineSettings Load(string file)
        {
            RoutineSettings settings = new RoutineSettings();
            try { if (File.Exists(file)) settings.Apply(J.Read(File.ReadAllText(file, Encoding.UTF8))); } catch { }
            return settings;
        }

        public void Save(string file) { File.WriteAllText(file, J.Write(ToJson()), new UTF8Encoding(false)); }
    }

    internal sealed class Segment
    {
        public string Day = "", Exe = "", Key = "", Title = "";
        public int A, B, State;
    }

    internal sealed class Shot
    {
        public string Day = "", Exe = "", Title = "", Text = "";
        public int T, Tries, Front;
        public List<Rectangle> Parts = new List<Rectangle>(); // con varias pantallas: dónde está cada una dentro de la imagen
    }

    internal sealed class VisibleWindow
    {
        public Rectangle Outer, Inner;
        public string Path = "", Title = "";
        public bool Opaque;
    }

    internal sealed class Observer : IDisposable
    {
        public const int Version = 1;
        private const string Ollama = "http://127.0.0.1:11434";
        // Modo ligero (mientras se juega): un servidor de Ollama aparte, sin tarjeta gráfica, 4 hilos y como mucho el 25 % del procesador.
        private const int LightThreads = 4, LightCpuPercent = 25;
        private static readonly string[] Browsers = { "chrome.exe", "msedge.exe", "firefox.exe", "brave.exe", "opera.exe", "vivaldi.exe", "arc.exe", "zen.exe", "librewolf.exe", "waterfox.exe", "thorium.exe", "chromium.exe" };
        private static readonly string[] BrowserNames = { "Google Chrome", "Microsoft Edge", "Mozilla Firefox", "Firefox", "Brave", "Opera GX", "Opera", "Vivaldi", "Arc", "Zen Browser", "LibreWolf", "Waterfox", "Thorium", "Chromium" };
        private static readonly string[] Separators = { " - ", " – ", " — ", " | ", " · " };
        private static readonly string[] GameFolders = { "\\steamapps\\common\\", "\\riot games\\league of legends\\", "\\riot games\\valorant\\", "\\epic games\\", "\\xboxgames\\", "\\gog galaxy\\games\\", "\\gog games\\", "\\ubisoft game launchers\\games\\", "\\ea games\\" };
        private static readonly string[] Categories = { "jugar", "ver", "navegar", "crear", "programar", "comunicar", "sistema", "otros" };
        private static readonly Regex DayPattern = new Regex("^\\d{4}-\\d{2}-\\d{2}\\z");
        private static readonly Regex MorePages = new Regex("( y \\d+ páginas? más| and \\d+ more pages?)$", RegexOptions.IgnoreCase);
        private static readonly CultureInfo Spanish = new CultureInfo("es-ES");

        private readonly string dir, runtimeFile, settingsFile;
        private readonly int port;
        private readonly Action<string> log;
        private readonly object gate = new object();
        private readonly Vault vault;
        private readonly List<Shot> pending = new List<Shot>();
        private RoutineSettings settings;
        private System.Threading.Timer timer;
        private TcpListener listener;
        private DateTime listenRetry = DateTime.MinValue;
        private string token = "";
        private Segment open;
        private DateTime lastTick = DateTime.MinValue, lastShot = DateTime.MinValue, lastStored = DateTime.MinValue, lastCheckpoint = DateTime.MinValue;
        private DateTime lastAi = DateTime.MinValue, lastPrune = DateTime.MinValue, lastSound = DateTime.MinValue, lastOllamaStart = DateTime.MinValue, usageAt = DateTime.MinValue, aiDone = DateTime.MinValue;
        private string lastShotExe = "", lastShotTitle = "", appsDay = "", aiState = "", aiError = "", lastProblem = "";
        private ulong[] lastHash;
        private int ticking, soundStreak, todayShots;
        private string todayShotsDay = "";
        private long usageBytes;
        private int usageDays;
        private long modelBytes, lightBytes;
        private Process lightServer;
        private IntPtr lightJob = IntPtr.Zero;
        private volatile bool lightReading;
        private volatile bool locked, capturing, reading, disposed;
        private volatile bool newShot, bigWarm, cooling;   // captura nueva por leer; el modelo grande sigue cargado; se está descargando
        private DateTime lastLight = DateTime.MinValue, lastTodaySummary = DateTime.MinValue, lastBigUse = DateTime.MinValue;
        /// <summary>Juegos vistos delante (nombre del .exe sin extensión) y cuándo, para no cargar el modelo grande con la partida abierta detrás.</summary>
        private readonly Dictionary<string, DateTime> gamesSeen = new Dictionary<string, DateTime>(StringComparer.OrdinalIgnoreCase);
        private const int GameBehindMinutes = 10;
        private int readToday;                             // capturas de hoy leídas desde el último resumen de hoy
        private Dictionary<string, object> apps = new Dictionary<string, object>();

        public Observer(string folder, string runtimeDir, int apiPort, Action<string> logger)
        {
            dir = folder; port = apiPort; log = logger;
            Directory.CreateDirectory(dir);
            Directory.CreateDirectory(Path.Combine(dir, "iconos"));
            runtimeFile = Path.Combine(runtimeDir, "rutina.json");
            settingsFile = Path.Combine(dir, "ajustes.json");
            vault = new Vault(Path.Combine(dir, "clave.dp"), log);
            settings = RoutineSettings.Load(settingsFile);
        }

        // ---------- estado, para la bandeja ----------
        public bool Active { get { lock (gate) return settings.Active; } }
        public bool IsPaused { get { lock (gate) return Paused(DateTime.Now); } }

        private bool Paused(DateTime now) { return settings.PausedForever || settings.PausedUntil > now; }

        /// <summary>minutos: 0 reanuda, -1 pausa hasta que el usuario diga, otro número pausa ese rato.</summary>
        public void Pause(int minutes)
        {
            lock (gate)
            {
                settings.PausedForever = minutes < 0;
                settings.PausedUntil = minutes > 0 ? DateTime.Now.AddMinutes(Math.Min(minutes, 1440)) : DateTime.MinValue;
                SaveSettings();
                if (minutes != 0) CloseOpen(DateTime.Now);
            }
            log(minutes == 0 ? "Observador reanudado" : minutes < 0 ? "Observador en pausa hasta nuevo aviso" : "Observador en pausa " + minutes + " min");
        }

        private void SaveSettings() { try { settings.Save(settingsFile); } catch (Exception e) { Problem("No se pudieron guardar los ajustes de la rutina: " + e.Message); } }

        private void Problem(string text)
        {
            if (text == lastProblem) return; // el mismo fallo no llena el registro
            lastProblem = text;
            log("Observador: " + text);
        }

        // ---------- arranque y cierre ----------
        public void Start()
        {
            RecoverCheckpoint();
            RebuildPending();
            using (RandomNumberGenerator random = RandomNumberGenerator.Create())
            {
                byte[] bytes = new byte[32];
                random.GetBytes(bytes);
                token = Convert.ToBase64String(bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_');
            }
            // Si el puerto está ocupado, el observador funciona igual y la API se reintenta cada 30 s (Step).
            if (!Listen()) listenRetry = DateTime.Now.AddSeconds(30);
            Microsoft.Win32.SystemEvents.SessionSwitch += OnSession;
            Microsoft.Win32.SystemEvents.PowerModeChanged += OnPower;
            timer = new System.Threading.Timer(Tick, null, 3000, 5000);
            log("Observador listo (" + (settings.Active ? "encendido" : "apagado") + ", puerto " + port + (listener == null ? " sin abrir todavía" : "") + ", lector de Windows " + (ScreenReader.Available() ? ScreenReader.Language : "no disponible") + ")");
        }

        private bool Listen()
        {
            TcpListener candidate = new TcpListener(IPAddress.Loopback, port);
            try
            {
                Native.NoInherit(candidate.Server.Handle); // antes de abrirlo: nada de lo que lance NEXUS-R debe quedárselo
                candidate.Start(16);
            }
            catch (Exception e)
            {
                try { candidate.Stop(); } catch { }
                Problem("la API local no ha podido abrir el puerto " + port + " (" + e.Message + "); se reintenta cada 30 s");
                return false;
            }
            listener = candidate;
            Thread server = new Thread(Serve);
            server.IsBackground = true; server.Name = "NEXUS-R rutina";
            server.Start();
            try
            {
                Dictionary<string, object> runtime = new Dictionary<string, object>();
                runtime["puerto"] = port; runtime["clave"] = token; runtime["pid"] = Process.GetCurrentProcess().Id;
                Directory.CreateDirectory(Path.GetDirectoryName(runtimeFile));
                File.WriteAllText(runtimeFile, J.Write(runtime), new UTF8Encoding(false));
            }
            catch (Exception e) { log("Observador: NEXUS no podrá leer la rutina (" + e.Message + ")"); }
            if (listenRetry != DateTime.MinValue) log("Observador: la API local ya escucha en el puerto " + port);
            return true;
        }

        public void Dispose()
        {
            if (disposed) return;
            disposed = true;
            try { Microsoft.Win32.SystemEvents.SessionSwitch -= OnSession; Microsoft.Win32.SystemEvents.PowerModeChanged -= OnPower; } catch { }
            try { if (timer != null) timer.Dispose(); } catch { }
            try { if (listener != null) listener.Stop(); } catch { }
            StopLight();
            lock (gate) CloseOpen(DateTime.Now);
            try { File.Delete(runtimeFile); } catch { }
            if (bigWarm)
            {
                // Al salir de NEXUS-R, el modelo no se queda en la gráfica (como mucho 3 s esperando a Ollama).
                try
                {
                    string model;
                    lock (gate) model = settings.Model;
                    Dictionary<string, object> unload = new Dictionary<string, object>();
                    unload["model"] = model; unload["keep_alive"] = 0;
                    int status;
                    if (LoadedVram(model) >= 0) Http("POST", Ollama + "/api/generate", J.Write(unload), 3000, out status);
                }
                catch { }
            }
        }

        private void OnSession(object sender, Microsoft.Win32.SessionSwitchEventArgs e)
        {
            if (e.Reason == Microsoft.Win32.SessionSwitchReason.SessionLock || e.Reason == Microsoft.Win32.SessionSwitchReason.ConsoleDisconnect || e.Reason == Microsoft.Win32.SessionSwitchReason.RemoteDisconnect) locked = true;
            else if (e.Reason == Microsoft.Win32.SessionSwitchReason.SessionUnlock || e.Reason == Microsoft.Win32.SessionSwitchReason.ConsoleConnect || e.Reason == Microsoft.Win32.SessionSwitchReason.RemoteConnect) locked = false;
        }

        private void OnPower(object sender, Microsoft.Win32.PowerModeChangedEventArgs e)
        {
            if (e.Mode == Microsoft.Win32.PowerModes.Suspend) { lock (gate) CloseOpen(DateTime.Now); }
        }

        // ---------- utilidades de texto ----------
        public static string Clean(string text, int max)
        {
            if (string.IsNullOrEmpty(text)) return "";
            StringBuilder clean = new StringBuilder(Math.Min(text.Length, max));
            bool space = false;
            foreach (char c in text)
            {
                if (c == '​' || c == '‎' || c == '‏' || c == '﻿') continue;
                if (char.IsControl(c) || char.IsWhiteSpace(c)) { space = clean.Length > 0; continue; }
                if (space) { clean.Append(' '); space = false; }
                clean.Append(c);
                if (clean.Length >= max) break;
            }
            return clean.ToString();
        }

        private static bool IsBrowserName(string part)
        {
            foreach (string name in BrowserNames) if (part.EndsWith(name, StringComparison.OrdinalIgnoreCase)) return true;
            return false;
        }

        /// <summary>El sitio de una pestaña, que casi siempre es lo último del título: «Vídeo - YouTube - Google Chrome».</summary>
        public static string Site(string title)
        {
            List<string> parts = new List<string>();
            foreach (string part in title.Split(Separators, StringSplitOptions.RemoveEmptyEntries))
            {
                string clean = MorePages.Replace(part.Trim(), "").Trim();
                if (clean != "") parts.Add(clean);
            }
            while (parts.Count > 0 && IsBrowserName(parts[parts.Count - 1])) parts.RemoveAt(parts.Count - 1);
            if (parts.Count < 2) return "";
            string site = parts[parts.Count - 1];
            return site.Length <= 40 ? site : "";
        }

        public static string KeyFor(string exe, string title)
        {
            if (Array.IndexOf(Browsers, exe) < 0) return exe;
            string site = Site(title);
            return site == "" ? exe : exe + "|" + site;
        }

        private bool IsPrivate(string exe, string title)
        {
            foreach (string app in settings.PrivateApps) if (exe == app) return true;
            foreach (string word in settings.PrivateTitles) if (title.IndexOf(word, StringComparison.OrdinalIgnoreCase) >= 0) return true;
            return false;
        }

        private bool IsGame(string exe, string path, int screen)
        {
            if (exe == "" || path == "") return false;
            if (screen == 3 || settings.Games.Contains(exe)) return true;
            string lower = path.ToLowerInvariant();
            if (lower.Contains("\\launcher\\")) return false;
            foreach (string folder in GameFolders) if (lower.Contains(folder)) return true;
            return false;
        }

        private static string SafeName(string name)
        {
            StringBuilder safe = new StringBuilder();
            foreach (char c in name) safe.Append(char.IsLetterOrDigit(c) || c == '.' || c == '-' || c == '_' || c == ' ' ? c : '_');
            string value = safe.ToString().Replace("..", "_").Trim();
            return value.Length > 80 ? value.Substring(0, 80) : value;
        }

        private static string Clock(int second) { return (second / 3600).ToString("00") + ":" + (second / 60 % 60).ToString("00"); }

        // ---------- disco ----------
        private string DayDir(string day) { return Path.Combine(dir, day); }

        private void AppendLine(string day, string file, Dictionary<string, object> record)
        {
            Directory.CreateDirectory(DayDir(day));
            File.AppendAllText(Path.Combine(DayDir(day), file), vault.SealLine(J.Write(record)) + "\n", Encoding.ASCII);
        }

        private List<Dictionary<string, object>> ReadLines(string day, string file)
        {
            List<Dictionary<string, object>> records = new List<Dictionary<string, object>>();
            string path = Path.Combine(DayDir(day), file);
            if (!File.Exists(path)) return records;
            foreach (string line in File.ReadAllLines(path, Encoding.ASCII))
            {
                if (line.Length < 8) continue;
                string text = vault.OpenLine(line);
                Dictionary<string, object> record = text == null ? null : J.Read(text);
                if (record != null) records.Add(record);
            }
            return records;
        }

        /// <summary>Reescribe un registro: lo que la función devuelva null se quita.</summary>
        private void RewriteLines(string day, string file, Func<Dictionary<string, object>, Dictionary<string, object>> map)
        {
            string path = Path.Combine(DayDir(day), file);
            if (!File.Exists(path)) return;
            StringBuilder kept = new StringBuilder();
            foreach (Dictionary<string, object> record in ReadLines(day, file))
            {
                Dictionary<string, object> mapped = map(record);
                if (mapped != null) kept.Append(vault.SealLine(J.Write(mapped))).Append('\n');
            }
            File.WriteAllText(path + ".nuevo", kept.ToString(), Encoding.ASCII);
            File.Delete(path);
            File.Move(path + ".nuevo", path);
        }

        private Dictionary<string, object> ReadSealed(string path)
        {
            try
            {
                if (!File.Exists(path)) return null;
                byte[] plain = vault.Open(File.ReadAllBytes(path));
                return plain == null ? null : J.Read(Encoding.UTF8.GetString(plain));
            }
            catch { return null; }
        }

        private void WriteSealed(string path, Dictionary<string, object> value)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllBytes(path, vault.Seal(Encoding.UTF8.GetBytes(J.Write(value))));
        }

        private List<string> Days()
        {
            List<string> days = new List<string>();
            try
            {
                foreach (string path in Directory.GetDirectories(dir))
                {
                    string name = Path.GetFileName(path);
                    if (DayPattern.IsMatch(name)) days.Add(name);
                }
            }
            catch { }
            days.Sort(StringComparer.Ordinal);
            return days;
        }

        private static Dictionary<string, object> SegmentRecord(Segment s)
        {
            Dictionary<string, object> r = new Dictionary<string, object>();
            r["a"] = s.A; r["b"] = s.B; r["e"] = s.Exe; r["k"] = s.Key; r["t"] = s.Title; r["s"] = s.State;
            return r;
        }

        private static Segment SegmentFrom(Dictionary<string, object> r, string day)
        {
            Segment s = new Segment();
            s.Day = day; s.A = J.I(r, "a", 0); s.B = J.I(r, "b", 0); s.Exe = J.S(r, "e", ""); s.Key = J.S(r, "k", s.Exe); s.Title = J.S(r, "t", ""); s.State = J.I(r, "s", 0);
            if (s.State < 0 || s.State > 2) s.State = 0;
            return s;
        }

        /// <summary>Guarda el tramo abierto como terminado. Siempre con el candado puesto.</summary>
        private void CloseOpen(DateTime at)
        {
            if (open == null) return;
            Segment s = open;
            open = null;
            if (at.ToString("yyyy-MM-dd") == s.Day) s.B = Math.Max(s.B, (int)at.TimeOfDay.TotalSeconds);
            try
            {
                if (s.B > s.A) AppendLine(s.Day, "tramos.log", SegmentRecord(s));
                File.Delete(Path.Combine(dir, "abierto.dat"));
            }
            catch (Exception e) { Problem("No se pudo guardar un tramo: " + e.Message); }
        }

        /// <summary>Si el programa se cerró de golpe, el tramo que estaba abierto quedó apuntado aquí.</summary>
        private void RecoverCheckpoint()
        {
            string file = Path.Combine(dir, "abierto.dat");
            Dictionary<string, object> saved = ReadSealed(file);
            try
            {
                if (saved != null && DayPattern.IsMatch(J.S(saved, "d", "")))
                {
                    Segment s = SegmentFrom(saved, J.S(saved, "d", ""));
                    if (s.B > s.A) AppendLine(s.Day, "tramos.log", SegmentRecord(s));
                }
                File.Delete(file);
            }
            catch { }
        }

        private void Checkpoint()
        {
            if (open == null) return;
            Dictionary<string, object> r = SegmentRecord(open);
            r["d"] = open.Day;
            try { WriteSealed(Path.Combine(dir, "abierto.dat"), r); } catch { }
        }

        private void LoadApps(string day)
        {
            if (appsDay == day) return;
            appsDay = day;
            apps = ReadSealed(Path.Combine(DayDir(day), "apps.dat")) ?? new Dictionary<string, object>();
        }

        /// <summary>Nombre legible y si es un juego, una vez por programa y día. Devuelve true si es nuevo.</summary>
        private bool RememberApp(string day, string exe, string path, bool game)
        {
            LoadApps(day);
            if (exe == "" || apps.ContainsKey(exe)) return false;
            string name = "";
            if (exe == "privado") name = "Privado";
            else if (path != "")
            {
                try
                {
                    FileVersionInfo info = FileVersionInfo.GetVersionInfo(path);
                    name = Clean(info.FileDescription, 60);
                    if (name == "") name = Clean(info.ProductName, 60);
                }
                catch { }
            }
            if (name == "") name = Path.GetFileNameWithoutExtension(exe);
            Dictionary<string, object> app = new Dictionary<string, object>();
            app["n"] = name; app["g"] = game;
            apps[exe] = app;
            try { WriteSealed(Path.Combine(DayDir(day), "apps.dat"), apps); } catch { }
            return true;
        }

        private void SaveIcon(string exe, string path)
        {
            try
            {
                string file = Path.Combine(dir, "iconos", SafeName(exe) + ".png");
                if (path == "" || File.Exists(file)) return;
                using (Icon icon = Icon.ExtractAssociatedIcon(path))
                using (Bitmap bitmap = icon.ToBitmap())
                    bitmap.Save(file, ImageFormat.Png);
            }
            catch { }
        }

        // ---------- el pulso: cada 5 segundos ----------
        private void Tick(object state)
        {
            if (disposed || Interlocked.Exchange(ref ticking, 1) == 1) return;
            try { Step(DateTime.Now); }
            catch (Exception e) { Problem(e.Message); }
            finally { Interlocked.Exchange(ref ticking, 0); }
        }

        private void Step(DateTime now)
        {
            if (listener == null && now >= listenRetry && !Listen()) listenRetry = now.AddSeconds(30);
            bool watching;
            lock (gate)
            {
                if (settings.PausedUntil != DateTime.MinValue && settings.PausedUntil <= now) { settings.PausedUntil = DateTime.MinValue; SaveSettings(); }
                watching = settings.Active && !Paused(now);
                if (!watching) { CloseOpen(lastTick == DateTime.MinValue ? now : lastTick); lastTick = now; }
            }
            if (!watching) { Upkeep(now); return; }

            IntPtr window; string path, title;
            Native.Foreground(out window, out path, out title);
            string exe = path == "" ? "" : Path.GetFileName(path).ToLowerInvariant();
            title = Clean(title, 300);
            int idle = Native.IdleSeconds(), screen = Native.ScreenState();
            if (idle >= 20)
            {
                // Un aviso suelto no cuenta: tiene que sonar en dos pulsos seguidos.
                soundStreak = Native.AudioPeak() > 0.002f ? soundStreak + 1 : 0;
                if (soundStreak >= 2) lastSound = now;
            }
            else soundStreak = 0;

            int presence;
            string day = now.ToString("yyyy-MM-dd");
            int second = (int)now.TimeOfDay.TotalSeconds;
            bool hidden, game, fresh = false, due = false;
            string key;
            lock (gate)
            {
                if (locked || exe == "lockapp.exe" || exe == "logonui.exe") presence = 2;
                else if (idle < settings.AwayAfter) presence = 0;
                else if ((now - lastSound).TotalSeconds < 90) presence = 1;            // viendo o escuchando (o jugando con mando)
                else if ((screen == 2 || screen == 3) && idle < 900) presence = 1;     // a pantalla completa y en silencio
                else presence = 2;

                game = presence != 2 && IsGame(exe, path, screen);
                if (game && exe != "") gamesSeen[Path.GetFileNameWithoutExtension(exe)] = now;
                hidden = presence != 2 && IsPrivate(exe, title);
                if (presence == 2) { exe = ""; title = ""; path = ""; }
                else if (hidden) { exe = "privado"; title = ""; path = ""; }
                else if (exe == "" && open != null && open.State != 2) { exe = open.Exe; title = open.Title; } // un instante sin ventana delante
                key = KeyFor(exe, title);

                double gap = lastTick == DateTime.MinValue ? 0 : (now - lastTick).TotalSeconds;
                if (open != null && gap > 30)
                {
                    // El PC ha estado dormido o colgado: el tramo se cierra donde se quedó.
                    CloseOpen(lastTick.AddSeconds(5));
                }
                else if (open != null && open.Day != day)
                {
                    // Medianoche: el tramo acaba a las 24:00 y sigue en el día nuevo.
                    Segment previous = open;
                    previous.B = 86400;
                    open = null;
                    try { AppendLine(previous.Day, "tramos.log", SegmentRecord(previous)); } catch (Exception e) { Problem(e.Message); }
                    open = new Segment();
                    open.Day = day; open.A = 0; open.B = second; open.Exe = previous.Exe; open.Key = previous.Key; open.Title = previous.Title; open.State = previous.State;
                }
                // Un título que cambia sin parar (un reloj, un reproductor) no llena el registro: dentro de los
                // primeros 20 s el tramo se queda con el título nuevo en vez de abrir otro.
                if (open != null && open.Exe == exe && open.State == presence && (open.Title == title || (open.Key == key && second - open.A < 20)))
                {
                    open.B = second;
                    open.Title = title;
                }
                else
                {
                    if (open != null)
                    {
                        Segment previous = open;
                        previous.B = second;
                        open = null;
                        try { if (previous.B > previous.A) AppendLine(previous.Day, "tramos.log", SegmentRecord(previous)); } catch (Exception e) { Problem(e.Message); }
                    }
                    open = new Segment();
                    open.Day = day; open.A = second; open.B = second; open.Exe = exe; open.Key = key; open.Title = title; open.State = presence;
                }
                lastTick = now;
                if (presence != 2) fresh = RememberApp(day, exe, path, game);
                if ((now - lastCheckpoint).TotalSeconds >= 60) { lastCheckpoint = now; Checkpoint(); }

                // La ventana de NEXUS no se captura: enseña la propia rutina y serían capturas de capturas.
                if (settings.Captures && presence != 2 && !hidden && !locked && !capturing && exe != "" && exe != "nexus-r.exe")
                {
                    double since = (now - lastShot).TotalSeconds;
                    int interval = game ? Math.Max(settings.Interval * 5, 300) : settings.Interval;
                    due = since >= interval || (exe != lastShotExe && since >= 20 && second - open.A >= 5);
                }
            }
            if (fresh) SaveIcon(exe, path);
            if (game && bigWarm) CoolDown("hay un juego delante"); // empieza una partida: la gráfica, para el juego, ya
            if (due)
            {
                capturing = true;
                lastShot = now;
                string shotExe = exe, shotTitle = title;
                IntPtr shotWindow = window;
                Task.Run(delegate { Capture(shotWindow, shotExe, shotTitle, now); });
            }
            Upkeep(now);
        }

        private void Upkeep(DateTime now)
        {
            if ((now - lastPrune).TotalHours >= 6) { lastPrune = now; Task.Run(delegate { Prune(); }); }
            bool wanted, warmWanted;
            lock (gate)
            {
                // Al momento: en cuanto hay una captura nueva. Si no (o para lo que se quedó sin leer), cada «iaCada» minutos.
                wanted = settings.Active && settings.Ai && ((now - lastAi).TotalMinutes >= settings.AiEvery || (settings.AiNow && newShot && !Paused(now)));
                warmWanted = settings.Active && settings.Ai && settings.AiNow && !Paused(now);
            }
            // El modelo grande no se queda en la gráfica si la IA ya no lee al momento, en pausa o con batería.
            if (bigWarm && !reading)
            {
                if (!warmWanted) CoolDown("en pausa, apagada o leyendo por tandas");
                else if (SystemInformation.PowerStatus.PowerLineStatus == PowerLineStatus.Offline) CoolDown("con batería");
            }
            if (wanted && !reading) StartReading(false, null, false);
        }

        // ---------- capturas ----------
        private static ulong[] Fingerprint(Bitmap full)
        {
            // 16×16 en grises, un bit por celda (más clara o más oscura que la media): basta para saber si la pantalla ha cambiado.
            ulong[] bits = new ulong[4];
            using (Bitmap small = new Bitmap(16, 16, PixelFormat.Format24bppRgb))
            {
                using (Graphics g = Graphics.FromImage(small)) { g.InterpolationMode = InterpolationMode.HighQualityBilinear; g.DrawImage(full, 0, 0, 16, 16); }
                int[] grey = new int[256];
                long total = 0;
                for (int y = 0; y < 16; y++)
                    for (int x = 0; x < 16; x++) { Color c = small.GetPixel(x, y); grey[y * 16 + x] = c.R * 3 + c.G * 6 + c.B; total += grey[y * 16 + x]; }
                long mean = total / 256;
                for (int i = 0; i < 256; i++) if (grey[i] > mean) bits[i / 64] |= 1UL << (i % 64);
            }
            return bits;
        }

        private static int Distance(ulong[] a, ulong[] b)
        {
            if (a == null || b == null) return 256;
            int count = 0;
            for (int i = 0; i < 4; i++) { ulong x = a[i] ^ b[i]; while (x != 0) { count++; x &= x - 1; } }
            return count;
        }

        private static byte[] Jpeg(Bitmap full, int maxWidth)
        {
            int width = Math.Min(full.Width, maxWidth), height = (int)Math.Round(full.Height * (width / (double)full.Width));
            using (Bitmap scaled = new Bitmap(width, height, PixelFormat.Format24bppRgb))
            {
                using (Graphics g = Graphics.FromImage(scaled))
                {
                    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
                    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
                    g.DrawImage(full, new Rectangle(0, 0, width, height));
                }
                ImageCodecInfo codec = ImageCodecInfo.GetImageEncoders().First(c => c.FormatID == ImageFormat.Jpeg.Guid);
                using (EncoderParameters parameters = new EncoderParameters(1))
                using (MemoryStream memory = new MemoryStream())
                {
                    parameters.Param[0] = new EncoderParameter(System.Drawing.Imaging.Encoder.Quality, 72L);
                    scaled.Save(memory, codec, parameters);
                    return memory.ToArray();
                }
            }
        }

        private static byte[] Thumbnail(byte[] jpeg, int width) { return Thumbnail(jpeg, width, false); }

        /// <summary>perScreen: una imagen de varias pantallas puestas de lado (más ancha que 16:9) se reduce a «width» por pantalla.</summary>
        private static byte[] Thumbnail(byte[] jpeg, int width, bool perScreen)
        {
            try
            {
                using (MemoryStream input = new MemoryStream(jpeg))
                using (Bitmap full = new Bitmap(input))
                {
                    if (perScreen) width *= Math.Max(1, Math.Min(4, (int)Math.Round(full.Width / (double)Math.Max(1, full.Height) / (16.0 / 9.0))));
                    return full.Width <= width ? jpeg : Jpeg(full, width);
                }
            }
            catch { return jpeg; }
        }

        /// <summary>
        /// Lo que hay que tapar en la captura: las ventanas privadas (las mismas reglas que la de delante) y la de NEXUS-R,
        /// estén en la pantalla que estén. Solo su parte visible: lo que tiene encima una ventana opaca se ve normal.
        /// </summary>
        private Region SensitiveRegion()
        {
            Region hide = new Region();
            hide.MakeEmpty();
            using (Region covered = new Region())
            {
                covered.MakeEmpty();
                foreach (VisibleWindow w in Native.VisibleWindows())
                {
                    string exe = w.Path == "" ? "" : Path.GetFileName(w.Path).ToLowerInvariant();
                    bool secret;
                    lock (gate) secret = exe == "nexus-r.exe" || IsPrivate(exe, Clean(w.Title, 300));
                    if (secret) using (Region part = new Region(w.Outer)) { part.Exclude(covered); hide.Union(part); }
                    if (w.Opaque) covered.Union(w.Inner);
                }
            }
            return hide;
        }

        /// <summary>Con varias pantallas, cada una por separado y a tamaño completo: la imagen guarda todas, una al lado de otra, como están en la mesa.</summary>
        private void Capture(IntPtr window, string exe, string title, DateTime at)
        {
            try
            {
                bool allScreens, reader; int width;
                lock (gate) { allScreens = settings.AllScreens; reader = settings.Reader; width = settings.Width; }
                Screen front = Screen.FromHandle(window);
                Rectangle area = allScreens ? SystemInformation.VirtualScreen : front.Bounds;
                List<Rectangle> parts = new List<Rectangle>();
                foreach (Screen screen in allScreens ? Screen.AllScreens : new Screen[] { front })
                {
                    Rectangle part = Rectangle.Intersect(screen.Bounds, area);
                    if (part.Width > 0 && part.Height > 0) parts.Add(new Rectangle(part.X - area.X, part.Y - area.Y, part.Width, part.Height));
                }
                parts = parts.OrderBy(p => p.X).ThenBy(p => p.Y).ToList();
                Rectangle frontPart = new Rectangle(front.Bounds.X - area.X, front.Bounds.Y - area.Y, front.Bounds.Width, front.Bounds.Height);
                int frontIndex = Math.Max(0, parts.FindIndex(p => p.IntersectsWith(frontPart)));
                using (Bitmap full = new Bitmap(area.Width, area.Height, PixelFormat.Format32bppPArgb))
                {
                    // Lo privado se mira antes y después de copiar la pantalla, por si una ventana se mueve justo entonces.
                    using (Region hide = SensitiveRegion())
                    {
                        using (Graphics g = Graphics.FromImage(full)) g.CopyFromScreen(area.Location, Point.Empty, area.Size);
                        using (Region after = SensitiveRegion()) hide.Union(after);
                        hide.Translate(-area.X, -area.Y);
                        using (Graphics g = Graphics.FromImage(full)) g.FillRegion(Brushes.Black, hide);
                    }
                    ulong[] hash = Fingerprint(full);
                    // Si la pantalla sigue igual que en la última captura, no se guarda otra (como mucho, una cada 5 minutos).
                    if (exe == lastShotExe && title == lastShotTitle && Distance(hash, lastHash) <= 4 && (at - lastStored).TotalSeconds < 300) return;
                    string text = "";
                    if (reader)
                    {
                        // El lector, pantalla por pantalla y la de delante primero.
                        try
                        {
                            List<string> pieces = new List<string>();
                            foreach (int index in FrontFirst(parts.Count, frontIndex))
                            {
                                string read;
                                using (Bitmap screen = full.Clone(parts[index], PixelFormat.Format32bppPArgb)) read = ScreenReader.Read(screen);
                                if (parts.Count > 1 && read != "") read = (index == frontIndex ? "[Pantalla de delante]\n" : "[Otra pantalla]\n") + read;
                                if (read != "") pieces.Add(read);
                            }
                            text = string.Join("\n\n", pieces.ToArray());
                        }
                        catch (Exception e) { Problem("El lector de Windows ha fallado: " + e.Message); }
                    }
                    // Cada pantalla, hasta «ancho» px: con dos, la imagen mide el doble.
                    double scale = Math.Min(1.0, width / (double)Math.Max(1, parts.Count == 0 ? area.Width : parts.Max(p => p.Width)));
                    int imageWidth = Math.Max(1, Math.Min(area.Width, (int)Math.Round(area.Width * scale)));
                    byte[] jpeg = Jpeg(full, imageWidth);
                    string day = at.ToString("yyyy-MM-dd");
                    int second = (int)at.TimeOfDay.TotalSeconds;
                    Dictionary<string, object> record = new Dictionary<string, object>();
                    record["t"] = second; record["e"] = exe; record["k"] = KeyFor(exe, title); record["ti"] = title; record["tx"] = text;
                    List<Rectangle> stored = new List<Rectangle>();
                    if (parts.Count > 1)
                    {
                        double ratio = imageWidth / (double)area.Width;
                        foreach (Rectangle p in parts) stored.Add(Rectangle.FromLTRB((int)Math.Round(p.Left * ratio), (int)Math.Round(p.Top * ratio), (int)Math.Round(p.Right * ratio), (int)Math.Round(p.Bottom * ratio)));
                        record["sc"] = PartsText(stored); record["f"] = frontIndex;
                        record["iw"] = imageWidth; record["ih"] = (int)Math.Round(area.Height * ratio);
                    }
                    lock (gate)
                    {
                        // Si entretanto se ha pausado, apagado o esa ventana ha pasado a ser privada, no se guarda.
                        if (disposed || !settings.Active || Paused(DateTime.Now) || !settings.Captures || IsPrivate(exe, title)) return;
                        bool newDay = !Directory.Exists(DayDir(day));
                        Directory.CreateDirectory(DayDir(day));
                        byte[] sealedShot = vault.Seal(jpeg);
                        File.WriteAllBytes(Path.Combine(DayDir(day), second.ToString("00000") + ".cap"), sealedShot);
                        AppendLine(day, "capturas.log", record);
                        usageBytes += sealedShot.Length; // el recuento completo se rehace cada 5 minutos
                        if (newDay) usageDays++;
                        Shot shot = new Shot();
                        shot.Day = day; shot.T = second; shot.Exe = exe; shot.Title = title; shot.Text = text; shot.Parts = stored; shot.Front = parts.Count > 1 ? frontIndex : 0;
                        pending.Add(shot);
                        if (pending.Count > 600) pending.RemoveAt(0);
                        newShot = true; // con la IA al momento, se lee ya
                        if (todayShotsDay != day) { todayShotsDay = day; todayShots = 0; }
                        todayShots++;
                    }
                    lastHash = hash; lastShotExe = exe; lastShotTitle = title; lastStored = at;
                }
            }
            catch (Exception e) { Problem("No se pudo capturar la pantalla: " + e.Message); }
            finally { capturing = false; }
        }

        private static IEnumerable<int> FrontFirst(int count, int front)
        {
            if (front >= 0 && front < count) yield return front;
            for (int i = 0; i < count; i++) if (i != front) yield return i;
        }

        private static string PartsText(List<Rectangle> parts)
        {
            return string.Join(";", parts.Select(p => p.X + "," + p.Y + "," + p.Width + "," + p.Height).ToArray());
        }

        private static List<Rectangle> ParseParts(string text)
        {
            List<Rectangle> parts = new List<Rectangle>();
            foreach (string piece in (text ?? "").Split(';'))
            {
                string[] n = piece.Split(',');
                int x, y, w, h;
                if (n.Length == 4 && int.TryParse(n[0], out x) && int.TryParse(n[1], out y) && int.TryParse(n[2], out w) && int.TryParse(n[3], out h) && x >= 0 && y >= 0 && w > 0 && h > 0)
                    parts.Add(new Rectangle(x, y, w, h));
            }
            return parts.Count > 1 ? parts : new List<Rectangle>();
        }

        /// <summary>Las capturas de ayer y de hoy que la IA todavía no ha leído.</summary>
        private void RebuildPending()
        {
            DateTime now = DateTime.Now;
            foreach (string day in new string[] { now.AddDays(-1).ToString("yyyy-MM-dd"), now.ToString("yyyy-MM-dd") })
            {
                try
                {
                    HashSet<int> read = new HashSet<int>();
                    foreach (Dictionary<string, object> r in ReadLines(day, "ia.log")) read.Add(J.I(r, "t", -1));
                    List<Dictionary<string, object>> shots = ReadLines(day, "capturas.log");
                    if (day == now.ToString("yyyy-MM-dd")) { todayShotsDay = day; todayShots = shots.Count; }
                    foreach (Dictionary<string, object> r in shots)
                    {
                        int t = J.I(r, "t", -1);
                        if (t < 0 || read.Contains(t) || !File.Exists(Path.Combine(DayDir(day), t.ToString("00000") + ".cap"))) continue;
                        Shot shot = new Shot();
                        shot.Day = day; shot.T = t; shot.Exe = J.S(r, "e", ""); shot.Title = J.S(r, "ti", ""); shot.Text = J.S(r, "tx", "");
                        shot.Parts = ParseParts(J.S(r, "sc", "")); shot.Front = J.I(r, "f", 0);
                        pending.Add(shot);
                    }
                }
                catch { }
            }
        }

        // ---------- limpieza ----------
        private void Prune()
        {
            try
            {
                int captureDays, logDays;
                lock (gate) { captureDays = settings.CaptureDays; logDays = settings.LogDays; }
                string captureLimit = DateTime.Now.AddDays(-captureDays).ToString("yyyy-MM-dd");
                string logLimit = logDays > 0 ? DateTime.Now.AddDays(-logDays).ToString("yyyy-MM-dd") : "";
                foreach (string day in Days())
                {
                    if (logLimit != "" && string.CompareOrdinal(day, logLimit) < 0)
                    {
                        lock (gate) Directory.Delete(DayDir(day), true);
                        continue;
                    }
                    if (string.CompareOrdinal(day, captureLimit) >= 0) continue;
                    lock (gate)
                    {
                        // Caducan las imágenes y el texto leído en ellas; quedan los tramos y lo que la IA escribió.
                        foreach (string file in Directory.GetFiles(DayDir(day), "*.cap")) File.Delete(file);
                        File.Delete(Path.Combine(DayDir(day), "capturas.log"));
                        pending.RemoveAll(s => s.Day == day);
                    }
                }
                usageAt = DateTime.MinValue;
            }
            catch (Exception e) { Problem("No se pudo limpiar lo caducado: " + e.Message); }
        }

        /// <summary>Olvida todo lo ocurrido desde un momento (por ejemplo, los últimos 15 minutos).</summary>
        private void Forget(DateTime from)
        {
            DateTime now = DateTime.Now;
            lock (gate)
            {
                open = null;
                try { File.Delete(Path.Combine(dir, "abierto.dat")); } catch { }
                for (DateTime date = from.Date; date <= now.Date; date = date.AddDays(1))
                {
                    string day = date.ToString("yyyy-MM-dd");
                    if (!Directory.Exists(DayDir(day))) continue;
                    int cut = date == from.Date ? (int)from.TimeOfDay.TotalSeconds : 0;
                    RewriteLines(day, "tramos.log", delegate(Dictionary<string, object> r)
                    {
                        if (J.I(r, "a", 0) >= cut) return null;
                        if (J.I(r, "b", 0) > cut) r["b"] = cut;
                        return r;
                    });
                    Func<Dictionary<string, object>, Dictionary<string, object>> before = delegate(Dictionary<string, object> r) { return J.I(r, "t", 0) >= cut ? null : r; };
                    RewriteLines(day, "capturas.log", before);
                    RewriteLines(day, "ia.log", before);
                    foreach (string file in Directory.GetFiles(DayDir(day), "*.cap"))
                    {
                        int t;
                        if (int.TryParse(Path.GetFileNameWithoutExtension(file), out t) && t >= cut) File.Delete(file);
                    }
                    File.Delete(Path.Combine(DayDir(day), "digest.dat"));
                    File.Delete(Path.Combine(DayDir(day), "dia.dat"));
                    pending.RemoveAll(s => s.Day == day && s.T >= cut);
                }
                todayShotsDay = "";
                lastHash = null;
                usageAt = DateTime.MinValue;
            }
        }

        private void ForgetDay(string day)
        {
            lock (gate)
            {
                if (open != null && open.Day == day) open = null;
                if (Directory.Exists(DayDir(day))) Directory.Delete(DayDir(day), true);
                pending.RemoveAll(s => s.Day == day);
                if (appsDay == day) appsDay = "";
                if (todayShotsDay == day) todayShots = 0;
                usageAt = DateTime.MinValue;
            }
        }

        private void ForgetAll()
        {
            lock (gate)
            {
                open = null;
                foreach (string day in Days()) Directory.Delete(DayDir(day), true);
                try { File.Delete(Path.Combine(dir, "abierto.dat")); } catch { }
                pending.Clear();
                appsDay = ""; todayShots = 0; lastHash = null;
                usageAt = DateTime.MinValue;
            }
            log("Observador: el usuario ha borrado toda la rutina");
        }

        // ---------- lo que se enseña ----------
        private List<Segment> Segments(string day)
        {
            List<Segment> segments = new List<Segment>();
            foreach (Dictionary<string, object> r in ReadLines(day, "tramos.log")) segments.Add(SegmentFrom(r, day));
            if (open != null && open.Day == day && open.B > open.A)
            {
                Segment live = new Segment();
                live.Day = day; live.A = open.A; live.B = open.B; live.Exe = open.Exe; live.Key = open.Key; live.Title = open.Title; live.State = open.State;
                segments.Add(live);
            }
            return segments;
        }

        private static void Add(Dictionary<string, int> totals, string key, int value)
        {
            int current;
            totals[key] = totals.TryGetValue(key, out current) ? current + value : value;
        }

        private const int MorningStart = 5 * 3600;

        /// <summary>Un día en pequeño, para ver la rutina de semanas sin leerlo todo: tiempo por hora y por programa.</summary>
        private Dictionary<string, object> Digest(string day)
        {
            bool today = day == DateTime.Now.ToString("yyyy-MM-dd");
            string cache = Path.Combine(DayDir(day), "digest.dat");
            if (!today)
            {
                Dictionary<string, object> saved = ReadSealed(cache);
                if (saved != null && J.I(saved, "v", 0) == Version) return saved;
            }
            int[] states = new int[3];
            int first = -1, last = -1, start = -1, night = -1;
            Dictionary<string, int> perHour = new Dictionary<string, int>(), perTitle = new Dictionary<string, int>();
            foreach (Segment s in Segments(day))
            {
                int length = s.B - s.A;
                if (length <= 0) continue;
                states[s.State] += length;
                if (s.State == 2) continue;
                if (first < 0 || s.A < first) first = s.A;
                if (s.B > last) last = s.B;
                // Lo de antes de las 5 de la mañana es el final de la noche anterior, no el principio del día.
                if (s.B > MorningStart && (start < 0 || Math.Max(s.A, MorningStart) < start)) start = Math.Max(s.A, MorningStart);
                if (s.A < MorningStart && Math.Min(s.B, MorningStart) > night) night = Math.Min(s.B, MorningStart);
                for (int hour = s.A / 3600; hour <= (s.B - 1) / 3600 && hour < 24; hour++)
                    Add(perHour, hour + "\n" + s.Key, Math.Min(s.B, (hour + 1) * 3600) - Math.Max(s.A, hour * 3600));
                if (s.Title != "") Add(perTitle, s.Key + "\n" + s.Title, length);
            }
            List<object> hours = new List<object>();
            foreach (KeyValuePair<string, int> pair in perHour)
            {
                if (pair.Value < 15) continue;
                int split = pair.Key.IndexOf('\n');
                hours.Add(new object[] { int.Parse(pair.Key.Substring(0, split)), pair.Key.Substring(split + 1), pair.Value });
            }
            List<object> titles = new List<object>();
            foreach (KeyValuePair<string, int> pair in perTitle.OrderByDescending(p => p.Value).Take(25))
            {
                int split = pair.Key.IndexOf('\n');
                titles.Add(new object[] { pair.Key.Substring(0, split), pair.Key.Substring(split + 1), pair.Value });
            }
            Dictionary<string, object> digest = new Dictionary<string, object>();
            digest["v"] = Version; digest["dia"] = day; digest["estados"] = states; digest["primero"] = first; digest["ultimo"] = last;
            digest["inicio"] = start; digest["madrugada"] = night;
            digest["horas"] = hours; digest["titulos"] = titles;
            digest["apps"] = ReadSealed(Path.Combine(DayDir(day), "apps.dat")) ?? new Dictionary<string, object>();
            Dictionary<string, object> summary = ReadSealed(Path.Combine(DayDir(day), "dia.dat"));
            digest["titular"] = J.S(summary, "titular", "");
            if (!today && states[0] + states[1] + states[2] > 0) { try { WriteSealed(cache, digest); } catch { } }
            return digest;
        }

        private Dictionary<string, object> DayView(string day)
        {
            List<string> keys = new List<string>(), titles = new List<string>();
            Dictionary<string, int> keyIndex = new Dictionary<string, int>(), titleIndex = new Dictionary<string, int>();
            List<object> rows = new List<object>();
            foreach (Segment s in Segments(day))
            {
                if (s.B <= s.A) continue;
                int k, t;
                if (!keyIndex.TryGetValue(s.Key, out k)) { k = keys.Count; keys.Add(s.Key); keyIndex[s.Key] = k; }
                if (!titleIndex.TryGetValue(s.Title, out t)) { t = titles.Count; titles.Add(s.Title); titleIndex[s.Title] = t; }
                rows.Add(new int[] { s.A, s.B, k, t, s.State });
            }
            Dictionary<int, Dictionary<string, object>> seen = new Dictionary<int, Dictionary<string, object>>();
            foreach (Dictionary<string, object> r in ReadLines(day, "ia.log")) seen[J.I(r, "t", -1)] = r;
            List<object> shots = new List<object>();
            HashSet<int> listed = new HashSet<int>();
            foreach (Dictionary<string, object> r in ReadLines(day, "capturas.log"))
            {
                int t = J.I(r, "t", -1);
                if (t < 0 || !listed.Add(t)) continue;
                Dictionary<string, object> shot = new Dictionary<string, object>();
                string text = J.S(r, "tx", "");
                shot["t"] = t; shot["k"] = J.S(r, "k", J.S(r, "e", "")); shot["ti"] = J.S(r, "ti", "");
                shot["tx"] = Clean(text, 220); shot["largo"] = text.Length;
                shot["img"] = File.Exists(Path.Combine(DayDir(day), t.ToString("00000") + ".cap"));
                List<Rectangle> parts = ParseParts(J.S(r, "sc", ""));
                if (parts.Count > 1)
                {
                    // En fracciones de la imagen, para recortar cada pantalla en la página.
                    double iw = Math.Max(1, J.I(r, "iw", parts.Max(p => p.Right))), ih = Math.Max(1, J.I(r, "ih", parts.Max(p => p.Bottom)));
                    List<object> screens = new List<object>();
                    foreach (Rectangle p in parts) screens.Add(new double[] { Math.Round(p.X / iw, 4), Math.Round(p.Y / ih, 4), Math.Round(p.Width / iw, 4), Math.Round(p.Height / ih, 4) });
                    shot["sc"] = screens; shot["f"] = Math.Max(0, Math.Min(parts.Count - 1, J.I(r, "f", 0))); shot["ar"] = Math.Round(iw / ih, 4);
                }
                Dictionary<string, object> ai;
                if (seen.TryGetValue(t, out ai)) { shot["a"] = J.S(ai, "a", ""); shot["c"] = J.S(ai, "c", "otros"); shot["d"] = J.S(ai, "d", ""); if (J.I(ai, "l", 0) == 1) shot["l"] = true; }
                shots.Add(shot);
            }
            // Las capturas ya caducadas dejan lo que la IA escribió de ellas.
            foreach (KeyValuePair<int, Dictionary<string, object>> pair in seen.OrderBy(p => p.Key))
            {
                if (pair.Key < 0 || listed.Contains(pair.Key)) continue;
                Dictionary<string, object> shot = new Dictionary<string, object>();
                shot["t"] = pair.Key; shot["k"] = J.S(pair.Value, "k", ""); shot["ti"] = ""; shot["tx"] = ""; shot["largo"] = 0; shot["img"] = false;
                shot["a"] = J.S(pair.Value, "a", ""); shot["c"] = J.S(pair.Value, "c", "otros"); shot["d"] = J.S(pair.Value, "d", "");
                if (J.I(pair.Value, "l", 0) == 1) shot["l"] = true;
                shots.Add(shot);
            }
            Dictionary<string, object> view = new Dictionary<string, object>();
            view["dia"] = day; view["claves"] = keys; view["titulos"] = titles; view["tramos"] = rows; view["capturas"] = shots;
            view["apps"] = ReadSealed(Path.Combine(DayDir(day), "apps.dat")) ?? new Dictionary<string, object>();
            Dictionary<string, object> summary = ReadSealed(Path.Combine(DayDir(day), "dia.dat"));
            if (summary != null) view["resumen"] = summary;
            return view;
        }

        private Dictionary<string, object> Status()
        {
            DateTime now = DateTime.Now;
            Dictionary<string, object> status = new Dictionary<string, object>();
            lock (gate)
            {
                if ((now - usageAt).TotalMinutes >= 5)
                {
                    usageAt = now; usageBytes = 0;
                    List<string> days = Days();
                    usageDays = days.Count;
                    foreach (string day in days)
                        try { foreach (string file in Directory.GetFiles(DayDir(day))) usageBytes += new FileInfo(file).Length; } catch { }
                }
                string today = now.ToString("yyyy-MM-dd");
                status["version"] = Version; status["programa"] = "NEXUS-R";
                status["activo"] = settings.Active; status["pausado"] = Paused(now);
                status["ajustes"] = settings.ToJson();
                if (open != null && settings.Active && !Paused(now))
                {
                    LoadApps(open.Day);
                    Dictionary<string, object> current = new Dictionary<string, object>();
                    current["k"] = open.Key; current["titulo"] = open.Title; current["estado"] = open.State; current["desde"] = open.A;
                    current["nombre"] = J.S(J.D(apps, open.Exe), "n", open.Exe);
                    status["ahora"] = current;
                }
                Dictionary<string, object> day0 = new Dictionary<string, object>();
                day0["dia"] = today; day0["capturas"] = todayShotsDay == today ? todayShots : 0;
                status["hoy"] = day0;
                Dictionary<string, object> reader = new Dictionary<string, object>();
                reader["disponible"] = ScreenReader.Available(); reader["idioma"] = ScreenReader.Language;
                status["lector"] = reader;
                Dictionary<string, object> ai = new Dictionary<string, object>();
                ai["estado"] = !settings.Ai ? "apagada" : reading ? (lightReading ? "leyendo-ligero" : "leyendo") : aiState == "" ? "sin-probar" : aiState;
                Dictionary<string, object> light = new Dictionary<string, object>();
                light["activo"] = settings.AiWhilePlaying; light["modelo"] = settings.LightModel; light["hilos"] = LightThreads; light["procesador"] = LightCpuPercent;
                ai["ligero"] = light;
                ai["modelo"] = settings.Model; ai["pendientes"] = pending.Count; ai["error"] = aiError;
                ai["cargada"] = bigWarm; // el modelo grande sigue en la gráfica, listo para la siguiente captura
                ai["ultima"] = aiDone == DateTime.MinValue ? "" : aiDone.ToString("s");
                status["ia"] = ai;
                Dictionary<string, object> disk = new Dictionary<string, object>();
                disk["bytes"] = usageBytes; disk["dias"] = usageDays;
                status["disco"] = disk;
                status["carpeta"] = dir;
                status["hora"] = now.ToString("s");
            }
            return status;
        }

        // ---------- la IA local (Ollama) ----------
        private static string Http(string method, string url, string body, int timeout, out int status)
        {
            status = 0;
            try
            {
                HttpWebRequest request = (HttpWebRequest)WebRequest.Create(url);
                request.Method = method; request.Proxy = null; request.Timeout = timeout; request.ReadWriteTimeout = timeout; request.KeepAlive = false;
                if (body != null)
                {
                    byte[] bytes = Encoding.UTF8.GetBytes(body);
                    request.ContentType = "application/json";
                    request.ContentLength = bytes.Length;
                    using (Stream stream = request.GetRequestStream()) stream.Write(bytes, 0, bytes.Length);
                }
                using (HttpWebResponse response = (HttpWebResponse)request.GetResponse())
                using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                {
                    status = (int)response.StatusCode;
                    return reader.ReadToEnd();
                }
            }
            catch (WebException e)
            {
                HttpWebResponse response = e.Response as HttpWebResponse;
                if (response == null) return "";
                status = (int)response.StatusCode;
                try { using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8)) return reader.ReadToEnd(); }
                catch { return ""; }
                finally { response.Close(); }
            }
            catch { return ""; }
        }

        private static string OllamaExe() { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs\\Ollama\\ollama.exe"); }

        /// <summary>¿Está el modelo en la lista de /api/tags? size: lo que ocupa.</summary>
        private static bool HasModel(string body, string model, out long size)
        {
            size = 0;
            Dictionary<string, object> tags = J.Read(body);
            object list;
            if (tags == null || !tags.TryGetValue("models", out list) || !(list is System.Collections.IEnumerable)) return false;
            foreach (object item in (System.Collections.IEnumerable)list)
            {
                Dictionary<string, object> entry = item as Dictionary<string, object>;
                string name = J.S(entry, "name", "");
                if (name != model && name != model + ":latest") continue;
                object bytes;
                if (entry.TryGetValue("size", out bytes)) { try { size = Convert.ToInt64(bytes, CultureInfo.InvariantCulture); } catch { } }
                return true;
            }
            return false;
        }

        private int LightPort { get { return 11435 + Math.Max(0, Math.Min(port - 47915, 50)); } } // 11435 en NEXUS, 11436 en la copia de 5174
        private string LightHost { get { return "http://127.0.0.1:" + LightPort; } }

        /// <summary>
        /// Arranca (si hace falta) el servidor ligero: otro Ollama, en su propio puerto, que no ve la tarjeta gráfica,
        /// dentro de un trabajo de Windows con la prioridad mínima y un tope del procesador. "" si está listo con el modelo.
        /// </summary>
        private string StartLight(string model)
        {
            int status;
            if (lightServer == null || lightServer.HasExited)
            {
                StopLight();
                string exe = OllamaExe();
                if (!File.Exists(exe)) return "sin-ollama";
                ProcessStartInfo info = new ProcessStartInfo(exe, "serve");
                info.UseShellExecute = false; info.CreateNoWindow = true;
                info.EnvironmentVariables["OLLAMA_HOST"] = "127.0.0.1:" + LightPort;
                foreach (string hide in new string[] { "CUDA_VISIBLE_DEVICES", "HIP_VISIBLE_DEVICES", "ROCR_VISIBLE_DEVICES", "GGML_VK_VISIBLE_DEVICES" }) info.EnvironmentVariables[hide] = "-1";
                info.EnvironmentVariables["OLLAMA_VULKAN"] = "0";
                info.EnvironmentVariables["OLLAMA_NUM_PARALLEL"] = "1";
                info.EnvironmentVariables["OLLAMA_MAX_LOADED_MODELS"] = "1";
                lightJob = Native.LightJob(LightCpuPercent);
                lightServer = Process.Start(info);
                // Al trabajo nada más nacer: lo que el servidor lance después (el que carga el modelo) entra también.
                if (!Native.AddToJob(lightJob, lightServer)) Problem("el modo ligero va sin tope del procesador (Windows no ha dejado crear el trabajo); solo con la prioridad mínima");
                try { lightServer.PriorityClass = ProcessPriorityClass.Idle; } catch { }
                for (int i = 0; i < 30; i++)
                {
                    Thread.Sleep(500);
                    Http("GET", LightHost + "/api/tags", null, 2000, out status);
                    if (status == 200 || lightServer.HasExited) break;
                }
            }
            string body = Http("GET", LightHost + "/api/tags", null, 4000, out status);
            if (status != 200) return "sin-ollama";
            return HasModel(body, model, out lightBytes) ? "" : "sin-modelo-ligero";
        }

        private void StopLight()
        {
            IntPtr job = lightJob;
            lightJob = IntPtr.Zero;
            try { if (lightServer != null && !lightServer.HasExited) lightServer.Kill(); } catch { }
            Native.CloseJob(job); // y con él, lo que el servidor haya lanzado
            try { if (lightServer != null) lightServer.Dispose(); } catch { }
            lightServer = null;
        }

        /// <summary>"" si Ollama está y tiene el modelo; si no, el estado que explica qué falta.</summary>
        private string ProbeOllama(string model)
        {
            int status;
            string body = Http("GET", Ollama + "/api/tags", null, 4000, out status);
            if (status != 200 && (DateTime.Now - lastOllamaStart).TotalMinutes >= 30)
            {
                // Instalado pero apagado: se enciende su servidor, sin ventana.
                lastOllamaStart = DateTime.Now;
                string exe = OllamaExe();
                if (File.Exists(exe))
                {
                    try
                    {
                        ProcessStartInfo info = new ProcessStartInfo(exe, "serve");
                        info.UseShellExecute = false; info.CreateNoWindow = true;
                        Process.Start(info).Dispose();
                        for (int i = 0; i < 10 && status != 200; i++) { Thread.Sleep(1000); body = Http("GET", Ollama + "/api/tags", null, 3000, out status); }
                        if (status == 200) log("Observador: Ollama estaba apagado y se ha encendido");
                    }
                    catch { }
                }
            }
            if (status != 200) return "sin-ollama";
            long size;
            if (!HasModel(body, model, out size)) return "sin-modelo";
            modelBytes = size;
            return "";
        }

        /// <summary>Bytes que el modelo ocupa en la gráfica si está cargado en el Ollama normal; -1 si no está cargado (o Ollama no responde).</summary>
        private long LoadedVram(string model)
        {
            int status;
            Dictionary<string, object> ps = J.Read(Http("GET", Ollama + "/api/ps", null, 3000, out status));
            object list;
            if (status != 200 || ps == null || !ps.TryGetValue("models", out list) || !(list is System.Collections.IEnumerable)) return -1;
            foreach (object item in (System.Collections.IEnumerable)list)
            {
                Dictionary<string, object> entry = item as Dictionary<string, object>;
                string name = J.S(entry, "name", J.S(entry, "model", ""));
                if (name != model && name != model + ":latest") continue;
                object bytes;
                long vram = 0;
                if (entry.TryGetValue("size_vram", out bytes)) { try { vram = Convert.ToInt64(bytes, CultureInfo.InvariantCulture); } catch { } }
                return vram;
            }
            return -1;
        }

        /// <summary>Saca el modelo grande de la gráfica. Solo si está cargado: pedirlo con el modelo fuera lo cargaría. why: por qué, para el registro.</summary>
        private void UnloadBig(string model, string why)
        {
            bigWarm = false;
            if (LoadedVram(model) < 0) return;
            Dictionary<string, object> unload = new Dictionary<string, object>();
            unload["model"] = model; unload["keep_alive"] = 0;
            int status;
            Http("POST", Ollama + "/api/generate", J.Write(unload), 15000, out status);
            if (why != null) log("Observador: la IA suelta la gráfica (" + why + ")");
        }

        /// <summary>En segundo plano y una sola vez a la vez: al empezar una partida, con batería o al apagar la IA.</summary>
        private void CoolDown(string why)
        {
            if (cooling) return;
            cooling = true;
            string model;
            lock (gate) model = settings.Model;
            Task.Run(delegate
            {
                try { UnloadBig(model, why); }
                catch { }
                finally { cooling = false; }
            });
        }

        private const int Free = 0, Playing = 1, OnBattery = 2, GpuInUse = 3;

        /// <summary>
        /// Un juego que estuvo delante hace poco y sigue abierto detrás (un alt-tab a mitad de partida) sigue contando como «jugando»:
        /// cargar el modelo grande ahí quitaría memoria de la gráfica a la partida. Pasados GameBehindMinutes sin volver a él, ya no
        /// (así un programa de una carpeta de juegos que se queda siempre abierto, como un fondo de pantalla animado, no la bloquea).
        /// </summary>
        private bool GameBehind()
        {
            List<string> names = new List<string>();
            lock (gate)
            {
                List<string> old = new List<string>();
                foreach (KeyValuePair<string, DateTime> seen in gamesSeen)
                {
                    if ((DateTime.Now - seen.Value).TotalMinutes < GameBehindMinutes) names.Add(seen.Key);
                    else old.Add(seen.Key);
                }
                foreach (string name in old) gamesSeen.Remove(name);
            }
            foreach (string name in names)
            {
                Process[] found = Process.GetProcessesByName(name);
                bool open = found.Length > 0;
                foreach (Process p in found) p.Dispose();
                if (open) return true;
            }
            return false;
        }

        /// <summary>
        /// No se molesta a quien juega: con un juego delante o la gráfica ocupada o sin memoria libre, el modelo grande no se usa
        /// (Playing, GpuInUse: solo el modo ligero); con batería, nada (OnBattery).
        /// </summary>
        private int Busy() { return Busy(true); }

        /// <summary>gpu=false: solo juego y batería. Es lo que se mira a mitad de tanda, cuando la gráfica la está usando la propia IA
        /// (su modelo ocupa la memoria y su trabajo el uso: contarlos la paraba cada 5 capturas).</summary>
        private int Busy(bool gpu)
        {
            IntPtr window; string path, title;
            Native.Foreground(out window, out path, out title);
            bool game;
            lock (gate) game = IsGame(path == "" ? "" : Path.GetFileName(path).ToLowerInvariant(), path, Native.ScreenState());
            if (SystemInformation.PowerStatus.PowerLineStatus == PowerLineStatus.Offline) return OnBattery;
            if (game || GameBehind()) return Playing;
            if (!gpu) return Free;
            try
            {
                string smi = Path.Combine(Environment.SystemDirectory, "nvidia-smi.exe");
                if (!File.Exists(smi)) return Free;
                // El uso que da nvidia-smi es el del último instante: justo después de leer una captura sería el de la propia IA.
                double since = (DateTime.Now - lastBigUse).TotalMilliseconds;
                if (since >= 0 && since < 3000) Thread.Sleep((int)(3000 - since));
                ProcessStartInfo info = new ProcessStartInfo(smi, "--query-gpu=utilization.gpu,memory.used,memory.total --format=csv,noheader,nounits");
                info.UseShellExecute = false; info.CreateNoWindow = true; info.RedirectStandardOutput = true;
                using (Process process = Process.Start(info))
                {
                    string output = process.StandardOutput.ReadToEnd();
                    if (!process.WaitForExit(4000)) { try { process.Kill(); } catch { } return Free; }
                    string[] parts = output.Split('\n')[0].Split(',');
                    if (parts.Length < 3) return Free;
                    int use = int.Parse(parts[0].Trim()), used = int.Parse(parts[1].Trim()), total = int.Parse(parts[2].Trim());
                    long needed = modelBytes > 0 ? modelBytes / 1048576 * 115 / 100 + 1024 : 6000;
                    // Si el modelo ya está cargado (la IA al momento), cabe: solo cuenta que otro programa esté trabajando con la gráfica.
                    // (Ollama dice que ocupa menos de lo que reserva de verdad: restarlo hacía creer que la gráfica estaba llena.)
                    string model;
                    lock (gate) model = settings.Model;
                    if (LoadedVram(model) >= 0) return use >= 40 ? GpuInUse : Free;
                    return use >= 40 || total - used < needed ? GpuInUse : Free;
                }
            }
            catch { return Free; }
        }

        private string Ask(string host, string model, string prompt, string[] images, Dictionary<string, object> schema, int tokens, bool light, out string error)
        {
            error = "";
            bool now;
            lock (gate) now = settings.AiNow;
            Dictionary<string, object> message = new Dictionary<string, object>();
            message["role"] = "user"; message["content"] = prompt;
            if (images != null && images.Length > 0) message["images"] = images;
            Dictionary<string, object> options = new Dictionary<string, object>();
            options["temperature"] = 0.1; options["num_predict"] = tokens; options["num_ctx"] = light ? 4096 : 8192;
            if (light) { options["num_gpu"] = 0; options["num_thread"] = LightThreads; } // nada en la gráfica, y pocos hilos
            Dictionary<string, object> request = new Dictionary<string, object>();
            request["model"] = model; request["messages"] = new object[] { message }; request["stream"] = false; request["think"] = false;
            request["format"] = schema; request["options"] = options;
            // Al momento, el grande se queda cargado 5 minutos entre captura y captura (sin capturas, porque no estás, se descarga solo).
            request["keep_alive"] = light ? "2m" : now ? "5m" : "3m";
            if (!light) bigWarm = true;
            int status, wait = light ? 300000 : 240000;
            string body = Http("POST", host + "/api/chat", J.Write(request), wait, out status);
            if (status == 400 && body.IndexOf("think", StringComparison.OrdinalIgnoreCase) >= 0)
            {
                // Un modelo que no sabe «pensar» rechaza el ajuste: se repite sin él.
                request.Remove("think");
                body = Http("POST", host + "/api/chat", J.Write(request), wait, out status);
            }
            if (!light) lastBigUse = DateTime.Now;
            Dictionary<string, object> answer = J.Read(body);
            if (status != 200 || answer == null) { error = status == 0 ? "Ollama no responde." : "Ollama ha respondido " + status + ": " + Clean(J.S(answer, "error", body), 200); return null; }
            return J.S(J.D(answer, "message"), "content", "");
        }

        private static Dictionary<string, object> Property(string type, string description)
        {
            Dictionary<string, object> p = new Dictionary<string, object>();
            p["type"] = type; p["description"] = description;
            return p;
        }

        private static Dictionary<string, object> Schema(Dictionary<string, object> properties)
        {
            Dictionary<string, object> schema = new Dictionary<string, object>();
            schema["type"] = "object"; schema["properties"] = properties; schema["required"] = properties.Keys.ToArray();
            return schema;
        }

        private bool Describe(string host, string model, Shot shot, bool light, out string error)
        {
            error = "";
            string file = Path.Combine(DayDir(shot.Day), shot.T.ToString("00000") + ".cap");
            byte[] jpeg;
            string name;
            lock (gate)
            {
                jpeg = File.Exists(file) ? vault.Open(File.ReadAllBytes(file)) : null;
                Dictionary<string, object> known = ReadSealed(Path.Combine(DayDir(shot.Day), "apps.dat"));
                name = J.S(J.D(known, shot.Exe), "n", shot.Exe);
            }
            if (jpeg == null) return true; // ya no existe: no hay nada que leer
            // El modelo pequeño reduce las imágenes de todas formas: más pequeñas, menos trabajo para el procesador.
            List<string> images = new List<string>();
            if (shot.Parts.Count > 1)
            {
                try
                {
                    using (MemoryStream input = new MemoryStream(jpeg))
                    using (Bitmap whole = new Bitmap(input))
                    {
                        foreach (int index in FrontFirst(shot.Parts.Count, shot.Front))
                        {
                            Rectangle part = Rectangle.Intersect(shot.Parts[index], new Rectangle(0, 0, whole.Width, whole.Height));
                            if (part.Width < 16 || part.Height < 16) continue;
                            using (Bitmap screen = whole.Clone(part, PixelFormat.Format24bppRgb)) images.Add(Convert.ToBase64String(Jpeg(screen, light ? 1024 : 1600)));
                        }
                    }
                }
                catch { images.Clear(); }
            }
            if (images.Count == 0) images.Add(Convert.ToBase64String(light ? Thumbnail(jpeg, 1024) : jpeg));
            StringBuilder prompt = new StringBuilder();
            if (images.Count > 1)
            {
                prompt.Append("Eres el observador de NEXUS-R. Son capturas de las ").Append(images.Count).Append(" pantallas del PC de una persona, tomadas a la vez para su diario personal. Di qué está haciendo.\n");
                prompt.Append("La primera imagen es la pantalla donde está la ventana que usa; la otra es lo que tiene a la vista en la otra pantalla.\n");
            }
            else prompt.Append("Eres el observador de NEXUS-R. Esta es una captura de la pantalla del PC de una persona, tomada para su diario personal. Di qué está haciendo.\n");
            prompt.Append("Las zonas negras son ventanas privadas tapadas a propósito: no las comentes.\n");
            prompt.Append("Programa: ").Append(name).Append(" (").Append(shot.Exe).Append("). Título de la ventana: ").Append(shot.Title == "" ? "(sin título)" : shot.Title).Append(".\n");
            int keep = light ? 700 : 1500;
            if (shot.Text != "") prompt.Append(images.Count > 1 ? "Texto leído en las pantallas (puede tener erratas):\n" : "Texto leído en la pantalla (puede tener erratas):\n").Append(shot.Text.Length > keep ? shot.Text.Substring(0, keep) : shot.Text).Append("\n");
            prompt.Append("\nResponde en español con un JSON:\n");
            prompt.Append("- actividad: qué hace, en una frase corta que empiece por un gerundio (por ejemplo «Jugando una partida de…», «Viendo un vídeo sobre…»).\n");
            prompt.Append("- detalle: lo más concreto que se vea: el nombre del juego, del vídeo, de la serie, del documento, de la web o del tema. No copies contraseñas, números de cuenta ni mensajes privados de otras personas.\n");
            if (images.Count > 1) prompt.Append("  Si en la otra pantalla pasa algo distinto (un vídeo, un directo, un chat, una guía), añádelo al detalle.\n");
            prompt.Append("- categoria: una de jugar (videojuegos), ver (vídeo, series, anime, directos, música), navegar (webs, leer, comprar), crear (escribir, diseñar, editar), programar, comunicar (chat, correo, llamadas), sistema (archivos, ajustes, instalaciones), otros.");
            Dictionary<string, object> properties = new Dictionary<string, object>();
            properties["actividad"] = Property("string", "Qué hace la persona, en una frase corta.");
            properties["detalle"] = Property("string", "Lo más concreto que se vea.");
            Dictionary<string, object> category = Property("string", "La categoría.");
            category["enum"] = Categories;
            properties["categoria"] = category;
            string content = Ask(host, model, prompt.ToString(), images.ToArray(), Schema(properties), 300, light, out error);
            if (content == null) return false;
            Dictionary<string, object> answer = J.Read(content);
            string activity = Clean(J.S(answer, "actividad", ""), 200);
            if (activity == "") { error = "La IA no ha devuelto una descripción."; return false; }
            string chosen = J.S(answer, "categoria", "otros");
            Dictionary<string, object> record = new Dictionary<string, object>();
            record["t"] = shot.T; record["k"] = KeyFor(shot.Exe, shot.Title); record["a"] = activity; record["d"] = Clean(J.S(answer, "detalle", ""), 300);
            record["c"] = Array.IndexOf(Categories, chosen) >= 0 ? chosen : "otros";
            if (light) record["l"] = 1; // leída en modo ligero
            lock (gate)
            {
                if (!Directory.Exists(DayDir(shot.Day))) return true; // el usuario ha borrado ese día mientras tanto
                AppendLine(shot.Day, "ia.log", record);
                if (shot.Day == DateTime.Now.ToString("yyyy-MM-dd")) readToday++;
            }
            return true;
        }

        /// <summary>El día contado en unas líneas, que es lo que lee la IA para escribir el resumen.</summary>
        private string Story(string day, out int present, out int first, out int last)
        {
            List<Segment> segments;
            Dictionary<string, object> known;
            Dictionary<int, Dictionary<string, object>> seen = new Dictionary<int, Dictionary<string, object>>();
            lock (gate)
            {
                segments = Segments(day);
                known = ReadSealed(Path.Combine(DayDir(day), "apps.dat")) ?? new Dictionary<string, object>();
                foreach (Dictionary<string, object> r in ReadLines(day, "ia.log")) seen[J.I(r, "t", -1)] = r;
            }
            present = 0; first = -1; last = -1;
            // Tramos seguidos del mismo programa (con huecos de hasta 2 minutos) forman un bloque.
            List<Segment> blocks = new List<Segment>();
            Dictionary<Segment, Dictionary<string, int>> blockTitles = new Dictionary<Segment, Dictionary<string, int>>();
            foreach (Segment s in segments.OrderBy(x => x.A))
            {
                if (s.State == 2 || s.B <= s.A) continue;
                present += s.B - s.A;
                if (first < 0) first = s.A;
                last = Math.Max(last, s.B);
                Segment block = blocks.Count > 0 ? blocks[blocks.Count - 1] : null;
                if (block == null || block.Key != s.Key || s.A - block.B > 120)
                {
                    block = new Segment();
                    block.A = s.A; block.Exe = s.Exe; block.Key = s.Key;
                    blocks.Add(block);
                    blockTitles[block] = new Dictionary<string, int>();
                }
                block.B = s.B;
                if (s.Title != "") Add(blockTitles[block], s.Title, s.B - s.A);
            }
            int minimum = 60;
            while (blocks.Count(b => b.B - b.A >= minimum) > 110 && minimum < 1800) minimum *= 2;
            StringBuilder story = new StringBuilder();
            foreach (Segment block in blocks)
            {
                if (block.B - block.A < minimum) continue;
                string name = J.S(J.D(known, block.Exe), "n", block.Exe);
                int bar = block.Key.IndexOf('|');
                story.Append(Clock(block.A)).Append("–").Append(Clock(block.B)).Append(" (").Append(Math.Max(1, (block.B - block.A) / 60)).Append(" min) ").Append(name);
                if (bar > 0) story.Append(" · ").Append(block.Key.Substring(bar + 1));
                foreach (KeyValuePair<string, int> title in blockTitles[block].OrderByDescending(p => p.Value).Take(2)) story.Append(" · «").Append(Clean(title.Key, 90)).Append("»");
                List<string> details = new List<string>();
                foreach (KeyValuePair<int, Dictionary<string, object>> pair in seen)
                {
                    if (pair.Key < block.A || pair.Key > block.B) continue;
                    string detail = J.S(pair.Value, "a", "");
                    string extra = J.S(pair.Value, "d", "");
                    if (extra != "") detail += " (" + extra + ")";
                    if (detail != "" && !details.Contains(detail) && details.Count < 3) details.Add(Clean(detail, 160));
                }
                if (details.Count > 0) story.Append(" → ").Append(string.Join("; ", details.ToArray()));
                story.Append('\n');
                if (story.Length > 14000) break;
            }
            return story.ToString();
        }

        private bool Summarize(string model, string day, out string error)
        {
            error = "";
            int present, first, last;
            string story = Story(day, out present, out first, out last);
            if (present < 600 || story == "") { error = "Ese día casi no hay nada que resumir."; return false; }
            DateTime date = DateTime.ParseExact(day, "yyyy-MM-dd", CultureInfo.InvariantCulture);
            StringBuilder prompt = new StringBuilder();
            prompt.Append("Eres NEXUS-R, el archivo personal de esta persona. Con el registro de lo que ha hecho en su PC, escribe el resumen de su día.\n");
            prompt.Append("Háblale de tú, en español de España, en pasado, sin juzgar ni dar consejos. No inventes nada que no esté en el registro y no menciones contraseñas ni datos de otras personas.\n");
            prompt.Append("Día: ").Append(date.ToString("dddd d 'de' MMMM 'de' yyyy", Spanish)).Append(". Tiempo delante del PC: ").Append(present / 3600).Append(" h ").Append(present / 60 % 60).Append(" min, entre las ").Append(Clock(first)).Append(" y las ").Append(Clock(last)).Append(".\n");
            prompt.Append("Registro (hora, minutos, programa, sitio, títulos y lo que se vio en pantalla):\n").Append(story);
            prompt.Append("\nResponde con un JSON: titular (como mucho 8 palabras, sin punto final), resumen (de 3 a 5 frases) y momentos (hasta 5: hora en formato HH:MM y qué pasó, en una frase corta).");
            Dictionary<string, object> momentProperties = new Dictionary<string, object>();
            momentProperties["hora"] = Property("string", "HH:MM");
            momentProperties["texto"] = Property("string", "Qué pasó.");
            Dictionary<string, object> moments = new Dictionary<string, object>();
            moments["type"] = "array"; moments["items"] = Schema(momentProperties);
            Dictionary<string, object> properties = new Dictionary<string, object>();
            properties["titular"] = Property("string", "Como mucho 8 palabras.");
            properties["resumen"] = Property("string", "De 3 a 5 frases.");
            properties["momentos"] = moments;
            string content = Ask(Ollama, model, prompt.ToString(), null, Schema(properties), 900, false, out error);
            if (content == null) return false;
            Dictionary<string, object> answer = J.Read(content);
            string text = Clean(J.S(answer, "resumen", ""), 1600);
            if (text == "") { error = "La IA no ha devuelto un resumen."; return false; }
            List<object> kept = new List<object>();
            object raw;
            if (answer.TryGetValue("momentos", out raw) && raw is System.Collections.IEnumerable && !(raw is string))
            {
                foreach (object item in (System.Collections.IEnumerable)raw)
                {
                    Dictionary<string, object> moment = item as Dictionary<string, object>;
                    string hour = Clean(J.S(moment, "hora", ""), 5), what = Clean(J.S(moment, "texto", ""), 200);
                    if (!Regex.IsMatch(hour, "^\\d{1,2}:\\d{2}\\z") || what == "" || kept.Count >= 5) continue;
                    Dictionary<string, object> clean = new Dictionary<string, object>();
                    clean["hora"] = hour; clean["texto"] = what;
                    kept.Add(clean);
                }
            }
            Dictionary<string, object> summary = new Dictionary<string, object>();
            summary["titular"] = Clean(J.S(answer, "titular", ""), 90).TrimEnd('.'); summary["resumen"] = text; summary["momentos"] = kept;
            summary["modelo"] = model; summary["hecho"] = DateTime.Now.ToString("s"); summary["minutos"] = present / 60;
            summary["parcial"] = day == DateTime.Now.ToString("yyyy-MM-dd"); // el de hoy se rehace cuando el día termine
            lock (gate)
            {
                if (!Directory.Exists(DayDir(day))) return true;
                WriteSealed(Path.Combine(DayDir(day), "dia.dat"), summary);
                try { File.Delete(Path.Combine(DayDir(day), "digest.dat")); } catch { }
            }
            return true;
        }

        /// <summary>Lee las capturas pendientes y escribe los resúmenes que falten. forced: lo ha pedido el usuario; light: en modo ligero aunque no se juegue.</summary>
        private void StartReading(bool forced, string summaryDay, bool light)
        {
            if (reading) return;
            reading = true;
            newShot = false;
            lastAi = DateTime.Now;
            Task.Run(delegate
            {
                try { if (light) ReadLight(true); else ReadBatch(forced, summaryDay); }
                catch (Exception e) { aiError = e.Message; Problem("La IA ha fallado: " + e.Message); }
                finally { reading = false; }
            });
        }

        private void ReadBatch(bool forced, string summaryDay)
        {
            string model; bool now;
            lock (gate) { model = settings.Model; now = settings.AiNow; }
            int busyNow = forced ? Free : Busy();
            if (busyNow != Free && bigWarm) UnloadBig(model, busyNow == Playing ? "hay un juego delante" : busyNow == OnBattery ? "con batería" : "otro programa está usando la gráfica");
            if (busyNow == OnBattery) { aiState = "esperando"; return; }
            if (busyNow != Free) { ReadLight(false); return; } // jugando o con la gráfica ocupada: solo el modo ligero
            string missing = ProbeOllama(model);
            if (missing != "") { aiState = missing; return; }
            // Resúmenes que tocan: el que pida el usuario y los de los tres últimos días ya terminados.
            List<string> summaries = new List<string>();
            if (summaryDay != null) summaries.Add(summaryDay);
            for (int back = 1; back <= 3; back++)
            {
                string day = DateTime.Now.AddDays(-back).ToString("yyyy-MM-dd");
                if (summaries.Contains(day) || !File.Exists(Path.Combine(DayDir(day), "tramos.log")) || File.Exists(Path.Combine(DayDir(day), "sin-resumen"))) continue;
                Dictionary<string, object> written;
                lock (gate) written = ReadSealed(Path.Combine(DayDir(day), "dia.dat"));
                if (written == null || J.B(written, "parcial", false)) summaries.Add(day);
            }
            // Al momento, el resumen de hoy se rehace solo cada hora, si la IA ha leído algo nuevo de hoy.
            string today = DateTime.Now.ToString("yyyy-MM-dd");
            int newToday;
            lock (gate) newToday = readToday;
            bool todayDue = now && newToday > 0 && (DateTime.Now - lastTodaySummary).TotalMinutes >= 60;
            int waiting;
            lock (gate) waiting = pending.Count;
            if (waiting == 0 && summaries.Count == 0 && !todayDue) { aiState = "lista"; return; }
            aiState = "lista"; aiError = "";
            int done = 0;
            string error = "";
            while (done < 40 && !disposed)
            {
                Shot shot;
                lock (gate)
                {
                    if (!settings.Ai) break;
                    // Lo más reciente primero no: se lee en orden, y lo que lleva más de dos días esperando se suelta.
                    string limit = DateTime.Now.AddDays(-2).ToString("yyyy-MM-dd");
                    pending.RemoveAll(s => string.CompareOrdinal(s.Day, limit) < 0);
                    if (pending.Count == 0) break;
                    shot = pending[0];
                }
                bool ok = Describe(Ollama, model, shot, false, out error);
                lock (gate)
                {
                    if (ok || ++shot.Tries >= 3) pending.Remove(shot);
                    else { pending.Remove(shot); pending.Add(shot); } // al final de la cola, para no atascarse en una
                }
                if (!ok) { aiError = error; if (error.StartsWith("Ollama no responde")) break; }
                else done++;
                if (!forced && Busy(false) != Free) { aiState = "esperando"; break; } // ha empezado una partida: se suelta la gráfica ya
            }
            lock (gate) if (!summaries.Contains(today) && now && readToday > 0 && (DateTime.Now - lastTodaySummary).TotalMinutes >= 60) summaries.Add(today);
            foreach (string day in summaries)
            {
                if (disposed || (!forced && Busy(false) != Free)) break;
                if (day == today) { lastTodaySummary = DateTime.Now; lock (gate) readToday = 0; }
                if (!Summarize(model, day, out error))
                {
                    if (day == summaryDay) aiError = error;
                    // Un día ya terminado y casi vacío no se vuelve a intentar cada diez minutos (hoy todavía puede llenarse).
                    else if (day != today && error.StartsWith("Ese día")) { try { File.WriteAllText(Path.Combine(DayDir(day), "sin-resumen"), ""); } catch { } }
                }
            }
            // Por tandas, la gráfica queda libre al terminar. Al momento, el modelo se queda cargado mientras sigas delante (5 minutos sin capturas y
            // se descarga solo) y se saca en cuanto empieza una partida.
            if (!now) UnloadBig(model, null);
            aiDone = DateTime.Now;
            if (done > 0) log("Observador: la IA ha leído " + done + " capturas");
        }

        /// <summary>
        /// Mientras se juega: el modelo pequeño, solo en el procesador (servidor aparte sin gráfica, prioridad mínima, tope del 25 %),
        /// de una en una y solo si el juego deja procesador y memoria. Los resúmenes del día esperan al modelo grande.
        /// test: lo ha pedido la API para probarlo, aunque no haya juego delante.
        /// </summary>
        private void ReadLight(bool test)
        {
            string model; bool allowed;
            lock (gate) { model = settings.LightModel; allowed = settings.AiWhilePlaying; }
            if (!allowed && !test) { aiState = "esperando"; return; }
            int waiting;
            lock (gate) waiting = pending.Count;
            if (waiting == 0) { aiState = "lista"; return; }
            aiState = "esperando";
            if (!test && waiting < 5 && (DateTime.Now - lastLight).TotalMinutes < 5) return; // cargar el modelo pequeño cuesta: como mucho cada 5 min
            if (Native.CpuLoad(3000) > 0.75) return; // el juego necesita el procesador: otra vez será
            lastLight = DateTime.Now;
            string missing = StartLight(model);
            if (missing != "") { aiState = missing == "sin-modelo-ligero" ? missing : "esperando"; StopLight(); return; }
            lightReading = true;
            int done = 0;
            string error = "";
            try
            {
                while (done < 10 && !disposed)
                {
                    Shot shot;
                    lock (gate)
                    {
                        if (!settings.Ai || !settings.Active || (!settings.AiWhilePlaying && !test)) break;
                        string limit = DateTime.Now.AddDays(-2).ToString("yyyy-MM-dd");
                        pending.RemoveAll(s => string.CompareOrdinal(s.Day, limit) < 0);
                        if (pending.Count == 0) break;
                        shot = pending[0];
                    }
                    long free = Native.FreeMemory();
                    if (free >= 0 && free < lightBytes + 1536L * 1048576) { error = ""; break; } // sin memoria libre para el modelo pequeño
                    bool ok = Describe(LightHost, model, shot, true, out error);
                    lock (gate)
                    {
                        if (ok || ++shot.Tries >= 3) pending.Remove(shot);
                        else { pending.Remove(shot); pending.Add(shot); }
                    }
                    if (!ok) { aiError = error; if (error.StartsWith("Ollama no responde")) break; }
                    else { done++; aiError = ""; }
                    if (!test && Busy() == Free) break;           // se acabó la partida: lo demás lo lee el modelo grande
                    if (Native.CpuLoad(3000) > 0.75) break;        // y si el juego aprieta, se para
                }
            }
            finally { lightReading = false; StopLight(); }
            lock (gate) aiState = pending.Count == 0 ? "lista" : "esperando";
            aiDone = DateTime.Now;
            if (done > 0) log("Observador: la IA ha leído " + done + " capturas en modo ligero (solo el procesador)");
        }

        // ---------- la API local (solo 127.0.0.1, solo con la clave) ----------
        private void Serve()
        {
            while (!disposed)
            {
                TcpClient client;
                try { client = listener.AcceptTcpClient(); Native.NoInherit(client.Client.Handle); }
                catch { if (disposed) return; Thread.Sleep(300); continue; }
                ThreadPool.QueueUserWorkItem(delegate
                {
                    try { Handle(client); }
                    catch { }
                    finally { try { client.Close(); } catch { } }
                });
            }
        }

        private static void Send(Stream stream, int status, string type, byte[] body)
        {
            string reason = status == 200 ? "OK" : status == 400 ? "Bad Request" : status == 401 ? "Unauthorized" : status == 403 ? "Forbidden" : status == 404 ? "Not Found" : status == 405 ? "Method Not Allowed" : status == 413 ? "Payload Too Large" : "Error";
            byte[] head = Encoding.ASCII.GetBytes("HTTP/1.1 " + status + " " + reason + "\r\nContent-Type: " + type + "\r\nContent-Length: " + body.Length
                + "\r\nCache-Control: private, no-store\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n");
            stream.Write(head, 0, head.Length);
            stream.Write(body, 0, body.Length);
            stream.Flush();
        }

        private static void SendJson(Stream stream, int status, object value) { Send(stream, status, "application/json; charset=utf-8", Encoding.UTF8.GetBytes(J.Write(value))); }

        private static void SendError(Stream stream, int status, string message)
        {
            Dictionary<string, object> error = new Dictionary<string, object>();
            error["error"] = message;
            SendJson(stream, status, error);
        }

        private static bool SameText(string a, string b)
        {
            if (a.Length != b.Length) return false;
            int difference = 0;
            for (int i = 0; i < a.Length; i++) difference |= a[i] ^ b[i];
            return difference == 0;
        }

        private void Handle(TcpClient client)
        {
            client.ReceiveTimeout = 8000; client.SendTimeout = 20000;
            NetworkStream stream = client.GetStream();
            byte[] buffer = new byte[16384];
            int length = 0, headEnd = -1;
            while (headEnd < 0 && length < buffer.Length)
            {
                int read = stream.Read(buffer, length, buffer.Length - length);
                if (read <= 0) return;
                length += read;
                for (int i = 3; i < length; i++)
                    if (buffer[i - 3] == 13 && buffer[i - 2] == 10 && buffer[i - 1] == 13 && buffer[i] == 10) { headEnd = i + 1; break; }
            }
            if (headEnd < 0) { SendError(stream, 400, "Petición no válida."); return; }
            string[] lines = Encoding.ASCII.GetString(buffer, 0, headEnd).Split(new string[] { "\r\n" }, StringSplitOptions.RemoveEmptyEntries);
            string[] first = lines[0].Split(' ');
            if (first.Length < 3) { SendError(stream, 400, "Petición no válida."); return; }
            Dictionary<string, string> headers = new Dictionary<string, string>();
            for (int i = 1; i < lines.Length; i++)
            {
                int colon = lines[i].IndexOf(':');
                if (colon > 0) headers[lines[i].Substring(0, colon).Trim().ToLowerInvariant()] = lines[i].Substring(colon + 1).Trim();
            }
            string method = first[0], target = first[1], host, given;
            headers.TryGetValue("host", out host);
            headers.TryGetValue("authorization", out given);
            // Solo NEXUS: dirección local, sin origen de navegador y con la clave de este arranque.
            if (host != "127.0.0.1:" + port && host != "localhost:" + port) { SendError(stream, 403, "Solo desde este PC."); return; }
            if (headers.ContainsKey("origin")) { SendError(stream, 403, "Solo desde NEXUS."); return; }
            if (given == null || !SameText(given, "Bearer " + token)) { SendError(stream, 401, "Falta la clave."); return; }

            int size = 0;
            string declared;
            if (headers.TryGetValue("content-length", out declared) && !int.TryParse(declared, out size)) size = -1;
            if (size < 0 || size > 262144) { SendError(stream, 413, "Demasiado grande."); return; }
            byte[] body = new byte[size];
            int have = Math.Min(size, length - headEnd);
            Buffer.BlockCopy(buffer, headEnd, body, 0, have);
            while (have < size)
            {
                int read = stream.Read(body, have, size - have);
                if (read <= 0) return;
                have += read;
            }
            int mark = target.IndexOf('?');
            string path = mark < 0 ? target : target.Substring(0, mark);
            Dictionary<string, string> query = new Dictionary<string, string>();
            if (mark >= 0)
            {
                foreach (string pair in target.Substring(mark + 1).Split('&'))
                {
                    int equal = pair.IndexOf('=');
                    if (equal > 0) { try { query[pair.Substring(0, equal)] = Uri.UnescapeDataString(pair.Substring(equal + 1).Replace('+', ' ')); } catch { } }
                }
            }
            try { Route(stream, method, path, query, size > 0 ? J.Read(Encoding.UTF8.GetString(body)) : null); }
            catch (Exception e) { Problem("La API de la rutina ha fallado en " + path + ": " + e.Message); SendError(stream, 500, "El observador ha fallado."); }
        }

        private static string Query(Dictionary<string, string> query, string key)
        {
            string value;
            return query.TryGetValue(key, out value) ? value : "";
        }

        private void Route(Stream stream, string method, string path, Dictionary<string, string> query, Dictionary<string, object> body)
        {
            string day = Query(query, "d");
            bool validDay = DayPattern.IsMatch(day);
            if (method == "GET")
            {
                if (path == "/v1/estado") { SendJson(stream, 200, Status()); return; }
                if (path == "/v1/dia" && validDay)
                {
                    Dictionary<string, object> view;
                    lock (gate) view = DayView(day);
                    SendJson(stream, 200, view);
                    return;
                }
                if (path == "/v1/dias")
                {
                    int count;
                    if (!int.TryParse(Query(query, "n"), out count)) count = 60;
                    count = Math.Max(1, Math.Min(count, 400));
                    List<object> digests = new List<object>();
                    lock (gate)
                    {
                        List<string> days = Days();
                        foreach (string each in days.Skip(Math.Max(0, days.Count - count))) digests.Add(Digest(each));
                    }
                    Dictionary<string, object> list = new Dictionary<string, object>();
                    list["dias"] = digests;
                    SendJson(stream, 200, list);
                    return;
                }
                if ((path == "/v1/captura" || path == "/v1/texto") && validDay)
                {
                    int t;
                    if (!int.TryParse(Query(query, "t"), out t) || t < 0 || t > 86400) { SendError(stream, 400, "Hora no válida."); return; }
                    if (path == "/v1/captura")
                    {
                        byte[] jpeg = null;
                        string file = Path.Combine(DayDir(day), t.ToString("00000") + ".cap");
                        lock (gate) { if (File.Exists(file)) jpeg = vault.Open(File.ReadAllBytes(file)); }
                        if (jpeg == null) { SendError(stream, 404, "Esa captura ya no está."); return; }
                        if (Query(query, "mini") == "1") jpeg = Thumbnail(jpeg, 480, true); // la galería pide miniaturas de 480 px (por pantalla)
                        Send(stream, 200, "image/jpeg", jpeg);
                        return;
                    }
                    Dictionary<string, object> found = null;
                    lock (gate) { foreach (Dictionary<string, object> r in ReadLines(day, "capturas.log")) if (J.I(r, "t", -1) == t) { found = r; break; } }
                    if (found == null) { SendError(stream, 404, "Esa captura ya no está."); return; }
                    Dictionary<string, object> text = new Dictionary<string, object>();
                    text["texto"] = J.S(found, "tx", "");
                    SendJson(stream, 200, text);
                    return;
                }
                if (path == "/v1/icono")
                {
                    string file = Path.Combine(dir, "iconos", SafeName(Query(query, "e")) + ".png");
                    if (Query(query, "e") == "" || !File.Exists(file)) { SendError(stream, 404, "Sin icono."); return; }
                    Send(stream, 200, "image/png", File.ReadAllBytes(file));
                    return;
                }
                SendError(stream, 404, "No existe.");
                return;
            }
            if (method != "POST") { SendError(stream, 405, "Método no permitido."); return; }
            if (path == "/v1/ajustes")
            {
                if (body == null) { SendError(stream, 400, "Faltan los ajustes."); return; }
                bool was, now;
                lock (gate)
                {
                    was = settings.Active;
                    settings.Apply(body);
                    now = settings.Active;
                    SaveSettings();
                    if (!now) CloseOpen(DateTime.Now);
                }
                if (was != now) log(now ? "Observador encendido por el usuario" : "Observador apagado por el usuario");
                SendJson(stream, 200, Status());
                return;
            }
            if (path == "/v1/pausa")
            {
                int minutes = J.I(body, "minutos", 0);
                Pause(minutes < 0 ? -1 : minutes);
                SendJson(stream, 200, Status());
                return;
            }
            if (path == "/v1/borrar")
            {
                if (J.B(body, "todo", false)) ForgetAll();
                else if (DayPattern.IsMatch(J.S(body, "dia", ""))) ForgetDay(J.S(body, "dia", ""));
                else if (J.I(body, "minutos", 0) > 0) Forget(DateTime.Now.AddMinutes(-Math.Min(J.I(body, "minutos", 0), 1440)));
                else { SendError(stream, 400, "No se ha dicho qué borrar."); return; }
                SendJson(stream, 200, Status());
                return;
            }
            if (path == "/v1/leer")
            {
                string wanted = J.S(body, "resumen", "");
                bool busy = reading;
                if (!busy) StartReading(true, DayPattern.IsMatch(wanted) ? wanted : null, J.B(body, "ligero", false));
                Dictionary<string, object> answer = Status();
                answer["ocupada"] = busy;
                SendJson(stream, 200, answer);
                return;
            }
            SendError(stream, 404, "No existe.");
        }
    }
}
