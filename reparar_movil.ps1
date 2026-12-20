$ErrorActionPreference = "Stop"
$Root = "C:\iptv-desktop-pro"
Set-Location $Root

Write-Host "=== 1. Verificando sintaxis de renderer.js ===" -ForegroundColor Cyan
node --check "$Root\renderer.js"

Write-Host "=== 2. Actualizando carpeta www para Android ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Path "$Root\www\node_modules\mpegts.js\dist", "$Root\www\node_modules\hls.js\dist" -Force | Out-Null

$html = Get-Content "$Root\index.html" -Raw -Encoding UTF8
$html = $html -replace 'https://cdn.jsdelivr.net/npm/mpegts.js@1.8.2/dist/mpegts.js', './node_modules/mpegts.js/dist/mpegts.js'
$html = $html -replace 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js', './node_modules/hls.js/dist/hls.min.js'
[System.IO.File]::WriteAllText("$Root\www\index.html", $html, (New-Object System.Text.UTF8Encoding($false)))

Copy-Item "$Root\renderer.js" -Destination "$Root\www\renderer.js" -Force
if (Test-Path "$Root\node_modules\mpegts.js\dist\mpegts.js") {
    Copy-Item "$Root\node_modules\mpegts.js\dist\mpegts.js" -Destination "$Root\www\node_modules\mpegts.js\dist" -Force
}
if (Test-Path "$Root\node_modules\hls.js\dist\hls.min.js") {
    Copy-Item "$Root\node_modules\hls.js\dist\hls.min.js" -Destination "$Root\www\node_modules\hls.js\dist" -Force
}

Write-Host "=== 3. Limpiando LibVLC en Gradle y dejando Google Media3 ExoPlayer ===" -ForegroundColor Cyan
$appGradlePath = "$Root\android\app\build.gradle"
$gradleContent = Get-Content $appGradlePath -Raw -Encoding UTF8
$gradleContent = $gradleContent -replace "\s*implementation\s+['""]org\.videolan\.android:libvlc-all:[^'""]+['""]", ""
$gradleContent = $gradleContent -replace "\s*implementation\s+['""]androidx\.media3:[^'""]+['""]", ""

$media3Deps = "`r`n    implementation 'androidx.media3:media3-common:1.4.1'`r`n    implementation 'androidx.media3:media3-datasource:1.4.1'`r`n    implementation 'androidx.media3:media3-exoplayer:1.4.1'`r`n    implementation 'androidx.media3:media3-exoplayer-hls:1.4.1'`r`n    implementation 'androidx.media3:media3-exoplayer-dash:1.4.1'`r`n    implementation 'androidx.media3:media3-extractor:1.4.1'"
$gradleContent = $gradleContent -replace '(dependencies\s*\{)', "`$1$media3Deps"
[System.IO.File]::WriteAllText($appGradlePath, $gradleContent, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "=== 4. Sincronizando Capacitor y compilando APK para Movil ===" -ForegroundColor Cyan
node ".\node_modules\@capacitor\cli\bin\capacitor" sync android
Set-Location "$Root\android"
.\gradlew.bat clean assembleDebug

Set-Location $Root
New-Item -ItemType Directory -Path "$Root\entregables" -Force | Out-Null
Copy-Item "$Root\android\app\build\outputs\apk\debug\app-debug.apk" "$Root\entregables\IPTV-Pro-Universal-Movil-y-TVBox.apk" -Force
Write-Host "=== APK MOVIL REPARADO EN: $Root\entregables\IPTV-Pro-Universal-Movil-y-TVBox.apk ===" -ForegroundColor Green