using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Runtime.InteropServices;

internal static class FormulaClipShortcut
{
    public static void Install(string source, string target)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(target));
        if (File.Exists(target))
        {
            Version current;
            Version incoming;
            if (Version.TryParse(FileVersionInfo.GetVersionInfo(target).FileVersion, out current)
                && Version.TryParse(FileVersionInfo.GetVersionInfo(source).FileVersion, out incoming)
                && current > incoming) return;
            if (File.ReadAllBytes(source).SequenceEqual(File.ReadAllBytes(target))) return;
        }

        string staged = target + "." + Guid.NewGuid().ToString("N") + ".tmp";
        try
        {
            File.Copy(source, staged);
            if (File.Exists(target)) File.Replace(staged, target, null);
            else File.Move(staged, target);
        }
        finally { File.Delete(staged); }
    }

    public static void CreateStartMenuEntry(string target)
    {
        string programs = Environment.GetFolderPath(Environment.SpecialFolder.Programs, Environment.SpecialFolderOption.Create);
        string link = Path.Combine(programs, "公式快贴.lnk");
        dynamic shell = Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell", true));
        try
        {
            dynamic shortcut = shell.CreateShortcut(link);
            try
            {
                if (String.Equals((string)shortcut.TargetPath, target, StringComparison.OrdinalIgnoreCase)
                    && String.IsNullOrEmpty((string)shortcut.Arguments)) return;
                shortcut.TargetPath = target;
                shortcut.Arguments = "";
                shortcut.WorkingDirectory = Path.GetDirectoryName(target);
                shortcut.Description = "公式快贴 · 截图转 LaTeX";
                shortcut.IconLocation = target + ",0";
                shortcut.Save();
            }
            finally { Marshal.ReleaseComObject(shortcut); }
        }
        finally { Marshal.ReleaseComObject(shell); }
    }
}
