using System;
using System.IO;
using System.Diagnostics;
using System.ServiceProcess;
using System.Drawing;
using System.Windows.Forms;

[assembly: System.Reflection.AssemblyVersion("0.7.5.0")]
[assembly: System.Reflection.AssemblyFileVersion("0.7.5.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("0.7.5")]

class MoonFox : ServiceBase {
    static readonly string root = AppDomain.CurrentDomain.BaseDirectory;
    Process child;
    MoonFox() { ServiceName = "MoonFoxMonitor"; }
    void StartServer() {
        var info = new ProcessStartInfo(Path.Combine(root,@"runtime\python\python.exe"),
            "-B moonfox_server.py --no-open --managed");
        info.WorkingDirectory = root;
        info.UseShellExecute = false;
        info.CreateNoWindow = true;
        info.RedirectStandardInput = true;
        child = Process.Start(info);
    }
    void StopServer() {
        if(child==null || child.HasExited) return;
        try { child.StandardInput.Close(); } catch(IOException) {}
        if(!child.WaitForExit(20000)) child.Kill();
        child.Dispose();
    }
    protected override void OnStart(string[] args) {
        StartServer();
        child.Exited += delegate { if(!stopping) Environment.Exit(1); };
        child.EnableRaisingEvents = true;
    }
    volatile bool stopping;
    protected override void OnStop() { stopping=true; StopServer(); }
    static void Open() {
        int port = 8000;
        string path=Path.Combine(root,@"data\local-port.txt");
        if(File.Exists(path)) Int32.TryParse(File.ReadAllText(path),out port);
        Process.Start("http://127.0.0.1:"+port+"/");
    }
    [STAThread]
    static void Main(string[] args) {
        var app = new MoonFox();
        if(!Environment.UserInteractive) { Run(app); return; }
        bool trayOnly = Array.IndexOf(args,"--client")>=0;
        if(!trayOnly) app.StartServer();
        using(var icon = new NotifyIcon()) {
            icon.Icon = SystemIcons.Application;
            icon.Text = "MoonFox monitor";
            icon.ContextMenu = new ContextMenu();
            icon.ContextMenu.MenuItems.Add("Открыть MoonFox",delegate { Open(); });
            icon.ContextMenu.MenuItems.Add(trayOnly?"Закрыть значок":"Остановить и выйти",delegate { Application.Exit(); });
            icon.DoubleClick += delegate { Open(); };
            icon.Visible=true;
            var timer = new Timer {Interval=3000};
            timer.Tick += delegate {
                if(!trayOnly && app.child.HasExited) {
                    timer.Stop();
                    MessageBox.Show("Сервер остановлен. Проверьте порт и журнал MoonFox.");
                    Application.Exit();
                }
            };
            timer.Start();
            try { Application.Run(); }
            finally { icon.Visible=false; app.StopServer(); }
        }
    }
}
