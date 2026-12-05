# Rebuild cinema-tv SPA and restart LAN HTTP serve on 172.27.86.14:3000
# Usage:
#   powershell -NoProfile -ExecutionPolicy Bypass -File D:\sites\cinema\cinema-tv\cinema_tv_rebuild.ps1
# Faster (no npm ci/install):
#   powershell -NoProfile -ExecutionPolicy Bypass -File D:\sites\cinema\cinema-tv\cinema_tv_rebuild.ps1 -SkipInstall

param(
  [switch]$SkipInstall,
  [string]$BindHost = "172.27.86.14",
  [int]$Port = 3000,
  [string]$AppDir = "D:\sites\cinema\cinema-tv"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path $AppDir)) {
  throw "AppDir missing: $AppDir"
}

Set-Location $AppDir

function Stop-PortListeners([int]$listenPort) {
  $conns = Get-NetTCPConnection -LocalPort $listenPort -State Listen -ErrorAction SilentlyContinue
  foreach ($c in $conns) {
    if ($c.OwningProcess -and $c.OwningProcess -gt 4) {
      Write-Host ("==> Stopping PID {0} on :{1}" -f $c.OwningProcess, $listenPort)
      Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
    }
  }
}

Write-Host ("==> Stopping listeners on :{0} (TV serve)..." -f $Port)
Stop-PortListeners -listenPort $Port
Start-Sleep -Seconds 1

if (-not $SkipInstall) {
  if (Test-Path (Join-Path $AppDir "package-lock.json")) {
    Write-Host "==> npm ci"
    npm ci
  } else {
    Write-Host "==> npm install"
    npm install
  }
  if ($LASTEXITCODE -ne 0) {
    throw "npm install/ci failed"
  }
} else {
  Write-Host "==> Skipping npm install (-SkipInstall)"
}

Write-Host "==> npm run build"
npm run build
if ($LASTEXITCODE -ne 0) {
  throw "Build failed. Serve was left stopped."
}

if (-not (Test-Path (Join-Path $AppDir "dist\index.html"))) {
  throw "dist/index.html missing after build"
}

$listen = "tcp://${BindHost}:${Port}"
Write-Host ("==> Starting serve {0} (cwd={1})" -f $listen, $AppDir)
Start-Process -FilePath "npx.cmd" `
  -ArgumentList @("--yes", "serve", "dist", "-l", $listen) `
  -WorkingDirectory $AppDir `
  -WindowStyle Hidden

Start-Sleep -Seconds 3

$ok = $false
try {
  $url = "http://${BindHost}:${Port}/"
  $code = (Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 8).StatusCode
  Write-Host ("==> Probe {0} -> {1}" -f $url, $code)
  $ok = ($code -eq 200)
} catch {
  Write-Host ("==> Probe failed: {0}" -f $_.Exception.Message)
}

Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue |
  Select-Object LocalAddress, LocalPort, OwningProcess |
  Format-Table -AutoSize

if (-not $ok) {
  Write-Warning "Build finished but HTTP probe did not return 200. Check firewall / bind address."
  exit 1
}

Write-Host ("Rebuild + restart complete. Open http://{0}:{1}/" -f $BindHost, $Port)
Write-Host "Expected API default for this host: http://172.27.86.14:8005/api"
