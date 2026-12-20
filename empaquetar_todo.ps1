$ErrorActionPreference = "Stop"
$Root = "C:\iptv-desktop-pro"
Set-Location $Root

Write-Host "=== 1. Generando e instalando iconos ===" -ForegroundColor Cyan
if (Test-Path "$Root\generar_iconos.ps1") { & "$Root\generar_iconos.ps1" }

Write-Host "=== 2. Sincronizando index.html y librerias en www\ ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Path "$Root\www\node_modules\mpegts.js\dist", "$Root\www\node_modules\hls.js\dist" -Force | Out-Null
$html = Get-Content "$Root\index.html" -Raw -Encoding UTF8
$html = $html -replace 'https://cdn\.jsdelivr\.net/npm/mpegts\.js@[^"''\s]+', './node_modules/mpegts.js/dist/mpegts.js'
$html = $html -replace 'https://cdn\.jsdelivr\.net/npm/hls\.js@[^"''\s]+', './node_modules/hls.js/dist/hls.min.js'
[System.IO.File]::WriteAllText("$Root\www\index.html", $html, (New-Object System.Text.UTF8Encoding($false)))
if (Test-Path "$Root\renderer.js") { Copy-Item "$Root\renderer.js" "$Root\www\renderer.js" -Force }
if (Test-Path "$Root\node_modules\mpegts.js\dist\mpegts.js") { Copy-Item "$Root\node_modules\mpegts.js\dist\mpegts.js" "$Root\www\node_modules\mpegts.js\dist\mpegts.js" -Force }
if (Test-Path "$Root\node_modules\hls.js\dist\hls.min.js") { Copy-Item "$Root\node_modules\hls.js\dist\hls.min.js" "$Root\www\node_modules\hls.js\dist\hls.min.js" -Force }

New-Item -ItemType Directory -Path "$Root\entregables" -Force | Out-Null

Write-Host "=== 3. Compilando APK Android (Movil + TV Box) ===" -ForegroundColor Cyan
if (Test-Path "$Root\android\gradlew.bat") {
    npx cap sync android
    Set-Location "$Root\android"
    .\gradlew.bat clean assembleDebug
    Set-Location $Root
    if (Test-Path "$Root\android\app\build\outputs\apk\debug\app-debug.apk") {
        Copy-Item "$Root\android\app\build\outputs\apk\debug\app-debug.apk" "$Root\entregables\IPTV-Pro-Universal-Movil-y-TVBox.apk" -Force
    }
}

Write-Host "=== 4. Empaquetando PC Windows (.exe) ===" -ForegroundColor Cyan
$env:CSC_IDENTITY_AUTO_DISCOVERY = "false"
npx electron-builder --win --config.win.icon="build/icon.ico" --config.nsis.installerIcon="build/icon.ico" --config.nsis.uninstallerIcon="build/icon.ico" --config.nsis.installerHeaderIcon="build/icon.ico"
Get-ChildItem "$Root\dist-win" -Filter "*.exe" | Copy-Item -Destination "$Root\entregables" -Force

Write-Host "`n=== TODO LISTO EN: $Root\entregables ===" -ForegroundColor Green
Get-ChildItem "$Root\entregables"
