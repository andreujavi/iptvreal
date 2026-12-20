$ErrorActionPreference = "Stop"
$Root = "C:\iptv-desktop-pro"
Set-Location $Root

Write-Host "=== 1. Verificando sintaxis de JS ===" -ForegroundColor Cyan
node --check "$Root\main.js"
if (Test-Path "$Root\preload.js") { node --check "$Root\preload.js" }
if (Test-Path "$Root\renderer.js") { node --check "$Root\renderer.js" }

Write-Host "=== 2. Sincronizando interfaz en www\ ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Path "$Root\www\node_modules\mpegts.js\dist", "$Root\www\node_modules\hls.js\dist" -Force | Out-Null
$html = Get-Content "$Root\index.html" -Raw -Encoding UTF8
$html = $html -replace 'https://cdn.jsdelivr.net/npm/mpegts.js@[^"''\s]+', './node_modules/mpegts.js/dist/mpegts.js'
$html = $html -replace 'https://cdn.jsdelivr.net/npm/hls.js@[^"''\s]+', './node_modules/hls.js/dist/hls.min.js'
[System.IO.File]::WriteAllText("$Root\www\index.html", $html, (New-Object System.Text.UTF8Encoding($false)))

if (Test-Path "$Root\renderer.js") { Copy-Item "$Root\renderer.js" "$Root\www\renderer.js" -Force }
if (Test-Path "$Root\node_modules\mpegts.js\dist\mpegts.js") { Copy-Item "$Root\node_modules\mpegts.js\dist\mpegts.js" "$Root\www\node_modules\mpegts.js\dist\mpegts.js" -Force }
if (Test-Path "$Root\node_modules\hls.js\dist\hls.min.js") { Copy-Item "$Root\node_modules\hls.js\dist\hls.min.js" "$Root\www\node_modules\hls.js\dist\hls.min.js" -Force }

Write-Host "=== 3. Verificando electron-builder ===" -ForegroundColor Cyan
if (-not (Test-Path "$Root\node_modules\electron") -or -not (Test-Path "$Root\node_modules\electron-builder")) {
    npm install
}

Write-Host "=== 4. Preparando carpeta bin (FFmpeg) ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Path "$Root\bin" -Force | Out-Null
if (-not (Test-Path "$Root\bin\ffmpeg.exe")) {
    $sysFfmpeg = Get-Command ffmpeg -ErrorAction SilentlyContinue
    if ($sysFfmpeg -and (Test-Path $sysFfmpeg.Source)) {
        Copy-Item $sysFfmpeg.Source "$Root\bin\ffmpeg.exe" -Force
    }
}

Write-Host "=== 5. Empaquetando para Windows (.exe) ===" -ForegroundColor Cyan
if (Test-Path "$Root\dist-win") { Remove-Item "$Root\dist-win" -Recurse -Force -ErrorAction SilentlyContinue }
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
npm run pack:win

Write-Host "=== 6. Copiando ejecutables a entregables\ ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Path "$Root\entregables" -Force | Out-Null
Get-ChildItem "$Root\dist-win" -Filter *.exe | Copy-Item -Destination "$Root\entregables" -Force
Write-Host "=== LISTO EN: $Root\entregables ===" -ForegroundColor Green
Get-ChildItem "$Root\entregables" -Filter *.exe
