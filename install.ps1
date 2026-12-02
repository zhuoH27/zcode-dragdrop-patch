# ============================================================================
# ZCode 拖拽建项目补丁 - 一键安装（供人和 AI agent 使用）
# 用法: powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/install.ps1 | iex"
# 成功标志: 输出「安装完成」；ZCode 自动重启。已安装时输出「补丁已安装，无需重复」(幂等)。
# 支持版本: ZCode 4.1.2.11125 (Windows)。其他版本引擎会输出「未适配」并自动中止，不修改任何文件。
# 注意: 本文件必须是无 BOM 的 UTF-8（irm | iex 方式下 BOM 会被当作命令执行）。
# ============================================================================
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
$repo = 'zhuoH27/zcode-dragdrop-patch'

function Find-ZCodeRoot {
    $cands = @()
    if ($env:ZCODE_ROOT) { $cands += $env:ZCODE_ROOT }
    if (${env:ProgramFiles}) { $cands += (Join-Path ${env:ProgramFiles} 'ZCode') }
    if (${env:ProgramFiles(x86)}) { $cands += (Join-Path ${env:ProgramFiles(x86)} 'ZCode') }
    if ($env:LOCALAPPDATA) { $cands += (Join-Path $env:LOCALAPPDATA 'Programs\ZCode') }
    $cands += @('D:\Program Files\ZCode', 'E:\Program Files\ZCode', 'C:\Program Files\ZCode')
    try {
        $keys = Get-ChildItem 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall' -ErrorAction SilentlyContinue |
            Where-Object { $_.GetValue('DisplayName') -like '*ZCode*' }
        foreach ($k in $keys) { $loc = $k.GetValue('InstallLocation'); if ($loc) { $cands += $loc } }
    } catch {}
    foreach ($c in $cands) {
        if ($c -and (Test-Path (Join-Path $c 'resources\app.asar'))) { return (Resolve-Path $c).Path }
    }
    return $null
}

# ---- 0) 定位 ZCode ----
$root = Find-ZCodeRoot
if (-not $root) { Write-Host '[X] 未找到 ZCode 安装目录。可设置环境变量 ZCODE_ROOT 后重试。'; exit 1 }
Write-Host "[i] ZCode 安装目录: $root"

# ---- 0.5) 权限提升（Program Files 需要管理员；经 ZDP_ELEVATED 防循环） ----
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin -and $root -match 'Program Files' -and -not $env:ZDP_ELEVATED) {
    Write-Host '[i] 需要管理员权限，正在请求提权...'
    Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile", "-Command", "`$env:ZDP_ELEVATED=1; irm https://raw.githubusercontent.com/$repo/main/install.ps1 | iex"
    exit 0
}

# ---- 1) 下载源码包到临时目录（带重试） ----
$tmp = Join-Path $env:TEMP ('zdp-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $zip = Join-Path $tmp 'src.zip'
    Write-Host '[i] 下载补丁包...'
    $ok = $false
    foreach ($n in 1..3) {
        try {
            Invoke-WebRequest -Uri "https://github.com/$repo/archive/refs/heads/main.zip" -OutFile $zip -UseBasicParsing
            $ok = $true; break
        } catch {
            Write-Host "[i] 下载失败(第 $n 次): $($_.Exception.Message)"
            if ($n -lt 3) { Start-Sleep -Seconds 2 }
        }
    }
    if (-not $ok) { Write-Host '[X] 下载补丁包失败，请检查网络后重试。'; exit 1 }
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    $pkg = Get-ChildItem $tmp -Directory | Where-Object { $_.Name -like '*-main' } | Select-Object -First 1
    if (-not $pkg) { Write-Host '[X] 解压后未找到补丁目录'; exit 1 }
    $core = Join-Path $pkg.FullName 'tools\patch-core.cjs'
    if (-not (Test-Path $core)) { Write-Host '[X] 补丁引擎缺失'; exit 1 }

    # ---- 2) 运行补丁引擎（免装 Node：借 ZCode 自带运行环境） ----
    Write-Host '[i] 运行补丁引擎...'
    $node = Get-Command node -ErrorAction SilentlyContinue
    if ($node) {
        & $node.Source $core install
    } else {
        $env:ELECTRON_RUN_AS_NODE = '1'
        & (Join-Path $root 'ZCode.exe') $core install
    }
    exit $LASTEXITCODE
} finally {
    Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue
}
