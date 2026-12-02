# ============================================================================
# ZCode Drag-Folder-to-Sidebar Patch - one-line uninstaller (standalone; no network, no Node)
# Usage: powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/uninstall.ps1 | iex"
#
# Machine-readable contract (ASCII, console-safe):
#   exit 0 + line "ZDP-RESULT: UNINSTALLED"   -> backup restored, ZCode restarted
#   exit 1 + line "ZDP-RESULT: FAILED"        -> failure (e.g. no backup found; details printed above)
# Restores the app.asar.bak_<timestamp> backup created at install time.
# This file must stay ASCII-only / BOM-less UTF-8 (a BOM breaks "irm | iex").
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
if (-not $root) { Write-Host '[X] ZCode installation not found. Set ZCODE_ROOT and retry.'; Write-Host 'ZDP-RESULT: FAILED'; exit 1 }
Write-Host "[i] ZCode root: $root"
$res = Join-Path $root 'resources'

$baks = Get-ChildItem $res -Filter 'app.asar.bak_*' -ErrorAction SilentlyContinue | Sort-Object Name
if (-not $baks) {
    Write-Host '[X] No backup (app.asar.bak_*) found. If the patch was never installed with this package, nothing to uninstall.'
    Write-Host 'ZDP-RESULT: FAILED'
    exit 1
}

$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin -and $root -match 'Program Files' -and -not $env:ZDP_ELEVATED) {
    Write-Host '[i] Admin rights required, requesting elevation...'
    Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile", "-Command", "`$env:ZDP_ELEVATED=1; irm https://raw.githubusercontent.com/$repo/main/uninstall.ps1 | iex"
    exit 0
}

# stop ZCode instances under the target root only
Get-Process ZCode -ErrorAction SilentlyContinue |
    Where-Object { $_.Path -and $_.Path.ToLower().StartsWith($root.ToLower()) } |
    Stop-Process -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3

Write-Host ('[i] Restoring backup ' + $baks[-1].Name + ' ...')
Copy-Item $baks[-1].FullName (Join-Path $res 'app.asar') -Force

$ub = Get-ChildItem $res -Directory -Filter 'app.asar.unpacked.bak_*' -ErrorAction SilentlyContinue | Sort-Object Name | Select-Object -Last 1
if ($ub) {
    $cur = Join-Path $res 'app.asar.unpacked'
    if (Test-Path $cur) { Remove-Item $cur -Recurse -Force }
    Copy-Item $ub.FullName $cur -Recurse -Force
    Write-Host '[i] unpacked directory restored'
}

if (-not $env:ZDP_NO_START) {
    try { Start-Process (Join-Path $root 'ZCode.exe') -WorkingDirectory $root } catch {}
}
Write-Host 'Uninstall complete.'
Write-Host 'ZDP-RESULT: UNINSTALLED'
