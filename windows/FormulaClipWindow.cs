using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class FormulaClipWindow : Form
{
    private const string RuntimeDownload = "https://developer.microsoft.com/microsoft-edge/webview2/#download";
    private readonly string home;
    private readonly Uri address;
    private readonly Action<string> saveError;
    private readonly Label status;
    private readonly FlowLayoutPanel actions;
    private readonly Button download;
    private WebView2 browser;
    private static bool loaderReady;

    public FormulaClipWindow(string home, string address, Icon icon, Action<string> saveError)
    {
        this.home = home;
        this.address = new Uri(address);
        this.saveError = saveError;
        Text = "公式快贴";
        Icon = icon;
        StartPosition = FormStartPosition.CenterScreen;
        Rectangle workArea = Screen.FromPoint(Cursor.Position).WorkingArea;
        ClientSize = new Size(Math.Min(1120, workArea.Width - 50), Math.Min(850, workArea.Height - 70));
        MinimumSize = new Size(400, 360);
        BackColor = Color.FromArgb(246, 247, 249);
        Font = new Font("Microsoft YaHei UI", 10F);

        status = new Label { Dock = DockStyle.Fill, TextAlign = ContentAlignment.MiddleCenter, Padding = new Padding(24), Text = "正在打开公式快贴…" };
        actions = new FlowLayoutPanel { Dock = DockStyle.Bottom, Height = 58, Padding = new Padding(12, 6, 12, 6), FlowDirection = FlowDirection.RightToLeft, Visible = false };
        Button retry = new Button { Text = "重试", AutoSize = true };
        retry.Click += async delegate { await LoadPage(); };
        download = new Button { Text = "下载 WebView2", AutoSize = true };
        download.Click += delegate { Process.Start(new ProcessStartInfo(RuntimeDownload) { UseShellExecute = true }).Dispose(); };
        actions.Controls.Add(retry);
        actions.Controls.Add(download);
        Controls.Add(status);
        Controls.Add(actions);
        Shown += async delegate { await LoadPage(); };
    }

    public void Open()
    {
        if (!Visible) Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }

    protected override void OnFormClosing(FormClosingEventArgs args)
    {
        if (args.CloseReason == CloseReason.UserClosing)
        {
            args.Cancel = true;
            Hide();
        }
        base.OnFormClosing(args);
    }

    private async Task LoadPage()
    {
        actions.Hide();
        status.Text = "正在打开公式快贴…";
        status.Show();
        if (browser != null) browser.Dispose();
        try
        {
            if (!loaderReady)
            {
                CoreWebView2Environment.SetLoaderDllFolderPath(PrepareLoader(home));
                loaderReady = true;
            }

            browser = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = BackColor };
            Controls.Add(browser);
            browser.SendToBack();
            var environment = await CoreWebView2Environment.CreateAsync(null, Path.Combine(home, ".runtime", "WebView2Profile"));
            await browser.EnsureCoreWebView2Async(environment);
            if (IsDisposed) return;

            CoreWebView2 view = browser.CoreWebView2;
            view.Settings.AreBrowserAcceleratorKeysEnabled = false;
            view.Settings.AreDevToolsEnabled = false;
            view.Settings.IsStatusBarEnabled = false;
            view.Settings.IsWebMessageEnabled = false;
            view.NavigationStarting += delegate(object sender, CoreWebView2NavigationStartingEventArgs args)
            {
                Uri destination;
                args.Cancel = !Uri.TryCreate(args.Uri, UriKind.Absolute, out destination)
                    || destination.GetLeftPart(UriPartial.Authority) != address.GetLeftPart(UriPartial.Authority);
            };
            view.NewWindowRequested += delegate(object sender, CoreWebView2NewWindowRequestedEventArgs args) { args.Handled = true; };
            view.NavigationCompleted += delegate(object sender, CoreWebView2NavigationCompletedEventArgs args)
            {
                if (args.IsSuccess) status.Hide();
                else if (args.WebErrorStatus != CoreWebView2WebErrorStatus.OperationCanceled) ShowLoadError("本机页面加载失败，请重试。", args.WebErrorStatus.ToString(), false);
            };
            browser.Source = address;
        }
        catch (WebView2RuntimeNotFoundException error)
        {
            ShowLoadError("需要安装 Microsoft Edge WebView2 运行时。安装后点击重试。", error.Message, true);
        }
        catch (Exception error)
        {
            if (!IsDisposed) ShowLoadError("无法加载公式快贴。请重试，或退出托盘后重新打开。", error.Message, false);
        }
    }

    private void ShowLoadError(string message, string detail, bool missingRuntime)
    {
        saveError(detail);
        status.Text = message;
        status.Show();
        download.Visible = missingRuntime;
        actions.Show();
    }

    private static string PrepareLoader(string home)
    {
        string architecture = !Environment.Is64BitProcess ? "x86"
            : String.Equals(Environment.GetEnvironmentVariable("PROCESSOR_ARCHITECTURE"), "ARM64", StringComparison.OrdinalIgnoreCase) ? "arm64" : "x64";
        string folder = Path.Combine(home, ".runtime", "WebView2Loader", architecture);
        Directory.CreateDirectory(folder);
        string loader = Path.Combine(folder, "WebView2Loader.dll");
        byte[] contents = FormulaClipLauncher.ReadBinaryResource("FormulaClip.WebView2." + architecture + ".dll");
        if (!File.Exists(loader) || !File.ReadAllBytes(loader).SequenceEqual(contents)) File.WriteAllBytes(loader, contents);
        return folder;
    }
}
