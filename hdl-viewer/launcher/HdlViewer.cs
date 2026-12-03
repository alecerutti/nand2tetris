// HDL-Viewer.exe: one-click launcher for HDL Viewer.
//
//  1. checks Node.js (offers to install it with winget if missing or too old);
//  2. runs "npm install" when the dependencies are missing or package*.json changed;
//  3. starts the Vite server in the background (no console window) and opens the browser;
//  4. stays in the notification area: open the page again, change folder, quit;
//  5. reruns "npm install" (restarting the server) if package*.json change while it runs, e.g. after a git pull.
//
// Written in C# 5 so it compiles with the csc.exe that ships with Windows (see build.ps1).

using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyTitle("HDL Viewer")]
[assembly: System.Reflection.AssemblyProduct("HDL Viewer")]
[assembly: System.Reflection.AssemblyDescription("Viewer and tester for nand2tetris .hdl chips")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.0.0")]

static class Program
{
    public const string AppName = "HDL Viewer";

    [STAThread]
    static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        bool first;
        using (var mutex = new Mutex(true, @"Local\HdlViewerLauncher", out first))
        {
            if (!first)
            {
                // Already running: just show the page again.
                int port = Settings.Load().Port;
                if (port > 0) Util.OpenBrowser(port);
                else Util.Error("HDL Viewer is already starting. Wait a few seconds and try again.");
                return 0;
            }
            try
            {
                return new Launcher(args).Run();
            }
            catch (Exception e)
            {
                Util.Error(e.Message);
                return 1;
            }
        }
    }
}

sealed class Launcher
{
    const int MinNodeMajor = 20;
    const int FirstPort = 5173;

    readonly string appDir;
    readonly string[] args;
    Settings settings;
    string nodeExe;
    Server server;
    NotifyIcon tray;
    Control ui; // used to get back on the UI thread
    bool quitting;
    FileSystemWatcher depsWatcher;
    System.Windows.Forms.Timer depsTimer;
    bool updatingDeps;

    public Launcher(string[] args)
    {
        this.args = args;
        appDir = Path.GetDirectoryName(Application.ExecutablePath);
    }

    public int Run()
    {
        if (!File.Exists(Path.Combine(appDir, "package.json")))
            throw new Exception("HDL-Viewer.exe must stay inside the hdl-viewer folder (next to package.json).\n\nIt is in: " + appDir);

        settings = Settings.Load();
        string root = ChooseRoot();
        if (root == null) return 0;

        nodeExe = EnsureNode();
        if (nodeExe == null) return 1;
        if (!EnsureDependencies()) return 1;

        ui = new Control();
        ui.CreateControl();
        IntPtr unused = ui.Handle;

        server = StartServer(root, Util.FreePort(FirstPort));
        if (server == null) return 1;
        Util.OpenBrowser(server.Port);

        CreateTray();
        tray.ShowBalloonTip(4000, Program.AppName,
            "Running on http://localhost:" + server.Port + "\nRight-click this icon to change folder or quit.", ToolTipIcon.Info);
        WatchDependencies();
        Application.Run();
        return 0;
    }

    // ---------- HDL folder ----------

    string ChooseRoot()
    {
        // A folder (or a .hdl file) dropped on the exe wins and is remembered.
        if (args.Length > 0)
        {
            string a = args[0];
            if (File.Exists(a)) a = Path.GetDirectoryName(Path.GetFullPath(a));
            if (Directory.Exists(a))
            {
                settings.Root = Path.GetFullPath(a);
                settings.Save();
                return settings.Root;
            }
        }
        if (!string.IsNullOrEmpty(settings.Root) && Directory.Exists(settings.Root)) return settings.Root;

        string def = Path.GetFullPath(Path.Combine(appDir, "..", "project-submissions"));
        if (Directory.Exists(def)) return def;
        return AskRoot(null);
    }

    string AskRoot(string current)
    {
        using (var dlg = new FolderBrowserDialog())
        {
            dlg.Description = "Choose the folder that contains your .hdl files (subfolders included).";
            dlg.ShowNewFolderButton = false;
            if (current != null) dlg.SelectedPath = current;
            if (dlg.ShowDialog() != DialogResult.OK) return null;
            settings.Root = dlg.SelectedPath;
            settings.Save();
            return settings.Root;
        }
    }

    // ---------- Node.js ----------

    string EnsureNode()
    {
        while (true)
        {
            string node = Util.FindNode();
            int major = node == null ? 0 : Util.NodeMajor(node);
            if (node != null && major >= MinNodeMajor) return node;

            string problem = node == null
                ? "Node.js is not installed. HDL Viewer needs Node.js " + MinNodeMajor + " or later."
                : "Node.js " + major + " is too old. HDL Viewer needs Node.js " + MinNodeMajor + " or later.";

            string winget = Util.FindOnPath("winget.exe");
            if (winget == null)
            {
                Util.Error(problem + "\n\nInstall it from https://nodejs.org (the LTS version), then start HDL Viewer again.");
                Util.Open("https://nodejs.org");
                return null;
            }
            var answer = MessageBox.Show(problem + "\n\nInstall Node.js LTS now? (it uses winget; Windows may ask for permission)",
                Program.AppName, MessageBoxButtons.YesNo, MessageBoxIcon.Question);
            if (answer != DialogResult.Yes) return null;

            int code = Util.RunInConsole("Installing Node.js",
                "\"" + winget + "\" install --id OpenJS.NodeJS.LTS -e --source winget --accept-source-agreements --accept-package-agreements",
                appDir);
            Util.RefreshPath();
            if (code != 0 && Util.FindNode() == null) return null;
        }
    }

    // ---------- npm install ----------

    string StampFile { get { return Path.Combine(appDir, "node_modules", ".hdl-viewer-deps"); } }

    string DependencyHash()
    {
        var sb = new StringBuilder();
        foreach (string name in new[] { "package.json", "package-lock.json" })
        {
            string p = Path.Combine(appDir, name);
            if (File.Exists(p)) sb.Append(File.ReadAllText(p));
        }
        using (var sha = SHA1.Create())
            return BitConverter.ToString(sha.ComputeHash(Encoding.UTF8.GetBytes(sb.ToString()))).Replace("-", "");
    }

    bool DependenciesCurrent()
    {
        return File.Exists(Path.Combine(appDir, "node_modules", "vite", "bin", "vite.js"))
            && File.Exists(StampFile)
            && File.ReadAllText(StampFile).Trim() == DependencyHash();
    }

    bool EnsureDependencies()
    {
        return DependenciesCurrent() || InstallDependencies();
    }

    bool InstallDependencies()
    {
        string npm = Path.Combine(Path.GetDirectoryName(nodeExe), "npm.cmd");
        if (!File.Exists(npm)) npm = Util.FindOnPath("npm.cmd") ?? "npm.cmd";

        int code = Util.RunInConsole("Installing HDL Viewer dependencies",
            "echo Installing the HDL Viewer dependencies (only needed the first time or after an update)... & echo. & call \"" + npm + "\" install",
            appDir);
        if (code != 0)
        {
            Util.Error("Installing the dependencies failed (npm install, exit code " + code + ").\n\nCheck your internet connection and try again.");
            return false;
        }
        File.WriteAllText(StampFile, DependencyHash()); // after install: npm may rewrite package-lock.json
        return true;
    }

    // A "git pull" while the launcher runs can add packages: Vite reloads the new code
    // by itself but not the new packages, so the page breaks ("Failed to resolve import").
    // Watch package*.json and, when their hash changes, stop the server, run npm install
    // (Vite keeps files such as esbuild.exe locked) and start it again.
    void WatchDependencies()
    {
        depsTimer = new System.Windows.Forms.Timer();
        depsTimer.Interval = 2000; // let git/npm finish writing both files
        depsTimer.Tick += delegate { depsTimer.Stop(); OnDependenciesChanged(); };

        depsWatcher = new FileSystemWatcher(appDir, "package*.json");
        depsWatcher.NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.FileName | NotifyFilters.Size;
        depsWatcher.Changed += delegate { PokeDepsTimer(); };
        depsWatcher.Created += delegate { PokeDepsTimer(); };
        depsWatcher.Renamed += delegate { PokeDepsTimer(); };
        depsWatcher.EnableRaisingEvents = true;
    }

    // Called on the watcher's thread: (re)start the timer on the UI thread.
    void PokeDepsTimer()
    {
        if (quitting) return;
        ui.BeginInvoke((MethodInvoker)delegate
        {
            depsTimer.Stop();
            depsTimer.Start();
        });
    }

    void OnDependenciesChanged()
    {
        if (quitting || updatingDeps || server == null) return;
        bool current;
        try { current = DependenciesCurrent(); }
        catch (IOException) { depsTimer.Start(); return; } // still being written: try again later
        if (current) return;

        updatingDeps = true;
        try
        {
            tray.ShowBalloonTip(3000, Program.AppName, "package.json changed: updating the dependencies…", ToolTipIcon.Info);
            if (RestartServer(server.Root, InstallDependencies))
                tray.ShowBalloonTip(3000, Program.AppName, "Dependencies updated. The page reloads by itself.", ToolTipIcon.Info);
        }
        finally
        {
            updatingDeps = false;
        }
    }

    // ---------- server ----------

    Server StartServer(string root, int port)
    {
        var s = new Server(nodeExe, appDir, root, port, Settings.LogPath);
        if (!s.WaitUntilReady(TimeSpan.FromSeconds(60)))
        {
            string tail = Util.Tail(Settings.LogPath, 15);
            s.Stop();
            Util.Error("The HDL Viewer server did not start.\n\n" + tail + "\n\nFull log: " + Settings.LogPath);
            return null;
        }
        settings.Port = port;
        settings.Save();
        s.Exited += OnServerExited;
        return s;
    }

    void OnServerExited(Server s)
    {
        ui.BeginInvoke((MethodInvoker)delegate
        {
            if (quitting || s != server) return;
            string tail = Util.Tail(Settings.LogPath, 15);
            Util.Error("The HDL Viewer server stopped unexpectedly.\n\n" + tail + "\n\nFull log: " + Settings.LogPath);
            Quit();
        });
    }

    void ChangeFolder()
    {
        string root = AskRoot(server.Root);
        if (root == null || string.Equals(root, server.Root, StringComparison.OrdinalIgnoreCase)) return;
        if (RestartServer(root, null))
            tray.ShowBalloonTip(3000, Program.AppName, "Now showing " + root, ToolTipIcon.Info);
    }

    /// Stops the server, runs whileStopped (if given) and starts the server again on
    /// the same port when it is free. On failure it quits the launcher and returns false.
    bool RestartServer(string root, Func<bool> whileStopped)
    {
        int port = server.Port;
        Server old = server;
        server = null; // so that OnServerExited ignores this stop
        old.Stop();
        if (whileStopped != null && !whileStopped()) { Quit(); return false; }
        Util.WaitPortFree(port, TimeSpan.FromSeconds(5));
        server = StartServer(root, Util.IsPortInUse(port) ? Util.FreePort(FirstPort) : port);
        if (server == null) { Quit(); return false; }
        UpdateTrayText();
        // An open tab reconnects and reloads by itself; open one if the port changed.
        if (server.Port != port) Util.OpenBrowser(server.Port);
        return true;
    }

    // ---------- tray ----------

    void CreateTray()
    {
        var menu = new ContextMenuStrip();
        var open = new ToolStripMenuItem("Open in browser", null, delegate { Util.OpenBrowser(server.Port); });
        open.Font = new Font(open.Font, FontStyle.Bold);
        menu.Items.Add(open);
        menu.Items.Add(new ToolStripMenuItem("Change HDL folder…", null, delegate { ChangeFolder(); }));
        menu.Items.Add(new ToolStripMenuItem("Show HDL folder in Explorer", null, delegate { Util.Open(server.Root); }));
        menu.Items.Add(new ToolStripMenuItem("Show server log", null, delegate { Util.Open(Settings.LogPath); }));
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add(new ToolStripMenuItem("Quit HDL Viewer", null, delegate { Quit(); }));

        tray = new NotifyIcon();
        using (var ico = typeof(Launcher).Assembly.GetManifestResourceStream("HdlViewer.ico"))
            tray.Icon = new Icon(ico, SystemInformation.SmallIconSize); // the real 16px image, not a scaled 32px one
        tray.ContextMenuStrip = menu;
        tray.DoubleClick += delegate { Util.OpenBrowser(server.Port); };
        tray.Visible = true;
        UpdateTrayText();
    }

    void UpdateTrayText()
    {
        string text = Program.AppName + " · localhost:" + server.Port + "\n" + Path.GetFileName(server.Root.TrimEnd('\\'));
        tray.Text = text.Length > 63 ? text.Substring(0, 63) : text;
    }

    void Quit()
    {
        quitting = true;
        if (depsWatcher != null) depsWatcher.Dispose();
        if (depsTimer != null) depsTimer.Stop();
        if (tray != null) tray.Visible = false;
        if (server != null) server.Stop();
        settings.Port = 0;
        settings.Save();
        Application.Exit();
    }
}

/// The Vite dev server, run as "node vite.js" inside a job object so that it
/// (and any child, e.g. esbuild) dies with the launcher, even if the launcher crashes.
sealed class Server
{
    public readonly int Port;
    public readonly string Root;
    public event Action<Server> Exited;
    readonly Process process;
    readonly IntPtr job;
    readonly StreamWriter log;

    public Server(string nodeExe, string appDir, string root, int port, string logPath)
    {
        Port = port;
        Root = root;
        Directory.CreateDirectory(Path.GetDirectoryName(logPath));
        log = new StreamWriter(new FileStream(logPath, FileMode.Create, FileAccess.Write, FileShare.ReadWrite), new UTF8Encoding(false));
        log.AutoFlush = true;
        log.WriteLine("HDL folder: " + root);

        var psi = new ProcessStartInfo(nodeExe,
            "\"" + Path.Combine(appDir, "node_modules", "vite", "bin", "vite.js") + "\" --port " + port + " --strictPort");
        psi.WorkingDirectory = appDir;
        psi.UseShellExecute = false;
        psi.CreateNoWindow = true;
        psi.RedirectStandardOutput = true;
        psi.RedirectStandardError = true;
        psi.StandardOutputEncoding = Encoding.UTF8;
        psi.StandardErrorEncoding = Encoding.UTF8;
        psi.EnvironmentVariables["HDL_ROOT"] = root;
        psi.EnvironmentVariables["NO_COLOR"] = "1";

        process = new Process();
        process.StartInfo = psi;
        process.EnableRaisingEvents = true;
        process.OutputDataReceived += OnLine;
        process.ErrorDataReceived += OnLine;
        process.Exited += delegate
        {
            var h = Exited;
            if (h != null) h(this);
        };
        process.Start();
        job = Job.KillOnClose(process);
        process.BeginOutputReadLine();
        process.BeginErrorReadLine();
    }

    void OnLine(object sender, DataReceivedEventArgs e)
    {
        if (e.Data == null) return;
        lock (log)
        {
            try { log.WriteLine(e.Data); } catch (ObjectDisposedException) { }
        }
    }

    public bool WaitUntilReady(TimeSpan timeout)
    {
        var watch = Stopwatch.StartNew();
        while (watch.Elapsed < timeout)
        {
            if (process.HasExited) return false;
            if (Util.IsPortInUse(Port)) return true;
            Thread.Sleep(200);
        }
        return false;
    }

    public void Stop()
    {
        Job.Close(job);
        try { process.WaitForExit(5000); } catch (InvalidOperationException) { }
        lock (log) log.Dispose();
    }
}

static class Job
{
    [StructLayout(LayoutKind.Sequential)]
    struct BasicLimits
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    struct IoCounters { public ulong R, W, O, RB, WB, OB; }

    [StructLayout(LayoutKind.Sequential)]
    struct ExtendedLimits
    {
        public BasicLimits Basic;
        public IoCounters Io;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr attrs, string name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int infoClass, ref ExtendedLimits info, int size);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr process);
    [DllImport("kernel32.dll")] static extern bool TerminateJobObject(IntPtr job, uint exitCode);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);

    const int ExtendedLimitInformation = 9;
    const uint KillOnJobClose = 0x2000;

    public static IntPtr KillOnClose(Process p)
    {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        var info = new ExtendedLimits();
        info.Basic.LimitFlags = KillOnJobClose;
        SetInformationJobObject(job, ExtendedLimitInformation, ref info, Marshal.SizeOf(typeof(ExtendedLimits)));
        AssignProcessToJobObject(job, p.Handle);
        return job;
    }

    public static void Close(IntPtr job)
    {
        if (job == IntPtr.Zero) return;
        TerminateJobObject(job, 0);
        CloseHandle(job);
    }
}

/// Remembered choices, in %LOCALAPPDATA%\HDL Viewer (outside the repository).
sealed class Settings
{
    public static readonly string Dir = Path.Combine(
        Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HDL Viewer");
    static readonly string FilePath = Path.Combine(Dir, "settings.txt");
    public static readonly string LogPath = Path.Combine(Dir, "server.log");

    public string Root;
    public int Port;

    public static Settings Load()
    {
        var s = new Settings();
        try
        {
            foreach (string line in File.ReadAllLines(FilePath))
            {
                int eq = line.IndexOf('=');
                if (eq < 0) continue;
                string key = line.Substring(0, eq).Trim(), value = line.Substring(eq + 1).Trim();
                if (key == "root") s.Root = value;
                else if (key == "port") int.TryParse(value, out s.Port);
            }
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
        return s;
    }

    public void Save()
    {
        try
        {
            Directory.CreateDirectory(Dir);
            File.WriteAllLines(FilePath, new[] { "root=" + (Root ?? ""), "port=" + Port });
        }
        catch (IOException) { }
        catch (UnauthorizedAccessException) { }
    }
}

static class Util
{
    public static void Error(string message)
    {
        MessageBox.Show(message, Program.AppName, MessageBoxButtons.OK, MessageBoxIcon.Error);
    }

    public static void Open(string target)
    {
        try { Process.Start(new ProcessStartInfo(target) { UseShellExecute = true }); }
        catch (Exception e) { Error("Cannot open " + target + "\n\n" + e.Message); }
    }

    public static void OpenBrowser(int port)
    {
        Open("http://localhost:" + port + "/");
    }

    public static string FindOnPath(string exe)
    {
        string path = Environment.GetEnvironmentVariable("PATH") ?? "";
        foreach (string dir in path.Split(';'))
        {
            if (dir.Trim().Length == 0) continue;
            try
            {
                string p = Path.Combine(Environment.ExpandEnvironmentVariables(dir.Trim().Trim('"')), exe);
                if (File.Exists(p)) return p;
            }
            catch (ArgumentException) { }
        }
        return null;
    }

    public static string FindNode()
    {
        string node = FindOnPath("node.exe");
        if (node != null) return node;
        string pf = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe");
        return File.Exists(pf) ? pf : null;
    }

    public static int NodeMajor(string node)
    {
        try
        {
            var psi = new ProcessStartInfo(node, "-v");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            using (var p = Process.Start(psi))
            {
                string v = p.StandardOutput.ReadToEnd().Trim().TrimStart('v');
                p.WaitForExit();
                int major;
                return int.TryParse(v.Split('.')[0], out major) ? major : 0;
            }
        }
        catch (Exception) { return 0; }
    }

    /// Reloads PATH from the registry, so that a program installed just now is found.
    public static void RefreshPath()
    {
        string machine = Environment.GetEnvironmentVariable("PATH", EnvironmentVariableTarget.Machine) ?? "";
        string user = Environment.GetEnvironmentVariable("PATH", EnvironmentVariableTarget.User) ?? "";
        Environment.SetEnvironmentVariable("PATH", machine + ";" + user);
    }

    /// Runs a command in a visible console window and waits for it. On failure the
    /// window stays open until a key is pressed, so the error can be read.
    public static int RunInConsole(string title, string command, string workDir)
    {
        string script = "title HDL Viewer - " + title + " & " + command +
                        " & if errorlevel 1 (echo. & echo Something went wrong: see the messages above. & pause & exit /b 1)";
        var psi = new ProcessStartInfo(Path.Combine(Environment.SystemDirectory, "cmd.exe"), "/d /s /c \"" + script + "\"");
        psi.UseShellExecute = false;
        psi.WorkingDirectory = workDir;
        using (var p = Process.Start(psi))
        {
            p.WaitForExit();
            return p.ExitCode;
        }
    }

    static bool CanConnect(IPAddress address, int port)
    {
        try
        {
            using (var c = new TcpClient(address.AddressFamily))
            {
                var ar = c.BeginConnect(address, port, null, null);
                if (!ar.AsyncWaitHandle.WaitOne(300)) return false;
                c.EndConnect(ar);
                return true;
            }
        }
        catch (SocketException) { return false; }
    }

    public static bool IsPortInUse(int port)
    {
        return CanConnect(IPAddress.Loopback, port) || CanConnect(IPAddress.IPv6Loopback, port);
    }

    public static int FreePort(int first)
    {
        for (int p = first; p < first + 100; p++)
            if (!IsPortInUse(p)) return p;
        throw new Exception("No free port found between " + first + " and " + (first + 99) + ".");
    }

    public static void WaitPortFree(int port, TimeSpan timeout)
    {
        var watch = Stopwatch.StartNew();
        while (watch.Elapsed < timeout && IsPortInUse(port)) Thread.Sleep(100);
    }

    public static string Tail(string file, int lines)
    {
        try
        {
            using (var fs = new FileStream(file, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete))
            using (var r = new StreamReader(fs))
            {
                var all = new List<string>(r.ReadToEnd().Split(new[] { "\r\n", "\n" }, StringSplitOptions.None));
                while (all.Count > 0 && all[all.Count - 1].Trim().Length == 0) all.RemoveAt(all.Count - 1);
                return string.Join("\n", all.GetRange(Math.Max(0, all.Count - lines), Math.Min(lines, all.Count)));
            }
        }
        catch (Exception) { return "(no log)"; }
    }
}
