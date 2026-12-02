using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Web.Script.Serialization;
using System.Windows.Forms;

// In-process integration test of the production tray. No keyboard/mouse injection.
internal static class TraySmoke
{
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] private static extern bool RegisterHotKey(IntPtr handle, int id, uint modifiers, uint key);
    [DllImport("user32.dll")] private static extern bool UnregisterHotKey(IntPtr handle, int id);
    private static FormulaClipTray tray;
    private static string home;
    private static string report;
    private static string preview;
    private static string url;
    private static int stage;
    private static DateTime deadline;
    private static IntPtr foreground;
    private static bool changed;
    private static bool completed;
    private static bool refreshedSameImage;
    private static bool copiedDifferentImage;
    private static MethodInfo hotkey = typeof(FormulaClipTray).GetMethod("HandleHotkey", BindingFlags.NonPublic | BindingFlags.Instance);
    private static MethodInfo cancel = typeof(FormulaClipTray).GetMethod("CancelCapture", BindingFlags.NonPublic | BindingFlags.Instance);

    [STAThread]
    private static int Main(string[] args)
    {
        home = args[0]; url = args[1]; report = args[2]; preview = args[3];
        Application.EnableVisualStyles();
        tray = new FormulaClipTray(home, args[1], Guid.NewGuid().ToString("N"), delegate { }, delegate { }, true);
        System.Windows.Forms.Timer timer = new System.Windows.Forms.Timer { Interval = 80 };
        deadline = DateTime.UtcNow.AddSeconds(60);
        timer.Tick += delegate
        {
            try { Tick(); }
            catch (Exception error) { File.WriteAllText(report, new JavaScriptSerializer().Serialize(new { ok = false, error = error.ToString() })); timer.Stop(); tray.ExitThread(); }
        };
        timer.Start();
        Application.Run(tray);
        timer.Dispose(); tray.Dispose();
        return completed ? 0 : 1;
    }

    private static void Image(bool alternate = false)
    {
        using (Bitmap image = new Bitmap(160, 60))
        using (Graphics g = Graphics.FromImage(image))
        { g.Clear(Color.White); g.DrawString(alternate ? "another screenshot" : "x squared", SystemFonts.DefaultFont, Brushes.Black, 15, 20); Clipboard.SetDataObject(image, true, 10, 100); }
    }
    private static void RefreshSameImage()
    {
        using (Image source = Clipboard.GetImage())
        using (Bitmap converted = new Bitmap(source.Width, source.Height, System.Drawing.Imaging.PixelFormat.Format24bppRgb))
        {
            converted.SetResolution(144,144);
            using (Graphics g = Graphics.FromImage(converted))
            { g.Clear(Color.White); g.DrawImage(source,new Rectangle(0,0,source.Width,source.Height),0,0,source.Width,source.Height,GraphicsUnit.Pixel); }
            Clipboard.SetDataObject(converted,true,10,100);
        }
    }
    private static void Assert(bool condition, string message) { if (!condition) throw new InvalidOperationException(message); }
    private static string Status()
    {
        string text = File.ReadAllText(Path.Combine(home, ".runtime", "desktop.json"), Encoding.UTF8);
        return (string)new JavaScriptSerializer().Deserialize<System.Collections.Generic.Dictionary<string, object>>(text)["status"];
    }
    private static int Requests() { return File.Exists(Path.Combine(home,"requests.txt")) ? Int32.Parse(File.ReadAllText(Path.Combine(home,"requests.txt"))) : 0; }
    private static void SetBoxedFormat()
    {
        HttpWebRequest request=(HttpWebRequest)WebRequest.Create(url+"/api/output-format");
        request.Proxy=null;request.Method="POST";request.ContentType="application/json";request.Headers["X-Formula-Clip"]="1";
        byte[] bytes=Encoding.UTF8.GetBytes("{\"format\":\"boxed\"}");request.ContentLength=bytes.Length;
        using(Stream stream=request.GetRequestStream())stream.Write(bytes,0,bytes.Length);
        using(WebResponse response=request.GetResponse()){}
    }
    private static void Tick()
    {
        if (DateTime.UtcNow > deadline) throw new TimeoutException("Tray test stage " + stage);
        if (stage == 0)
        {
            bool pasteFree = RegisterHotKey(IntPtr.Zero, 800, 0x4003, (uint)Keys.V);
            bool snipFree = RegisterHotKey(IntPtr.Zero, 801, 0x4003, (uint)Keys.S);
            if (pasteFree) UnregisterHotKey(IntPtr.Zero,800);
            if (snipFree) UnregisterHotKey(IntPtr.Zero,801);
            Assert(!pasteFree && !snipFree,"Global hotkeys were not registered");
            Image(); foreground = GetForegroundWindow();
            hotkey.Invoke(tray,new object[]{1}); hotkey.Invoke(tray,new object[]{1});
            stage = 1;
        }
        else if (stage == 1 && Status() == "copied")
        {
            Assert(Clipboard.GetText() == "$x^2$","Recognized inline formula not copied");
            Assert(Requests() == 1,"Repeated hotkey caused duplicate API calls");
            Assert(GetForegroundWindow() == foreground,"Completion notification took foreground focus");
            Form notice = (Form)typeof(FormulaClipTray).GetField("notice",BindingFlags.NonPublic|BindingFlags.Instance).GetValue(tray);
            Assert(notice != null && notice.Visible,"Completion notice did not appear");
            using(Bitmap bitmap = new Bitmap(notice.Width,notice.Height)) { notice.DrawToBitmap(bitmap,new Rectangle(Point.Empty,notice.Size)); bitmap.Save(preview); }
            hotkey.Invoke(tray,new object[]{1});
            Assert(Requests() == 1,"Text-only clipboard was sent as an image");
            Image(); hotkey.Invoke(tray,new object[]{1}); stage = 2;
        }
        else if (stage == 2)
        {
            if (!changed && Requests() == 2) { Clipboard.SetText("keep this newer text"); changed = true; }
            if (Status() == "done")
            {
                Assert(changed && Clipboard.GetText() == "keep this newer text","New clipboard text was overwritten");
                File.WriteAllText(Path.Combine(home,"mock-mode.txt"),"fail");
                Image(); hotkey.Invoke(tray,new object[]{1}); stage = 3;
            }
        }
        else if (stage == 3 && Status() == "error")
        {
            Assert(Clipboard.ContainsImage(),"Failed recognition overwrote clipboard");
            int requests = Requests();
            hotkey.Invoke(tray,new object[]{2});
            Assert(Status() == "waiting","Screenshot shortcut did not arm capture");
            cancel.Invoke(tray,new object[]{true});
            Assert(Status() == "cancelled" && Requests() == requests,"Cancel submitted a stale screenshot");
            File.WriteAllText(Path.Combine(home,"mock-mode.txt"),"");
            hotkey.Invoke(tray,new object[]{2});
            // Model the system snipping tool delivering a new clipboard image, without UI input.
            typeof(FormulaClipTray).GetField("snipLaunched",BindingFlags.NonPublic|BindingFlags.Instance).SetValue(tray,true);
            Image(); stage=4;
        }
        else if (stage == 4)
        {
            if (!refreshedSameImage && Requests() == 4) { RefreshSameImage(); refreshedSameImage = true; }
            if (Status() != "copied") return;
            Assert(Clipboard.GetText() == "$x^2$","Armed screenshot did not recognize the new image");
            Assert(refreshedSameImage,"Same-image refresh regression was not exercised");
            Image(); hotkey.Invoke(tray,new object[]{1}); stage=5;
        }
        else if (stage == 5)
        {
            if (!copiedDifferentImage && Requests() == 5) { Image(true); copiedDifferentImage = true; }
            if (Status() != "done") return;
            Assert(copiedDifferentImage && Clipboard.ContainsImage(),"Different screenshot was overwritten");
            SetBoxedFormat();
            Image();hotkey.Invoke(tray,new object[]{1});stage=6;
        }
        else if(stage==6 && Status()=="copied")
        {
            Assert(Clipboard.GetText()=="$\\boxed{x^2}$","Global shortcut ignored the selected boxed format");
            File.WriteAllText(report,new JavaScriptSerializer().Serialize(new {ok=true,registeredHotkeys=true,recognitionAndCopy=true,singleRequestForRepeatedTrigger=true,completionNoticeVisible=true,noticeDoesNotTakeFocus=true,newClipboardPreserved=true,failedRequestDoesNotOverwrite=true,cancelDoesNotSubmit=true,newScreenshotAutomaticallyRecognized=true,sameImageRefreshCopied=true,differentImagePreserved=true,boxedShortcutCopied=true}));
            completed = true; tray.ExitThread();
        }
    }
}
