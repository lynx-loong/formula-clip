param([switch]$NoOpen, [switch]$ManagedRuntime, [switch]$Silent)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding($false)
$env:PSModulePath = Join-Path $PSHOME 'Modules'
$appRoot = $PSScriptRoot
$appVersion = (Get-Content -LiteralPath (Join-Path $appRoot 'package.json') -Raw -Encoding UTF8 | ConvertFrom-Json).version
$dataRoot = if ($env:FORMULA_CLIP_DATA_DIR) { [IO.Path]::GetFullPath($env:FORMULA_CLIP_DATA_DIR) } else { $appRoot }
$runtimeRoot = Join-Path $dataRoot '.runtime'
$runtimeFile = Join-Path $runtimeRoot 'server.json'
$lockHash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($dataRoot))).Replace('-', '').Substring(0, 16)
$mutex = New-Object Threading.Mutex($false, ('Local\FormulaClip-' + $lockHash))
$locked = $false

function Get-RunningApp {
    if (-not (Test-Path -LiteralPath $runtimeFile)) { return $null }
    try {
        $info = Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
        if ($info.url -notmatch '^http://127\.0\.0\.1:\d+$') { return $null }
        $health = Invoke-RestMethod -Uri ($info.url + '/api/health') -TimeoutSec 2
        if ($health.app -eq 'formula-clip' -and $health.version -eq $appVersion) { return $info.url }
    } catch {}
    return $null
}

try {
    try { $locked = $mutex.WaitOne(300000) } catch [Threading.AbandonedMutexException] { $locked = $true }
    if (-not $locked) { throw '启动未完成，请稍等片刻后再试。' }
    if (-not (Test-Path -LiteralPath $runtimeRoot)) { New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null }
    $url = Get-RunningApp
    if (-not $url) {
        . (Join-Path $appRoot 'scripts/windows-runtime.ps1')
        $managedHome = if ($env:FORMULA_CLIP_DATA_DIR) { $dataRoot } else { Join-Path $env:LOCALAPPDATA 'FormulaClip' }
        $nodePath = Get-FormulaClipNode -ManifestPath (Join-Path $appRoot 'runtime/node-manifest.json') -AppHome $managedHome -ManagedRuntime:$ManagedRuntime
        [Console]::Out.WriteLine('正在启动公式快贴…')
        $serverPath = Join-Path $appRoot 'server.mjs'
        $logId = 'v' + $appVersion + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
        $child = Start-Process -FilePath $nodePath -ArgumentList ('"' + $serverPath + '"') -WorkingDirectory $appRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeRoot ('server-' + $logId + '.log')) -RedirectStandardError (Join-Path $runtimeRoot ('error-' + $logId + '.log')) -PassThru
        for ($attempt = 0; $attempt -lt 50; $attempt++) {
            Start-Sleep -Milliseconds 200
            $url = Get-RunningApp
            if ($url) { break }
            if ($child.HasExited) { throw '程序没有成功启动，请查看 .runtime 文件夹里的 error.log。' }
        }
        if (-not $url) { throw '程序启动较慢，请稍等几秒后重新打开。' }
    }
    [Console]::Out.WriteLine($url)
    if ($NoOpen) { return }
    $edgeCandidates = @($env:ProgramFiles, ${env:ProgramFiles(x86)}, $env:LOCALAPPDATA) | Where-Object { $_ } | ForEach-Object { Join-Path $_ 'Microsoft\Edge\Application\msedge.exe' }
    $edge = $edgeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if ($edge) {
        $profilePath = Join-Path $env:LOCALAPPDATA 'FormulaClip\Browser'
        Start-Process -FilePath $edge -ArgumentList @("--app=$url", '--window-size=1120,900', '--no-first-run', '--no-default-browser-check', ('--user-data-dir="' + $profilePath + '"')) | Out-Null
    } else { Start-Process $url | Out-Null }
} catch {
    if ($Silent -or $NoOpen) { [Console]::Error.WriteLine($_.Exception.Message); exit 1 }
    Add-Type -AssemblyName PresentationFramework
    [Windows.MessageBox]::Show($_.Exception.Message, '公式快贴', 'OK', 'Information') | Out-Null
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
