function Get-FileSha256([string]$Filename) {
    $stream = [IO.File]::OpenRead($Filename)
    $algorithm = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($algorithm.ComputeHash($stream)).Replace('-', '').ToLowerInvariant() }
    finally { $algorithm.Dispose(); $stream.Dispose() }
}

function Get-FormulaClipNode {
    param([string]$ManifestPath, [string]$AppHome, [switch]$ManagedRuntime)
    if (-not $ManagedRuntime) {
        $systemNode = Get-Command node.exe -ErrorAction SilentlyContinue
        if ($systemNode) {
            try {
                $versionText = (& $systemNode.Source --version 2>$null).Trim()
                if ($LASTEXITCODE -eq 0 -and $versionText -match '^v(\d+)\.' -and [int]$Matches[1] -ge 22) {
                    return $systemNode.Source
                }
            } catch {}
        }
    }
    $manifest = Get-Content -LiteralPath $ManifestPath -Raw -Encoding UTF8 | ConvertFrom-Json
    $nativeArch = if ($env:PROCESSOR_ARCHITEW6432) { $env:PROCESSOR_ARCHITEW6432 } else { $env:PROCESSOR_ARCHITECTURE }
    $arch = switch ($nativeArch.ToUpperInvariant()) { 'ARM64' { 'arm64' } 'AMD64' { 'x64' } default { throw '当前自动准备环境支持 64 位 Windows（x64 / ARM64）。' } }
    $entry = $manifest.platforms.$arch
    if ($manifest.version -notmatch '^\d+\.\d+\.\d+$' -or $entry.archive -ne ('node-v' + $manifest.version + '-win-' + $arch + '.zip') -or $entry.sha256 -notmatch '^[a-f0-9]{64}$' -or $entry.executableSha256 -notmatch '^[a-f0-9]{64}$') {
        throw '运行环境清单不完整，请重新下载公式快贴。'
    }
    $runtimeRoot = Join-Path $AppHome 'runtime'
    [IO.Directory]::CreateDirectory($runtimeRoot) | Out-Null
    $cache = Join-Path $runtimeRoot ('node-v' + $manifest.version + '-win-' + $arch)
    $nodePath = Join-Path $cache 'node.exe'
    $runtimeLock = New-Object Threading.Mutex($false, ('Local\FormulaClip-Node-' + (Get-FileSha256 $ManifestPath).Substring(0, 16)))
    $hasLock = $false
    try {
        try { $hasLock = $runtimeLock.WaitOne(300000) } catch [Threading.AbandonedMutexException] { $hasLock = $true }
        if (-not $hasLock) { throw '另一个公式快贴窗口仍在准备运行环境，请稍等后重试。' }
        if ((Test-Path -LiteralPath $nodePath) -and (Get-FileSha256 $nodePath) -eq $entry.executableSha256) { return $nodePath }
        [Console]::Out.WriteLine('首次使用：正在从 Node.js 官网下载运行环境，请稍候…')
        $stage = Join-Path $runtimeRoot ('.download-' + [Guid]::NewGuid().ToString('N'))
        [IO.Directory]::CreateDirectory($stage) | Out-Null
        $archivePath = Join-Path $stage $entry.archive
        $url = 'https://nodejs.org/dist/v' + $manifest.version + '/' + $entry.archive
        [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
        $client = New-Object Net.WebClient
        try { $client.DownloadFile($url, $archivePath) }
        catch { throw '运行环境下载失败。请确认能访问 nodejs.org 后重新打开；也可手动安装 Node.js 22 或更新版本。' }
        finally { $client.Dispose() }
        if ((Get-FileSha256 $archivePath) -ne $entry.sha256) { throw '下载的运行环境校验失败，已停止启动。请重新打开以重试下载。' }
        [Console]::Out.WriteLine('下载完成，正在校验并准备运行环境…')
        Add-Type -AssemblyName System.IO.Compression.FileSystem
        $zip = [IO.Compression.ZipFile]::OpenRead($archivePath)
        $extracted = Join-Path $stage 'verified'
        [IO.Directory]::CreateDirectory($extracted) | Out-Null
        try {
            $prefix = 'node-v' + $manifest.version + '-win-' + $arch + '/'
            foreach ($name in @('node.exe', 'LICENSE')) {
                $file = $zip.GetEntry($prefix + $name)
                if (-not $file) { throw '官网下载包缺少必要文件，请重新下载。' }
                [IO.Compression.ZipFileExtensions]::ExtractToFile($file, (Join-Path $extracted $name))
            }
        } finally { $zip.Dispose() }
        if ((Get-FileSha256 (Join-Path $extracted 'node.exe')) -ne $entry.executableSha256) { throw '运行环境文件校验失败，已停止启动。' }
        if (Test-Path -LiteralPath $cache) { [IO.Directory]::Move($cache, ($cache + '.old-' + [Guid]::NewGuid().ToString('N'))) }
        [IO.Directory]::Move($extracted, $cache)
        # Remove only the exact downloaded archive and now-empty task directory.
        [IO.File]::Delete($archivePath)
        [IO.Directory]::Delete($stage)
        return $nodePath
    } finally {
        if ($hasLock) { $runtimeLock.ReleaseMutex() }
        $runtimeLock.Dispose()
    }
}
