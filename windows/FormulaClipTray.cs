using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Imaging;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;

internal sealed class FormulaClipTray : ApplicationContext
{
    private readonly string home;
    private readonly string url;
    private readonly Action open;
    private readonly Action<string> saveError;
    private readonly NotifyIcon tray;
    private readonly HotkeyWindow window;
    private readonly EventWaitHandle showEvent;
    private readonly System.Windows.Forms.Timer heartbeat;
    private readonly System.Windows.Forms.Timer capture;
    private readonly System.Windows.Forms.Timer reopen;
    private bool busy;
    private bool heartbeatBusy;
    private bool exiting;
    private uint initialSequence;
    private DateTime captureStarted;
    private DateTime screenshotRequested;
    private bool snipLaunched;
    private bool pasteRegistered;
    private bool snipRegistered;
    private QuickNotice notice;

    [DllImport("user32.dll", SetLastError = true)] private static extern bool RegisterHotKey(IntPtr handle, int id, uint modifiers, uint key);
    [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr handle, int id);
    [DllImport("user32.dll")] private static extern uint GetClipboardSequenceNumber();
    [DllImport("user32.dll")] private static extern short GetAsyncKeyState(int key);

    public FormulaClipTray(string dataHome, string address, string identity, Action openWindow, Action<string> onError, bool quiet, Icon icon = null)
    {
        home = dataHome; url = address; open = openWindow; saveError = onError;
        window = new HotkeyWindow(HandleHotkey, delegate { ExitThread(); });
        window.CreateHandle(new CreateParams { Caption = "FormulaClip.Hotkeys." + identity, Parent = new IntPtr(-3) });
        pasteRegistered = RegisterHotKey(window.Handle, 1, 0x4003, (uint)Keys.V);
        snipRegistered = RegisterHotKey(window.Handle, 2, 0x4003, (uint)Keys.S);
        ContextMenuStrip menu = new ContextMenuStrip();
        menu.Items.Add("打开公式快贴", null, delegate { open(); });
        menu.Items.Add("识别剪贴板截图  Ctrl+Alt+V", null, delegate { HandleHotkey(1); });
        menu.Items.Add("截图后自动识别  Ctrl+Alt+S", null, delegate { HandleHotkey(2); });
        menu.Items.Add("取消等待截图", null, delegate { CancelCapture(false); });
        menu.Items.Add(new ToolStripSeparator());
        menu.Items.Add("退出后台快捷键", null, delegate { ExitThread(); });
        tray = new NotifyIcon { Icon = icon ?? SystemIcons.Application, Text = "公式快贴 · Ctrl+Alt+V 识别截图", ContextMenuStrip = menu, Visible = true };
        tray.DoubleClick += delegate { open(); };
        showEvent = new EventWaitHandle(false, EventResetMode.AutoReset, "Local\\FormulaClip-Show-" + identity);
        reopen = new System.Windows.Forms.Timer { Interval = 300 };
        reopen.Tick += delegate { if (showEvent.WaitOne(0)) open(); };
        reopen.Start();
        capture = new System.Windows.Forms.Timer { Interval = 180 };
        capture.Tick += CheckCapture;
        heartbeat = new System.Windows.Forms.Timer { Interval = 15000 };
        heartbeat.Tick += delegate { SendHeartbeat(); };
        heartbeat.Start();
        WriteStatus("ready", null);
        SendHeartbeat();
        if (!pasteRegistered || !snipRegistered)
            ShowNotice("部分快捷键已被占用", "请退出占用快捷键的软件后重开。托盘右键菜单仍可识别截图。", true);
        else if (!quiet) ShowNotice("全局快捷键已就绪", "截图后 Ctrl+Alt+V 识别；Ctrl+Alt+S 框选后自动识别。", false);
    }

    private void HandleHotkey(int id)
    {
        if (exiting) return;
        if (busy) { ShowNotice("正在识别", "上一张公式仍在处理，请稍候。", false); return; }
        if (id == 1)
        {
            CancelCapture(true);
            TryRecognizeClipboard(false);
        }
        else if (id == 2)
        {
            if (capture.Enabled) { CancelCapture(false); return; }
            initialSequence = GetClipboardSequenceNumber();
            captureStarted = DateTime.UtcNow;
            screenshotRequested = DateTime.UtcNow.AddMilliseconds(220);
            snipLaunched = false;
            GetAsyncKeyState((int)Keys.Escape);
            capture.Start();
            tray.Text = "公式快贴 · 正在等待本次截图";
            WriteStatus("waiting", null);
        }
    }

    private void CheckCapture(object sender, EventArgs args)
    {
        if ((GetAsyncKeyState((int)Keys.Escape) & 0x8001) != 0 || DateTime.UtcNow - captureStarted > TimeSpan.FromSeconds(90)) { CancelCapture(false); return; }
        if (!snipLaunched)
        {
            if (DateTime.UtcNow < screenshotRequested || (GetAsyncKeyState((int)Keys.ControlKey) & 0x8000) != 0 || (GetAsyncKeyState((int)Keys.Menu) & 0x8000) != 0) return;
            try { Process.Start(new ProcessStartInfo("ms-screenclip:") { UseShellExecute = true }); snipLaunched = true; }
            catch { CancelCapture(true); ShowNotice("无法打开系统截图", "可先用 Win+Shift+S 截图，再按 Ctrl+Alt+V。", true); }
            return;
        }
        if (GetClipboardSequenceNumber() != initialSequence) TryRecognizeClipboard(true);
    }

    private void CancelCapture(bool silent)
    {
        if (!capture.Enabled) return;
        capture.Stop(); tray.Text = "公式快贴 · Ctrl+Alt+V 识别截图";
        WriteStatus("cancelled", null);
        if (!silent) ShowNotice("已取消等待截图", "这次不会发送图片。截图后也可按 Ctrl+Alt+V 识别。", false);
    }

    private void TryRecognizeClipboard(bool waiting)
    {
        string image;
        uint sequence = GetClipboardSequenceNumber();
        try
        {
            using (Image snapshot = Clipboard.GetImage())
            {
                if (snapshot == null)
                {
                    if (!waiting) ShowNotice("剪贴板里没有图片", "先用 Win+Shift+S 截图，再按 Ctrl+Alt+V。", true);
                    return;
                }
                using (MemoryStream memory = new MemoryStream())
                {
                    snapshot.Save(memory, ImageFormat.Png);
                    if (memory.Length > 12 * 1024 * 1024) throw new InvalidOperationException("图片超过 12 MB，请只截取公式区域。");
                    image = "data:image/png;base64," + Convert.ToBase64String(memory.ToArray());
                }
            }
            if (sequence != GetClipboardSequenceNumber()) return;
        }
        catch (ExternalException) { if (!waiting) ShowNotice("剪贴板暂时被占用", "请稍后再按一次 Ctrl+Alt+V。", true); return; }
        catch (Exception error) { CancelCapture(true); ShowNotice("无法读取截图", error.Message, true); return; }
        CancelCapture(true);
        busy = true;
        tray.Text = "公式快贴 · 正在识别截图…";
        WriteStatus("working", null);
        Task.Factory.StartNew(delegate
        {
            Dictionary<string, object> result = null;
            string failure = null;
            try { result = Request("desktop-recognize", new { image = image, clipboardSequence = sequence }, 90000); }
            catch (Exception error) { failure = error.Message; }
            if (exiting) return;
            window.OnUi(delegate
            {
                busy = false; tray.Text = "公式快贴 · Ctrl+Alt+V 识别截图";
                if (failure != null) { ShowNotice("识别未完成", failure, true); WriteStatus("error", failure); }
                else
                {
                    bool copied = result.ContainsKey("copied") && (bool)result["copied"];
                    bool copyFailed = result.ContainsKey("copyFailed") && (bool)result["copyFailed"];
                    string message = copied ? "公式已复制，直接 Ctrl+V 粘贴。点击可查看结果。"
                        : copyFailed ? "公式已识别，但剪贴板暂时被占用。点击查看并复制。"
                        : "检测到你复制了其他内容，已保留。点击查看并复制公式。";
                    ShowNotice(copied ? "公式已识别并复制" : "公式识别完成", message, false);
                    WriteStatus(copied ? "copied" : "done", null);
                }
            });
        });
    }

    private Dictionary<string, object> Request(string route, object body, int timeout)
    {
        JavaScriptSerializer serializer = new JavaScriptSerializer { MaxJsonLength = 20000000 };
        byte[] bytes = Encoding.UTF8.GetBytes(serializer.Serialize(body));
        HttpWebRequest request = (HttpWebRequest)WebRequest.Create(url + "/api/" + route);
        request.Proxy = null; request.Method = "POST"; request.ContentType = "application/json";
        request.Timeout = timeout; request.ReadWriteTimeout = timeout; request.Headers["X-Formula-Clip"] = "1";
        request.ContentLength = bytes.Length;
        try
        {
            using (Stream stream = request.GetRequestStream()) stream.Write(bytes, 0, bytes.Length);
            using (WebResponse response = request.GetResponse())
            using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                return serializer.Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
        }
        catch (WebException error)
        {
            if (error.Response != null)
            {
                using (WebResponse response = error.Response)
                using (StreamReader reader = new StreamReader(response.GetResponseStream(), Encoding.UTF8))
                {
                    Dictionary<string, object> parsed = serializer.Deserialize<Dictionary<string, object>>(reader.ReadToEnd());
                    if (parsed.ContainsKey("error")) throw new IOException((string)parsed["error"]);
                }
            }
            throw new IOException("本机服务未连接或请求超时，请重新打开公式快贴。");
        }
    }

    private void SendHeartbeat()
    {
        if (heartbeatBusy || exiting) return;
        heartbeatBusy = true;
        Task.Factory.StartNew(delegate
        {
            try { Request("desktop-heartbeat", new { paste = pasteRegistered, snip = snipRegistered }, 3000); }
            catch { }
            finally { heartbeatBusy = false; }
        });
    }

    private void ShowNotice(string title, string message, bool error)
    {
        if (exiting) return;
        if (notice != null) notice.Close();
        notice = new QuickNotice(title, message, error, open);
        notice.Show();
    }

    private void WriteStatus(string status, string error)
    {
        try
        {
            string folder = Path.Combine(home, ".runtime");
            Directory.CreateDirectory(folder);
            JavaScriptSerializer json = new JavaScriptSerializer();
            File.WriteAllText(Path.Combine(folder, "desktop.json"), json.Serialize(new { pid = Process.GetCurrentProcess().Id, handle = window.Handle.ToInt64(), paste = pasteRegistered, snip = snipRegistered, status = status, error = error }), Encoding.UTF8);
        }
        catch { }
    }

    protected override void ExitThreadCore()
    {
        exiting = true; capture.Stop(); heartbeat.Stop(); reopen.Stop();
        UnregisterHotKey(window.Handle, 1); UnregisterHotKey(window.Handle, 2);
        if (notice != null) notice.Close();
        tray.Visible = false; tray.Dispose();
        try { Request("desktop-heartbeat", new { active = false, paste = false, snip = false }, 2000); } catch { }
        WriteStatus("exited", null);
        window.DestroyHandle(); showEvent.Dispose(); capture.Dispose(); heartbeat.Dispose(); reopen.Dispose();
        base.ExitThreadCore();
    }

    private sealed class HotkeyWindow : NativeWindow
    {
        private readonly Action<int> action;
        private readonly Action exit;
        private readonly Queue<Action> queued = new Queue<Action>();
        public HotkeyWindow(Action<int> callback, Action close) { action = callback; exit = close; }
        [DllImport("user32.dll")] private static extern bool PostMessage(IntPtr hwnd, int message, IntPtr w, IntPtr l);
        public void OnUi(Action callback) { lock (queued) { queued.Enqueue(callback); } PostMessage(Handle, 0x8001, IntPtr.Zero, IntPtr.Zero); }
        protected override void WndProc(ref Message message)
        {
            if (message.Msg == 0x0312) action(message.WParam.ToInt32());
            else if (message.Msg == 0x0010) exit();
            else if (message.Msg == 0x8001) { Action next; lock (queued) { next = queued.Dequeue(); } next(); }
            else base.WndProc(ref message);
        }
    }
}

internal sealed class QuickNotice : Form
{
    private readonly System.Windows.Forms.Timer timer;
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams { get { CreateParams cp = base.CreateParams; cp.ExStyle |= 0x08000080; return cp; } }
    public QuickNotice(string title, string message, bool error, Action open)
    {
        Text = "公式快贴通知"; FormBorderStyle = FormBorderStyle.None; ShowInTaskbar = false;
        TopMost = true; StartPosition = FormStartPosition.Manual; BackColor = Color.FromArgb(246, 248, 255);
        ClientSize = new Size(366, 100); Font = new Font("Microsoft YaHei UI", 9F);
        Rectangle area = Screen.FromPoint(Cursor.Position).WorkingArea;
        Location = new Point(area.Right - Width - 20, area.Bottom - Height - 20);
        Label caption = new Label { Left = 16, Top = 15, Width = 330, Height = 24, Text = title, ForeColor = error ? Color.FromArgb(165, 70, 60) : Color.FromArgb(53, 79, 183), Font = new Font(Font, FontStyle.Bold) };
        Label body = new Label { Left = 16, Top = 42, Width = 330, Height = 48, Text = message, ForeColor = Color.FromArgb(65, 76, 98) };
        Controls.Add(caption); Controls.Add(body);
        EventHandler click = delegate { open(); Close(); };
        Click += click; caption.Click += click; body.Click += click;
        timer = new System.Windows.Forms.Timer { Interval = 5000 };
        timer.Tick += delegate { Close(); }; timer.Start();
    }
    protected override void OnFormClosed(FormClosedEventArgs args) { timer.Stop(); timer.Dispose(); base.OnFormClosed(args); }
}
