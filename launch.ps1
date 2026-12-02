$ErrorActionPreference = 'Stop'
$env:PSModulePath = Join-Path $PSHOME 'Modules'
$appRoot = $PSScriptRoot
$runtimeRoot = Join-Path $appRoot '.runtime'
$runtimeFile = Join-Path $runtimeRoot 'server.json'
$lockHash = [BitConverter]::ToString([Security.Cryptography.SHA256]::Create().ComputeHash([Text.Encoding]::UTF8.GetBytes($appRoot))).Replace('-', '').Substring(0, 16)
$mutex = New-Object Threading.Mutex($false, ('Local\FormulaClip-' + $lockHash))
$locked = $false

function Get-RunningApp {
    if (-not (Test-Path -LiteralPath $runtimeFile)) { return $null }
    try {
        $info = Get-Content -LiteralPath $runtimeFile -Raw -Encoding UTF8 | ConvertFrom-Json
        $health = Invoke-RestMethod -Uri ($info.url + '/api/health') -TimeoutSec 2
        if ($health.app -eq 'formula-clip') { return $info.url }
    } catch {}
    return $null
}

try {
    $locked = $mutex.WaitOne(15000)
    if (-not $locked) { throw '启动未完成，请稍等片刻后再试。' }
    if (-not (Test-Path -LiteralPath $runtimeRoot)) { New-Item -ItemType Directory -Path $runtimeRoot -Force | Out-Null }
    $url = Get-RunningApp
    if (-not $url) {
        $node = Get-Command node.exe -ErrorAction SilentlyContinue
        if (-not $node) { throw '没有找到 Node.js。请安装 Node.js 22 或更新版本，然后重新打开。' }
        $nodeMajor = [int]((& $node.Source --version).TrimStart('v').Split('.')[0])
        if ($nodeMajor -lt 22) { throw '请将 Node.js 更新到 22 或更新版本，然后重新打开。' }
        $serverPath = Join-Path $appRoot 'server.mjs'
        $child = Start-Process -FilePath $node.Source -ArgumentList ('"' + $serverPath + '"') -WorkingDirectory $appRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $runtimeRoot 'server.log') -RedirectStandardError (Join-Path $runtimeRoot 'error.log') -PassThru
        for ($attempt = 0; $attempt -lt 50; $attempt++) {
            Start-Sleep -Milliseconds 200
            $url = Get-RunningApp
            if ($url) { break }
            if ($child.HasExited) { throw '程序没有成功启动，请查看 .runtime 文件夹里的 error.log。' }
        }
        if (-not $url) { throw '程序启动较慢，请稍等几秒后重新打开。' }
    }
    $edgeCandidates = @(
        (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
        (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe')
    )
    $edge = $edgeCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
    if ($edge) {
        $profilePath = Join-Path $env:LOCALAPPDATA 'FormulaClip\Browser'
        Start-Process -FilePath $edge -ArgumentList @("--app=$url", '--window-size=1120,900', '--no-first-run', '--no-default-browser-check', ('--user-data-dir="' + $profilePath + '"')) | Out-Null
    } else { Start-Process $url | Out-Null }
} catch {
    Add-Type -AssemblyName PresentationFramework
    [Windows.MessageBox]::Show($_.Exception.Message, '公式快贴', 'OK', 'Information') | Out-Null
} finally {
    if ($locked) { $mutex.ReleaseMutex() }
    $mutex.Dispose()
}
