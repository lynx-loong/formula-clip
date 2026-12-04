using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;

internal static class FormulaClipLauncher
{
    private static readonly Assembly CurrentAssembly = Assembly.GetExecutingAssembly();

    [DllImport("user32.dll")]
    private static extern bool AllowSetForegroundWindow(int processId);

    [STAThread]
    private static int Main(string[] args)
    {
        bool managed = Array.IndexOf(args, "--managed-runtime") >= 0;
        bool background = Array.IndexOf(args, "--background") >= 0;
        if (Array.IndexOf(args, "--no-open") >= 0)
        {
            try { PrepareServer(managed, delegate { }); return 0; }
            catch (Exception error) { SaveError(error.Message); return 1; }
        }

        string home = AppHome();
        string identity = Sha256(Encoding.UTF8.GetBytes(Path.GetFullPath(home).ToLowerInvariant())).Substring(0, 16);
        string installed = null;
        using (Mutex mutex = new Mutex(false, "Local\\FormulaClip-Tray-" + identity))
        using (EventWaitHandle show = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\FormulaClip-Show-" + identity))
        {
            bool owns;
            try { owns = mutex.WaitOne(0); } catch (AbandonedMutexException) { owns = true; }
            if (!owns)
            {
                if (!background)
                {
                    TransferActivation(home);
                    show.Set();
                }
                return 0;
            }
            try
            {
                if (String.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("FORMULA_CLIP_HOME")))
                {
                    string target = Path.Combine(home, "FormulaClip.exe");
                    if (!String.Equals(Application.ExecutablePath, target, StringComparison.OrdinalIgnoreCase))
                    {
                        FormulaClipShortcut.Install(Application.ExecutablePath, target);
                        installed = target;
                    }
                    else
                    {
                        try { FormulaClipShortcut.CreateStartMenuEntry(target); }
                        catch (Exception error) { SaveError(error.Message); }
                    }
                }
                if (installed == null)
                {
                    AppDomain.CurrentDomain.AssemblyResolve += ResolveWebViewAssembly;
                    return Run(home, identity, managed, background);
                }
            }
            catch (Exception error) { return ShowStartupError(error); }
            finally { mutex.ReleaseMutex(); }
        }

        // Start from the stable path so Windows groups the window with the same shortcut after upgrades.
        try
        {
            ProcessStartInfo start = new ProcessStartInfo(installed)
            {
                WorkingDirectory = home,
                Arguments = (background ? "--background " : "") + (managed ? "--managed-runtime" : ""),
                UseShellExecute = false
            };
            using (Process process = Process.Start(start)) { }
            return 0;
        }
        catch (Exception error) { return ShowStartupError(error); }
    }

    private static void TransferActivation(string home)
    {
        try
        {
            string info = File.ReadAllText(Path.Combine(home, ".runtime", "desktop.json"));
            var tray = new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string, object>>(info);
            AllowSetForegroundWindow((int)tray["pid"]);
        }
        catch { }
    }

    private static int ShowStartupError(Exception error)
    {
        SaveError(error.Message);
        MessageBox.Show(error.Message, "公式快贴启动未完成", MessageBoxButtons.OK, MessageBoxIcon.Information);
        return 1;
    }

    private static int Run(string home, string identity, bool managed, bool background)
    {
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        using (Icon icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath))
        {
            string address = PrepareWithProgress(managed, icon);
            if (address == null) return 1;
            FormulaClipWindow window = null;
            Action open = delegate
            {
                if (window == null || window.IsDisposed) window = new FormulaClipWindow(home, address, icon, SaveError);
                window.Open();
            };
            try
            {
                using (FormulaClipTray context = new FormulaClipTray(home, address, identity, open, SaveError, background, icon))
                {
                    if (!background) open();
                    Application.Run(context);
                }
            }
            finally { if (window != null) window.Dispose(); }
        }
        return 0;
    }

    private static string PrepareWithProgress(bool managed, Icon icon)
    {
        string address = null;
        using (Form form = new Form())
        {
            form.Text = "公式快贴";
            form.Icon = icon;
            form.ClientSize = new Size(490, 150);
            form.FormBorderStyle = FormBorderStyle.FixedDialog;
            form.MaximizeBox = false;
            form.MinimizeBox = false;
            form.ControlBox = false;
            form.StartPosition = FormStartPosition.CenterScreen;
            form.Font = new Font("Microsoft YaHei UI", 9F);
            Label label = new Label { Left = 24, Top = 25, Width = 440, Height = 48, Text = "正在打开公式快贴…" };
            ProgressBar bar = new ProgressBar { Left = 24, Top = 85, Width = 440, Height = 12, Style = ProgressBarStyle.Marquee, MarqueeAnimationSpeed = 25 };
            form.Controls.Add(label);
            form.Controls.Add(bar);
            form.Shown += delegate
            {
                Task.Factory.StartNew(delegate
                {
                    string failure = null;
                    try
                    {
                        address = PrepareServer(managed, delegate(string message)
                        {
                            if (!form.IsDisposed) { try { form.BeginInvoke((Action)delegate { label.Text = message; }); } catch (InvalidOperationException) { } }
                        });
                    }
                    catch (Exception error) { failure = error.Message; SaveError(failure); }
                    form.BeginInvoke((Action)delegate
                    {
                        if (failure != null) MessageBox.Show(form, failure, "公式快贴启动未完成", MessageBoxButtons.OK, MessageBoxIcon.Information);
                        form.Close();
                    });
                });
            };
            Application.Run(form);
        }
        return address;
    }

    private static Assembly ResolveWebViewAssembly(object sender, ResolveEventArgs args)
    {
        string name = new AssemblyName(args.Name).Name;
        if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
        return Assembly.Load(ReadBinaryResource("FormulaClip.WebView2." + name + ".dll"));
    }

    internal static byte[] ReadBinaryResource(string name)
    {
        using (Stream stream = CurrentAssembly.GetManifestResourceStream(name))
        using (MemoryStream data = new MemoryStream())
        {
            stream.CopyTo(data);
            return data.ToArray();
        }
    }

    private static string AppHome()
    {
        string custom = Environment.GetEnvironmentVariable("FORMULA_CLIP_HOME");
        return String.IsNullOrWhiteSpace(custom)
            ? Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "FormulaClip")
            : Path.GetFullPath(custom);
    }

    private static string ResourceText(string name)
    {
        using (Stream stream = CurrentAssembly.GetManifestResourceStream(name))
        using (StreamReader reader = new StreamReader(stream, Encoding.UTF8)) return reader.ReadToEnd().Trim();
    }

    private static string Sha256(byte[] data)
    {
        using (SHA256 hash = SHA256.Create()) return BitConverter.ToString(hash.ComputeHash(data)).Replace("-", "").ToLowerInvariant();
    }

    private static string PrepareServer(bool managed, Action<string> status)
    {
        string home = AppHome();
        string version = ResourceText("FormulaClip.Version");
        string expected = ResourceText("FormulaClip.PayloadHash");
        byte[] payload = ReadBinaryResource("FormulaClip.Payload");
        if (Sha256(payload) != expected) throw new InvalidDataException("程序文件校验失败，请从 GitHub 重新下载公式快贴。");
        string parent = Path.Combine(home, "app");
        string target = Path.Combine(parent, "v" + version + "-" + expected.Substring(0, 12));
        string ready = Path.Combine(target, ".ready");
        Directory.CreateDirectory(parent);
        using (Mutex mutex = new Mutex(false, "Local\\FormulaClip-Extract-" + expected.Substring(0, 16)))
        {
            bool locked = false;
            try
            {
                try { locked = mutex.WaitOne(120000); } catch (AbandonedMutexException) { locked = true; }
                if (!locked) throw new IOException("另一个窗口仍在准备程序，请稍等后重新打开。");
                if (!File.Exists(ready) || File.ReadAllText(ready) != expected)
                {
                    status("正在准备公式快贴…");
                    string stage = Path.Combine(parent, ".extract-" + Guid.NewGuid().ToString("N"));
                    Directory.CreateDirectory(stage);
                    using (MemoryStream memory = new MemoryStream(payload))
                    using (ZipArchive archive = new ZipArchive(memory, ZipArchiveMode.Read))
                    {
                        foreach (ZipArchiveEntry entry in archive.Entries)
                        {
                            const string prefix = "formula-clip/";
                            if (!entry.FullName.StartsWith(prefix, StringComparison.Ordinal)) throw new InvalidDataException("程序包目录格式不正确。");
                            string relative = entry.FullName.Substring(prefix.Length);
                            if (relative.Length == 0) continue;
                            string output = Path.GetFullPath(Path.Combine(stage, relative));
                            if (!output.StartsWith(stage + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase)) throw new InvalidDataException("程序包包含无效路径。");
                            if (entry.FullName.EndsWith("/", StringComparison.Ordinal)) Directory.CreateDirectory(output);
                            else
                            {
                                Directory.CreateDirectory(Path.GetDirectoryName(output));
                                using (Stream input = entry.Open())
                                using (Stream file = File.Create(output)) input.CopyTo(file);
                            }
                        }
                    }
                    File.WriteAllText(Path.Combine(stage, ".ready"), expected);
                    if (Directory.Exists(target)) throw new IOException("本机程序目录不完整。请在关闭旧窗口后，删除本机 FormulaClip 的 app 子目录，再重新打开。");
                    Directory.Move(stage, target);
                }
            }
            finally { if (locked) mutex.ReleaseMutex(); }
        }
        status("正在检查运行环境…");
        string windows = Environment.GetFolderPath(Environment.SpecialFolder.Windows);
        string psRoot = Path.Combine(windows, "System32", "WindowsPowerShell", "v1.0");
        ProcessStartInfo start = new ProcessStartInfo(Path.Combine(psRoot, "powershell.exe"));
        start.Arguments = "-NoLogo -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + Path.Combine(target, "launch.ps1") + "\" -Silent -NoOpen" + (managed ? " -ManagedRuntime" : "");
        start.WorkingDirectory = target;
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.RedirectStandardOutput = true;
        start.RedirectStandardError = true;
        start.StandardOutputEncoding = Encoding.UTF8;
        start.StandardErrorEncoding = Encoding.UTF8;
        start.EnvironmentVariables["FORMULA_CLIP_DATA_DIR"] = home;
        start.EnvironmentVariables["PSModulePath"] = Path.Combine(psRoot, "Modules");
        using (Process process = Process.Start(start))
        {
            StringBuilder errors = new StringBuilder();
            process.OutputDataReceived += delegate(object sender, DataReceivedEventArgs line) { if (!String.IsNullOrWhiteSpace(line.Data)) status(line.Data); };
            process.ErrorDataReceived += delegate(object sender, DataReceivedEventArgs line) { if (line.Data != null) { lock (errors) { errors.AppendLine(line.Data); } } };
            process.BeginOutputReadLine();
            process.BeginErrorReadLine();
            // The detached server may inherit a pipe handle. Wait for PowerShell, not pipe EOF.
            if (!process.WaitForExit(600000)) { process.Kill(); throw new IOException("运行环境准备超时，请检查网络后重新打开。"); }
            process.CancelOutputRead();
            process.CancelErrorRead();
            string failure;
            lock (errors) { failure = errors.ToString().Trim(); }
            if (process.ExitCode != 0) throw new IOException(failure.Length > 0 ? failure : "启动未完成，请检查网络后重新打开。");
        }
        var info = new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string, object>>(File.ReadAllText(Path.Combine(home, ".runtime", "server.json")));
        string preparedAddress = (string)info["url"];
        Uri address;
        if (!Uri.TryCreate(preparedAddress, UriKind.Absolute, out address) || address.Scheme != "http" || address.Host != "127.0.0.1") throw new IOException("本机服务地址不正确，请重新启动。");
        return preparedAddress;
    }

    private static void SaveError(string message)
    {
        try
        {
            string folder = Path.Combine(AppHome(), ".runtime");
            Directory.CreateDirectory(folder);
            File.WriteAllText(Path.Combine(folder, "launcher-error.log"), message, Encoding.UTF8);
        }
        catch { }
    }
}
