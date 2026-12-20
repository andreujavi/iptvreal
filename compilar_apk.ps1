$ErrorActionPreference = "Stop";
$Root = "C:\iptv-desktop-pro";
Set-Location $Root;Write-Host "=== 1. Verificando sintaxis de archivos JavaScript ===" -ForegroundColor Cyan;
if (Test-Path "$Root\main.js") { node --check "$Root\main.js"; }
if (Test-Path "$Root\preload.js") { node --check "$Root\preload.js"; }
if (Test-Path "$Root\renderer.js") { node --check "$Root\renderer.js"; }Write-Host "=== 2. Actualizando compileSdkVersion a 35 en variables.gradle ===" -ForegroundColor Cyan;
$varsGradlePath = "$Root\android\variables.gradle";
if (Test-Path $varsGradlePath) {
$vg = Get-Content($varsGradlePath) -Raw -Encoding UTF8;
$vg = $vg -replace 'compileSdkVersion\s*=\s*\d+', 'compileSdkVersion = 35';$vg = $vg -replace 'targetSdkVersion\s*=\s*\d+', 'targetSdkVersion = 34'; [System.IO.File]::WriteAllText($varsGradlePath, $vg, (New-Object System.Text.UTF8Encoding($false)));
}Write-Host "=== 3. Limpiando JARs duplicados y reparando Gradle ===" -ForegroundColor Cyan;
$libsDir = "$Root\android\app\libs";
if (Test-Path $libsDir) {
Get-ChildItem "$libsDir*.jar" -ErrorAction SilentlyContinue | Remove-Item -Force;
}$rootGradlePath = "$Root\android\build.gradle";
if (Test-Path $rootGradlePath) {
$rg = Get-Content($rootGradlePath) -Raw -Encoding UTF8;
$rg =$rg -replace "(?m)^\simplementation\s+[^\r\n]+\r?\n?", "";
if ($rg -notmatch "mavenCentral") {
$rg =$rg -replace '(repositories\s{)', "$1r`n        mavenCentral()";
}
[System.IO.File]::WriteAllText($rootGradlePath, $rg, (New-Object System.Text.UTF8Encoding($false)));
}$appGradlePath = "$Root\android\app\build.gradle";
if (Test-Path $appGradlePath) {
$ag = Get-Content($appGradlePath) -Raw -Encoding UTF8;
$ag =$ag -replace "(?m)^\s*// Motor Dual Nativo[^\r\n]\r?\n?", "";
$ag =$ag -replace "(?m)^\simplementation[^\r\n]kotlin-bom[^\r\n]\r?\n?", "";
$ag =$ag -replace "(?m)^\simplementation[^\r\n]libvlc-all[^\r\n]\r?\n?", "";
$ag =$ag -replace "(?m)^\simplementation[^\r\n]androidx.media3[^\r\n]\r?\n?", "";
$ag = $ag -replace "\r?\nconfigurations\.all\s*\{[\s\S]*$", "";$depsLines = @(
    "",
    "    implementation platform('org.jetbrains.kotlin:kotlin-bom:1.8.22')",
    "    implementation 'androidx.media3:media3-common:1.4.1'",
    "    implementation 'androidx.media3:media3-datasource:1.4.1'",
    "    implementation 'androidx.media3:media3-exoplayer:1.4.1'",
    "    implementation 'androidx.media3:media3-exoplayer-hls:1.4.1'",
    "    implementation 'androidx.media3:media3-exoplayer-dash:1.4.1'",
    "    implementation 'androidx.media3:media3-extractor:1.4.1'",
    "    implementation 'androidx.media3:media3-ui:1.4.1'",
    "    implementation 'org.videolan.android:libvlc-all:3.6.0'"
) -join "`r`n";

$ag =$ag -replace '(dependencies\s*\{)', "`$1$depsLines";

if ($ag -notmatch "packagingOptions" -and $ag -notmatch "packaging\s*\{") {
    $ag = $ag -replace '(android\s*\{)', "`$1`r`n    packaging { jniLibs { useLegacyPackaging = true } }";
}

$resLines = @(
    "",
    "configurations.all {",
    "    exclude group: 'com.google.guava', module: 'listenablefuture'",
    "    resolutionStrategy {",
    "        force 'androidx.core:core:1.13.1'",
    "        force 'androidx.core:core-ktx:1.13.1'",
    "        force 'androidx.activity:activity:1.9.3'",
    "        force 'androidx.activity:activity-ktx:1.9.3'",
    "        force 'androidx.annotation:annotation:1.8.2'",
    "        force 'androidx.annotation:annotation-experimental:1.4.1'",
    "    }",
    "}"
) -join "`r`n";

$ag = $ag.TrimEnd() + "`r`n" + $resLines + "`r`n";
[System.IO.File]::WriteAllText($appGradlePath, $ag, (New-Object System.Text.UTF8Encoding($false)));
}Write-Host "=== 4. Copiando archivos web y librerías locales a www\ ===" -ForegroundColor Cyan;
New-Item -ItemType Directory -Path "$Root\www\node_modules\mpegts.js\dist", "$Root\www\node_modules\hls.js\dist" -Force | Out-Null;$html = Get-Content("$Root\index.html") -Raw -Encoding UTF8;
$html =$html -replace 'https://cdn.jsdelivr.net/npm/mpegts.js@[^"''\s]+', './node_modules/mpegts.js/dist/mpegts.js';
$html =$html -replace 'https://cdn.jsdelivr.net/npm/hls.js@[^"''\s]+', './node_modules/hls.js/dist/hls.min.js';
[System.IO.File]::WriteAllText("$Root\www\index.html", $html, (New-Object System.Text.UTF8Encoding($false)));if (Test-Path "$Root\renderer.js") { Copy-Item "$Root\renderer.js" -Destination "$Root\www\renderer.js" -Force; }
if (Test-Path "$Root\node_modules\mpegts.js\dist\mpegts.js") { Copy-Item "$Root\node_modules\mpegts.js\dist\mpegts.js" -Destination "$Root\www\node_modules\mpegts.js\dist\mpegts.js" -Force; }
if (Test-Path "$Root\node_modules\hls.js\dist\hls.min.js") { Copy-Item "$Root\node_modules\hls.js\dist\hls.min.js" -Destination "$Root\www\node_modules\hls.js\dist\hls.min.js" -Force; }Write-Host "=== 5. Sincronizando Capacitor con Android ===" -ForegroundColor Cyan;
if (Test-Path "$Root\node_modules@capacitor\cli\bin\capacitor") {
node "$Root\node_modules@capacitor\cli\bin\capacitor" sync android;
} else {
npx cap sync android;
}Write-Host "=== 6. Compilando APK con Gradle ===" -ForegroundColor Cyan;
Set-Location "$Root\android";
.\gradlew.bat clean assembleDebug --refresh-dependencies;
if ($LASTEXITCODE -ne 0) {
Write-Host "`n--- DETALLE DEL ERROR DE GRADLE ---" -ForegroundColor Red;
.\gradlew.bat assembleDebug --console=plain | Select-String -Pattern "Duplicate class|FAILED|error:|What went wrong" -Context 1,3;
throw "Gradle falló con código $LASTEXITCODE";
}Set-Location $Root;
New-Item -ItemType Directory -Path "$Root\entregables" -Force | Out-Null;
$apkDestino = "$Root\entregables\IPTV-Pro-Universal-Movil-y-TVBox.apk";
Copy-Item "$Root\android\app\build\outputs\apk\debug\app-debug.apk" $apkDestino -Force;Write-Host "`n=== APK COMPILADO CORRECTAMENTE ===" -ForegroundColor Green;
Write-Host "Instalador listo en: $apkDestino" -ForegroundColor Yellow;