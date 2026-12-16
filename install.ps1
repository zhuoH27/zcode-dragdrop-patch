# ============================================================================
# ZCode Drag-Folder-to-Sidebar Patch - one-line installer (for humans & AI agents)
# Usage: powershell -NoProfile -Command "irm https://raw.githubusercontent.com/zhuoH27/zcode-dragdrop-patch/main/install.ps1 | iex"
#
# Machine-readable contract (ASCII, console-safe):
#   exit 0 + line "ZDP-RESULT: INSTALLED"         -> patch installed, ZCode restarted
#   exit 0 + line "ZDP-RESULT: ALREADY-INSTALLED" -> already patched, nothing to do (idempotent)
#   exit 2 + line "ZDP-RESULT: NOT-ADAPTED"       -> target ZCode version not supported; NO file was modified
#   exit 3 + line "ZDP-RESULT: ELEVATED-RETRY"    -> admin elevation was requested; the elevated window
#                                                    reports the final result (agents: rerun elevated instead)
#   exit 1 + line "ZDP-RESULT: FAILED"            -> failure (details printed above); auto rollback done
# Supported: any ZCode version on Windows (anchor-based; refuses safely on incompatible builds).
# This file must stay ASCII-only / BOM-less UTF-8 (a BOM breaks "irm | iex").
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

# ---- 0) locate ZCode ----
$root = Find-ZCodeRoot
if (-not $root) { Write-Host '[X] ZCode installation not found. Set ZCODE_ROOT and retry.'; exit 1 }
Write-Host "[i] ZCode root: $root"

# ---- 0.5) elevation (Program Files needs admin; ZDP_ELEVATED prevents loops) ----
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if (-not $isAdmin -and $root -match 'Program Files' -and -not $env:ZDP_ELEVATED) {
    Write-Host '[i] Admin rights required, requesting elevation...'
    Start-Process powershell -Verb RunAs -ArgumentList "-NoProfile", "-Command", "`$env:ZDP_ELEVATED=1; irm https://raw.githubusercontent.com/$repo/main/install.ps1 | iex"
    Write-Host 'ZDP-RESULT: ELEVATED-RETRY'
    exit 3
}

# ---- 1) download source package (with retry) ----
$tmp = Join-Path $env:TEMP ('zdp-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $tmp | Out-Null
try {
    $zip = Join-Path $tmp 'src.zip'
    Write-Host '[i] Downloading patch package...'
    $ok = $false
    foreach ($n in 1..3) {
        try {
            Invoke-WebRequest -Uri "https://github.com/$repo/archive/refs/heads/main.zip" -OutFile $zip -UseBasicParsing
            $ok = $true; break
        } catch {
            Write-Host "[i] Download attempt $n failed: $($_.Exception.Message)"
            if ($n -lt 3) { Start-Sleep -Seconds 2 }
        }
    }
    if (-not $ok) { Write-Host '[X] Download failed. Check the network and retry.'; exit 1 }
    Expand-Archive -Path $zip -DestinationPath $tmp -Force
    $pkg = Get-ChildItem $tmp -Directory | Where-Object { $_.Name -like '*-main' } | Select-Object -First 1
    if (-not $pkg) { Write-Host '[X] Patch directory not found after extraction'; exit 1 }
    $core = Join-Path $pkg.FullName 'tools\patch-core.cjs'
    if (-not (Test-Path $core)) { Write-Host '[X] Patch engine missing'; exit 1 }

    # ---- 2) run patch engine (no Node.js needed: borrow ZCode's own runtime) ----
    Write-Host '[i] Running patch engine...'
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
