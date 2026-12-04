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

function Get-StartupFailure([string]$ErrorFile, [string]$OutputFile) {
    $detail = ''
    foreach ($file in @($ErrorFile, $OutputFile)) {
        if (Test-Path -LiteralPath $file) {
            $content = Get-Content -LiteralPath $file -Raw -Encoding UTF8 -ErrorAction SilentlyContinue
            if ($content -and $content.Trim()) { $detail += $content.Trim() + [Environment]::NewLine }
        }
    }
    $detail = $detail -replace 'sk-[A-Za-z0-9_-]{10,}', '[REDACTED]'
    if ($detail.Length -gt 1800) { $detail = $detail.Substring(0, 1800) }
    if (-not $detail) { $detail = '后台进程提前退出，未输出错误。可以重新打开程序重试。' }
    return $detail + [Environment]::NewLine + '诊断日志：' + $ErrorFile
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
        for ($startAttempt = 0; $startAttempt -lt 2; $startAttempt++) {
            $logId = 'v' + $appVersion + '-' + [Guid]::NewGuid().ToString('N').Substring(0, 8)
            $errorFile = Join-Path $runtimeRoot ('error-' + $logId + '.log')
            $outputFile = Join-Path $runtimeRoot ('server-' + $logId + '.log')
            $child = Start-Process -FilePath $nodePath -ArgumentList ('"' + $serverPath + '"') -WorkingDirectory $appRoot -WindowStyle Hidden -RedirectStandardOutput $outputFile -RedirectStandardError $errorFile -PassThru
            for ($attempt = 0; $attempt -lt 50; $attempt++) {
                Start-Sleep -Milliseconds 200
                $url = Get-RunningApp
                if ($url) { break }
                $child.Refresh()
                if ($child.HasExited) { break }
            }
            if ($url) { break }
            if (-not $child.HasExited) { throw ('服务未在等待时间内就绪。' + [Environment]::NewLine + (Get-StartupFailure $errorFile $outputFile)) }
            if ($startAttempt -eq 0 -and -not $ManagedRuntime) {
                [Console]::Out.WriteLine('系统运行环境未能启动服务，正在自动修复运行环境…')
                $nodePath = Get-FormulaClipNode -ManifestPath (Join-Path $appRoot 'runtime/node-manifest.json') -AppHome $managedHome -ManagedRuntime
                continue
            }
            throw (Get-StartupFailure $errorFile $outputFile)
        }
        if (-not $url) { throw ('服务未在等待时间内就绪。' + [Environment]::NewLine + (Get-StartupFailure $errorFile $outputFile)) }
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
