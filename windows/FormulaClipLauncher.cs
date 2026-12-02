using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Security.Cryptography;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using System.Web.Script.Serialization;

internal static class FormulaClipLauncher
{
    private static readonly Assembly CurrentAssembly = Assembly.GetExecutingAssembly();
    private static string preparedRoot;
    private static string preparedAddress;

    [STAThread]
    private static int Main(string[] args)
    {
        if (Array.IndexOf(args, "--no-open") >= 0) return Run(args);
        string identity = Sha256(Encoding.UTF8.GetBytes(Path.GetFullPath(AppHome()).ToLowerInvariant())).Substring(0, 16);
        using (Mutex mutex = new Mutex(false, "Local\\FormulaClip-Tray-" + identity))
        {
            bool owns = false;
            try
            {
                try { owns = mutex.WaitOne(0); } catch (AbandonedMutexException) { owns = true; }
                if (!owns)
                {
                    try { using (EventWaitHandle show = EventWaitHandle.OpenExisting("Local\\FormulaClip-Show-" + identity)) show.Set(); } catch (WaitHandleCannotBeOpenedException) { }
                    return 0;
                }
                return Run(args);
            }
            finally { if (owns) mutex.ReleaseMutex(); }
        }
    }

    private static int Run(string[] args)
    {
        bool noOpen = Array.IndexOf(args, "--no-open") >= 0;
        bool managed = Array.IndexOf(args, "--managed-runtime") >= 0;
        if (noOpen)
        {
            try { return PrepareAndLaunch(true, managed, delegate(string text) { }); }
            catch (Exception error) { SaveError(error.Message); return 1; }
        }
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);
        int result = 1;
        using (Form form = new Form())
        {
            form.Text = "公式快贴";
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
                        result = PrepareAndLaunch(true, managed, delegate(string message)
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
        if (result == 0)
        {
            bool background = Array.IndexOf(args, "--background") >= 0;
            string identity = Sha256(Encoding.UTF8.GetBytes(Path.GetFullPath(AppHome()).ToLowerInvariant())).Substring(0, 16);
            using (FormulaClipTray context = new FormulaClipTray(AppHome(), preparedAddress, identity, OpenWindow, SaveError, background))
            {
                if (!background) OpenWindow();
                Application.Run(context);
            }
        }
        return result;
    }

    private static void OpenWindow()
    {
        try
        {
            string psRoot = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Windows), "System32", "WindowsPowerShell", "v1.0");
            ProcessStartInfo start = new ProcessStartInfo(Path.Combine(psRoot, "powershell.exe"));
            start.Arguments = "-NoLogo -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + Path.Combine(preparedRoot, "launch.ps1") + "\" -Silent";
            start.WorkingDirectory = preparedRoot; start.UseShellExecute = false; start.CreateNoWindow = true;
            start.EnvironmentVariables["FORMULA_CLIP_DATA_DIR"] = AppHome();
            start.EnvironmentVariables["PSModulePath"] = Path.Combine(psRoot, "Modules");
            Process.Start(start).Dispose();
        }
        catch { MessageBox.Show("无法打开主窗口，请退出托盘后重新启动公式快贴。", "公式快贴"); }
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

    private static int PrepareAndLaunch(bool noOpen, bool managed, Action<string> status)
    {
        string home = AppHome();
        string version = ResourceText("FormulaClip.Version");
        string expected = ResourceText("FormulaClip.PayloadHash");
        byte[] payload;
        using (Stream stream = CurrentAssembly.GetManifestResourceStream("FormulaClip.Payload"))
        using (MemoryStream memory = new MemoryStream()) { stream.CopyTo(memory); payload = memory.ToArray(); }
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
        start.Arguments = "-NoLogo -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File \"" + Path.Combine(target, "launch.ps1") + "\" -Silent" + (noOpen ? " -NoOpen" : "") + (managed ? " -ManagedRuntime" : "");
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
        preparedRoot = target;
        var info = new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string, object>>(File.ReadAllText(Path.Combine(home, ".runtime", "server.json")));
        preparedAddress = (string)info["url"];
        Uri address;
        if (!Uri.TryCreate(preparedAddress, UriKind.Absolute, out address) || address.Scheme != "http" || address.Host != "127.0.0.1") throw new IOException("本机服务地址不正确，请重新启动。");
        return 0;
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
