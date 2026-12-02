# Inputs arrive through stdin; never interpolate clipboard text or image data as code.
$inputData = [Console]::In.ReadToEnd() | ConvertFrom-Json
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
Add-Type -ReferencedAssemblies System.Drawing -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
public static class ClipboardImageGuard {
    [DllImport("user32.dll")] public static extern uint GetClipboardSequenceNumber();
    public static bool SamePixels(Image left, Image right) {
        if (left.Width != right.Width || left.Height != right.Height) return false;
        return Convert.ToBase64String(Hash(left)) == Convert.ToBase64String(Hash(right));
    }
    private static byte[] Hash(Image source) {
        using (Bitmap normalized = new Bitmap(source.Width, source.Height, PixelFormat.Format32bppArgb)) {
            using (Graphics graphics = Graphics.FromImage(normalized)) {
                graphics.Clear(Color.White);
                graphics.DrawImage(source, new Rectangle(0, 0, source.Width, source.Height), 0, 0, source.Width, source.Height, GraphicsUnit.Pixel);
            }
            BitmapData data = normalized.LockBits(new Rectangle(0, 0, normalized.Width, normalized.Height), ImageLockMode.ReadOnly, PixelFormat.Format32bppArgb);
            try {
                byte[] bytes = new byte[Math.Abs(data.Stride) * data.Height];
                Marshal.Copy(data.Scan0, bytes, 0, bytes.Length);
                using (SHA256 hash = SHA256.Create()) return hash.ComputeHash(bytes);
            } finally { normalized.UnlockBits(data); }
        }
    }
}
'@

$original = $null
$originalStream = $null
try {
    if ($inputData.image) {
        $base64 = $inputData.image.Substring($inputData.image.IndexOf(',') + 1)
        $originalStream = New-Object IO.MemoryStream(,[Convert]::FromBase64String($base64))
        $original = [Drawing.Image]::FromStream($originalStream)
    }
    for ($attempt = 0; $attempt -lt 8; $attempt++) {
        try {
            $currentSequence = [ClipboardImageGuard]::GetClipboardSequenceNumber()
            if ($currentSequence -ne [uint32]$inputData.sequence) {
                $current = [Windows.Forms.Clipboard]::GetImage()
                if ($null -eq $current) { [Console]::Write('CHANGED'); return }
                try { $sameImage = $null -ne $original -and [ClipboardImageGuard]::SamePixels($original, $current) }
                finally { $current.Dispose() }
                # Lazy rendering can itself change the sequence. Re-read before deciding.
                if ([ClipboardImageGuard]::GetClipboardSequenceNumber() -ne $currentSequence) { continue }
                if (-not $sameImage) { [Console]::Write('CHANGED'); return }
            }
            if ([ClipboardImageGuard]::GetClipboardSequenceNumber() -ne $currentSequence) { continue }
            # Retry from the guard on contention, so a later user copy stays protected.
            [Windows.Forms.Clipboard]::SetDataObject([string]$inputData.text, $true, 1, 0)
            [Console]::Write('OK')
            return
        } catch [Runtime.InteropServices.ExternalException] {
            [Threading.Thread]::Sleep(100)
        }
    }
    throw 'Clipboard is busy; retry copying from the result window.'
} finally {
    if ($null -ne $original) { $original.Dispose() }
    if ($null -ne $originalStream) { $originalStream.Dispose() }
}
