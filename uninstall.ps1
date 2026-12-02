# ============================================================================
# ZCode 拖拽建项目补丁 - 一键卸载（独立实现，不依赖网络和 Node）
# 用法: powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/uninstall.ps1 | iex"
# 成功标志: 输出「卸载完成」。恢复安装时自动创建的 app.asar.bak_<时间戳> 备份。
# 注意: 本文件必须是无 BOM 的 UTF-8（irm | iex 方式下 BOM 会被当作命令执行）。
# ============================================================================
$ErrorActionPreference = 'Stop'
$repo = 'zhuoH27/zcode-dragdrop-patch'

function Find-ZCodeRoot {
    $cands = @()
    if ($env:ZCODE_ROOT) { $cands += $env:ZCODE_ROOT }
    if (${env:ProgramFiles}) { $cands += (Join-Path ${env:ProgramFiles} 'ZCode') }
    if (${env:ProgramFiles(x86)}) { $cands += (Join-Path ${env:ProgramFiles(x86)} 'ZCode') }
    if ($env:LOCALAPPDATA) { $cands += (Join-Path $env:LOCALAPPDATA 'Programs\ZCode') }
    $cands += @('D:\Program Files\ZCode', 'E:\Program Files\ZCode', 'C:\Program Files\ZCode')
    foreach ($c in $cands) {
        if ($c -and (Test-Path (Join-Path $c 'resources\app.asar'))) { return (Resolve-Path $c).Path }
    }
    return $null
}

$root = Find-ZCodeRoot
if (-not $root) { Write-Host '[X] 未找到 ZCode 安装目录。可设置环境变量 ZCODE_ROOT 后重试。'; exit 1 }
Write-Host "[i] ZCode 安装目录: $root"
$res = Join-Path $root 'resources'

$baks = Get-ChildItem $res -Filter 'app.asar.bak_*' -ErrorAction SilentlyContinue | Sort-Object Name
if (-not $baks) { Write-Host '[X] 未找到备份（app.asar.bak_*），无法卸载'; exit 1 }

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin -and $root -match 'Program Files' -and -not $env:ZDP_ELEVATED) {
    Write-Host '[i] 需要管理员权限，正在请求提权...'
    Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile", "-Command", "`$env:ZDP_ELEVATED=1; irm https://raw.githubusercontent.com/$repo/main/uninstall.ps1 | iex"
    exit 0
}

# 关闭目标安装目录下的 ZCode（不影响其他路径的同名进程）
Get-Process ZCode -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -and $_.Path.ToLower().StartsWith($root.ToLower()) } |
    Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3

Write-Host ('[i] 恢复备份 ' + $baks[-1].Name + ' ...')
Copy-Item $baks[-1].FullName (Join-Path $res 'app.asar') -Force

$ub = Get-ChildItem $res -Directory -Filter 'app.asar.unpacked.bak_*' -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
if ($ub) {
    $cur = Join-Path $res 'app.asar.unpacked'
    if (Test-Path $cur) { Remove-Item $cur -Recurse -Force }
    Copy-Item $ub.FullName $cur -Recurse -Force
    Write-Host '[i] 已恢复 unpacked 目录'
}

if (-not $env:ZDP_NO_START) {
    try { Start-Process (Join-Path $root 'ZCode.exe') -WorkingDirectory $root } catch {}
}
Write-Host '卸载完成。'
