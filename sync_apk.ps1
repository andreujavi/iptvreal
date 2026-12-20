$ErrorActionPreference = "Stop"
$Root = "C:\iptv-desktop-pro"
Set-Location $Root

Write-Host "=== 1. Verificando sintaxis de renderer.js ===" -ForegroundColor Cyan
node --check "$Root\renderer.js"

Write-Host "=== 2. Preparando carpeta www limpia con librerías locales ===" -ForegroundColor Cyan
New-Item -ItemType Directory -Path "$Root\www\node_modules\mpegts.js\dist", "$Root\www\node_modules\hls.js\dist" -Force | Out-Null

$html = Get-Content "$Root\index.html" -Raw -Encoding UTF8
$html = $html -replace 'https://cdn.jsdelivr.net/npm/mpegts.js@1.8.2/dist/mpegts.js', './node_modules/mpegts.js/dist/mpegts.js'
$html = $html -replace 'https://cdn.jsdelivr.net/npm/hls.js@1.5.17/dist/hls.min.js', './node_modules/hls.js/dist/hls.min.js'
$closeScriptTag = '<' + '/script>'
$closeBodyTag = '<' + '/body>'
$html = $html -replace ("<script>[\s\S]*?" + $closeScriptTag + "\s*" + $closeBodyTag), ('<script src="./renderer.js">' + $closeScriptTag + $closeBodyTag)
[System.IO.File]::WriteAllText("$Root\www\index.html", $html, (New-Object System.Text.UTF8Encoding($false)))

Copy-Item "$Root\renderer.js" -Destination "$Root\www\renderer.js" -Force
if (Test-Path "$Root\node_modules\mpegts.js\dist\mpegts.js") {
    Copy-Item "$Root\node_modules\mpegts.js\dist\mpegts.js" -Destination "$Root\www\node_modules\mpegts.js\dist" -Force
}
if (Test-Path "$Root\node_modules\hls.js\dist\hls.min.js") {
    Copy-Item "$Root\node_modules\hls.js\dist\hls.min.js" -Destination "$Root\www\node_modules\hls.js\dist" -Force
}

Write-Host "=== 3. Unificando capacitor.config.json (com.xavi.iptvmobile) ===" -ForegroundColor Cyan
$capConfig = @'
{
  "appId": "com.xavi.iptvmobile",
  "appName": "IPTV Pro TV Box",
  "webDir": "www",
  "server": {
    "androidScheme": "http",
    "cleartext": true
  },
  "plugins": {
    "CapacitorHttp": {
      "enabled": true
    }
  }
}
'@
[System.IO.File]::WriteAllText("$Root\capacitor.config.json", $capConfig, (New-Object System.Text.UTF8Encoding($false)))

if (-not (Test-Path "$Root\android")) {
    npm install @capacitor/android
    npx cap add android
}

Write-Host "=== 4. Configurando Gradle Híbrido (Google Media3 ExoPlayer + LibVLC) ===" -ForegroundColor Cyan
$appGradlePath = "$Root\android\app\build.gradle"
if (Test-Path $appGradlePath) {
    $gradleContent = Get-Content $appGradlePath -Raw -Encoding UTF8
    $gradleContent = $gradleContent -replace "\s*implementation\s+['""]org\.videolan\.android:libvlc-all:[^'""]+['""]", ""
    $gradleContent = $gradleContent -replace "\s*implementation\s+['""]androidx\.media3:[^'""]+['""]", ""

    $hybridDeps = @"

    implementation 'androidx.media3:media3-exoplayer:1.4.1'
    implementation 'androidx.media3:media3-exoplayer-hls:1.4.1'
    implementation 'androidx.media3:media3-exoplayer-dash:1.4.1'
    implementation 'org.videolan.android:libvlc-all:3.6.0'
"@
    $gradleContent = $gradleContent -replace '(dependencies\s*\{)', "`$1$hybridDeps"

    if ($gradleContent -notmatch "packagingOptions" -and $gradleContent -notmatch "packaging\s*\{") {
        $gradleContent = $gradleContent -replace '(android\s*\{)', "`$1`r`n    packaging { jniLibs { useLegacyPackaging = true } }"
    }
    [System.IO.File]::WriteAllText($appGradlePath, $gradleContent, (New-Object System.Text.UTF8Encoding($false)))
}

Write-Host "=== 5. Escribiendo AndroidManifest.xml Universal (Móvil + TV Box) ===" -ForegroundColor Cyan
$manifest = @'
<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <uses-permission android:name="android.permission.INTERNET" />
    <uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />
    <uses-permission android:name="android.permission.WAKE_LOCK" />

    <uses-feature
        android:name="android.software.leanback"
        android:required="false" />
    <uses-feature
        android:name="android.hardware.touchscreen"
        android:required="false" />

    <queries>
        <package android:name="org.videolan.vlc" />
        <package android:name="com.mxtech.videoplayer.ad" />
        <package android:name="com.mxtech.videoplayer.pro" />
        <package android:name="org.xbmc.kodi" />
        <intent>
            <action android:name="android.intent.action.VIEW" />
            <data android:mimeType="video/*" />
        </intent>
    </queries>

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:banner="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:roundIcon="@mipmap/ic_launcher_round"
        android:supportsRtl="true"
        android:usesCleartextTraffic="true"
        android:hardwareAccelerated="true"
        android:largeHeap="true"
        android:theme="@style/AppTheme">

        <activity
            android:name=".MainActivity"
            android:label="@string/title_activity_main"
            android:theme="@style/AppTheme.NoActionBarLaunch"
            android:launchMode="singleTask"
            android:screenOrientation="unspecified"
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode|navigation"
            android:exported="true">

            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
                <category android:name="android.intent.category.LEANBACK_LAUNCHER" />
            </intent-filter>

        </activity>

        <provider
            android:name="androidx.core.content.FileProvider"
            android:authorities="${applicationId}.fileprovider"
            android:exported="false"
            android:grantUriPermissions="true">
            <meta-data
                android:name="android.support.FILE_PROVIDER_PATHS"
                android:resource="@xml/file_paths" />
        </provider>
    </application>
</manifest>
'@
$manifestPath = "$Root\android\app\src\main\AndroidManifest.xml"
[System.IO.File]::WriteAllText($manifestPath, $manifest, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "=== 6. Inyectando Plugin Híbrido ExoPlayer + LibVLC con SurfaceHolder Seguro ===" -ForegroundColor Cyan
if (Test-Path "$Root\android\app\src\main\java\com\iptvdesktop") {
    Remove-Item "$Root\android\app\src\main\java\com\iptvdesktop" -Recurse -Force
}

$javaDir = "$Root\android\app\src\main\java\com\xavi\iptvmobile"
New-Item -ItemType Directory -Path $javaDir -Force | Out-Null

$pluginJava = @'
package com.xavi.iptvmobile;

import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.ViewGroup;
import android.widget.FrameLayout;

import androidx.annotation.NonNull;
import androidx.annotation.OptIn;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.videolan.libvlc.LibVLC;
import org.videolan.libvlc.Media;
import org.videolan.libvlc.MediaPlayer;
import org.videolan.libvlc.interfaces.IVLCVout;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.security.cert.X509Certificate;
import java.util.ArrayList;
import java.util.zip.GZIPInputStream;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

@CapacitorPlugin(name = "IptvNativePlayer")
public class IptvNativePlayerPlugin extends Plugin {
    private SurfaceView videoSurface;
    private boolean surfaceReady = false;
    private ExoPlayer exoPlayer;
    private LibVLC libVLC;
    private MediaPlayer vlcPlayer;
    private String pendingUrl = null;
    private String currentPlayingUrl = null;
    private int pendingWidth = 0;
    private int pendingHeight = 0;

    @PluginMethod
    public void httpGet(PluginCall call) {
        String urlStr = call.getString("url");
        int timeout = call.getInt("timeout", 60000);
        if (urlStr == null || urlStr.isEmpty()) {
            call.reject("URL vacia");
            return;
        }
        call.setKeepAlive(true);
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                TrustManager[] trustAll = new TrustManager[]{
                    new X509TrustManager() {
                        public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
                        public void checkClientTrusted(X509Certificate[] certs, String authType) {}
                        public void checkServerTrusted(X509Certificate[] certs, String authType) {}
                    }
                };
                SSLContext sc = SSLContext.getInstance("TLS");
                sc.init(null, trustAll, new SecureRandom());

                String currentUrl = urlStr.trim();
                int status = 0;
                for (int redirects = 0; redirects < 6; redirects++) {
                    URL url = new URL(currentUrl);
                    conn = (HttpURLConnection) url.openConnection();
                    if (conn instanceof HttpsURLConnection) {
                        ((HttpsURLConnection) conn).setSSLSocketFactory(sc.getSocketFactory());
                        ((HttpsURLConnection) conn).setHostnameVerifier((hostname, session) -> true);
                    }
                    conn.setRequestMethod("GET");
                    conn.setConnectTimeout(timeout);
                    conn.setReadTimeout(timeout);
                    conn.setInstanceFollowRedirects(false);
                    conn.setRequestProperty("User-Agent", "VLC/3.0.20 LibVLC/3.0.20");
                    conn.setRequestProperty("Accept", "application/json, text/plain, */*");
                    conn.setRequestProperty("Accept-Encoding", "gzip, identity");
                    status = conn.getResponseCode();
                    if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                        String loc = conn.getHeaderField("Location");
                        conn.disconnect();
                        if (loc == null || loc.isEmpty()) break;
                        currentUrl = new URL(url, loc).toString();
                        continue;
                    }
                    break;
                }
                InputStream rawStream = (status >= 200 && status < 400) ? conn.getInputStream() : conn.getErrorStream();
                StringBuilder sb = new StringBuilder();
                if (rawStream != null) {
                    String encoding = conn.getContentEncoding();
                    InputStream decodedStream = (encoding != null && encoding.toLowerCase().contains("gzip"))
                        ? new GZIPInputStream(rawStream)
                        : rawStream;
                    try (BufferedReader br = new BufferedReader(new InputStreamReader(decodedStream, StandardCharsets.UTF_8))) {
                        char[] buf = new char[16384];
                        int n;
                        while ((n = br.read(buf)) != -1) {
                            sb.append(buf, 0, n);
                        }
                    }
                }
                JSObject ret = new JSObject();
                ret.put("status", status);
                ret.put("data", sb.toString());
                call.resolve(ret);
            } catch (Throwable t) {
                call.reject("HTTP nativo error: " + t.getClass().getSimpleName() + " - " + t.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private void ensureSurfaceView() {
        if (videoSurface != null) return;
        videoSurface = new SurfaceView(getContext());
        videoSurface.setBackgroundColor(Color.BLACK);
        videoSurface.setZOrderMediaOverlay(true);
        videoSurface.setVisibility(View.GONE);

        videoSurface.getHolder().addCallback(new SurfaceHolder.Callback() {
            @Override
            public void surfaceCreated(@NonNull SurfaceHolder holder) {
                surfaceReady = true;
                if (pendingUrl != null) {
                    String urlToPlay = pendingUrl;
                    pendingUrl = null;
                    startExoPlayerOnSurface(urlToPlay);
                }
            }

            @Override
            public void surfaceChanged(@NonNull SurfaceHolder holder, int format, int width, int height) {
                pendingWidth = width;
                pendingHeight = height;
                try {
                    if (vlcPlayer != null && vlcPlayer.getVLCVout().areViewsAttached()) {
                        vlcPlayer.getVLCVout().setWindowSize(width, height);
                    }
                } catch (Throwable ignored) {}
            }

            @Override
            public void surfaceDestroyed(@NonNull SurfaceHolder holder) {
                surfaceReady = false;
                stopAllEnginesInternal();
            }
        });

        ViewGroup root = (ViewGroup) getBridge().getWebView().getParent();
        root.addView(videoSurface, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT
        ));
    }

    private void stopAllEnginesInternal() {
        try {
            if (exoPlayer != null) {
                exoPlayer.stop();
                exoPlayer.clearMediaItems();
            }
        } catch (Throwable ignored) {}
        try {
            if (vlcPlayer != null) {
                if (vlcPlayer.isPlaying()) vlcPlayer.stop();
                if (vlcPlayer.getVLCVout().areViewsAttached()) {
                    vlcPlayer.getVLCVout().detachViews();
                }
            }
        } catch (Throwable ignored) {}
    }

    @OptIn(markerClass = UnstableApi.class)
    private void startExoPlayerOnSurface(String url) {
        if (!surfaceReady || videoSurface == null) {
            pendingUrl = url;
            return;
        }
        try {
            stopAllEnginesInternal();
            if (exoPlayer == null) {
                DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
                    .setUserAgent("VLC/3.0.20 LibVLC/3.0.20")
                    .setConnectTimeoutMs(15000)
                    .setReadTimeoutMs(15000)
                    .setAllowCrossProtocolRedirects(true);

                exoPlayer = new ExoPlayer.Builder(getContext().getApplicationContext())
                    .setMediaSourceFactory(new DefaultMediaSourceFactory(httpFactory))
                    .build();

                exoPlayer.addListener(new Player.Listener() {
                    @Override
                    public void onPlayerError(@NonNull PlaybackException error) {
                        String fallbackUrl = currentPlayingUrl;
                        if (fallbackUrl != null) {
                            startLibVlcFallbackOnSurface(fallbackUrl);
                        }
                    }
                });
            }

            exoPlayer.setVideoSurfaceView(videoSurface);
            exoPlayer.setMediaItem(MediaItem.fromUri(Uri.parse(url)));
            exoPlayer.prepare();
            exoPlayer.setPlayWhenReady(true);
        } catch (Throwable t) {
            startLibVlcFallbackOnSurface(url);
        }
    }

    private void startLibVlcFallbackOnSurface(String url) {
        if (!surfaceReady || videoSurface == null) return;
        try {
            if (exoPlayer != null) {
                exoPlayer.stop();
                exoPlayer.clearVideoSurfaceView(videoSurface);
            }
            if (libVLC == null) {
                ArrayList<String> options = new ArrayList<>();
                options.add("--network-caching=1500");
                options.add("--live-caching=1500");
                options.add("--file-caching=1500");
                options.add("--http-user-agent=VLC/3.0.20 LibVLC/3.0.20");
                libVLC = new LibVLC(getContext().getApplicationContext(), options);
            }
            if (vlcPlayer == null) {
                vlcPlayer = new MediaPlayer(libVLC);
            }
            if (vlcPlayer.isPlaying()) vlcPlayer.stop();
            IVLCVout vout = vlcPlayer.getVLCVout();
            if (!vout.areViewsAttached()) {
                vout.setVideoView(videoSurface);
                if (pendingWidth > 0 && pendingHeight > 0) {
                    vout.setWindowSize(pendingWidth, pendingHeight);
                }
                vout.attachViews();
            }
            Media media = new Media(libVLC, Uri.parse(url));
            media.setHWDecoderEnabled(true, true);
            vlcPlayer.setMedia(media);
            media.release();
            vlcPlayer.play();
        } catch (Throwable t) {
            if (videoSurface != null) videoSurface.setVisibility(View.GONE);
        }
    }

    @PluginMethod
    public void playEmbedded(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty() || getActivity() == null) {
            call.reject("URL o Activity vacia");
            return;
        }
        int x = call.getInt("x", 0);
        int y = call.getInt("y", 0);
        int width = call.getInt("width", 0);
        int height = call.getInt("height", 0);
        currentPlayingUrl = url;

        getActivity().runOnUiThread(() -> {
            try {
                ensureSurfaceView();
                pendingWidth = width;
                pendingHeight = height;

                FrameLayout.LayoutParams lp = (width > 0 && height > 0)
                    ? new FrameLayout.LayoutParams(width, height)
                    : new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT);
                if (width > 0 && height > 0) {
                    lp.leftMargin = x;
                    lp.topMargin = y;
                }
                videoSurface.setLayoutParams(lp);
                videoSurface.setVisibility(View.VISIBLE);
                videoSurface.bringToFront();

                if (surfaceReady) {
                    startExoPlayerOnSurface(url);
                } else {
                    pendingUrl = url;
                }

                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("engine", "hybrid-exoplayer-libvlc");
                call.resolve(ret);
            } catch (Throwable t) {
                if (videoSurface != null) videoSurface.setVisibility(View.GONE);
                call.reject("Error reproductor híbrido: " + t.getMessage());
            }
        });
    }

    @PluginMethod
    public void updateBounds(PluginCall call) {
        int x = call.getInt("x", 0);
        int y = call.getInt("y", 0);
        int width = call.getInt("width", 0);
        int height = call.getInt("height", 0);
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                if (videoSurface != null && videoSurface.getVisibility() == View.VISIBLE && width > 0 && height > 0) {
                    FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(width, height);
                    lp.leftMargin = x;
                    lp.topMargin = y;
                    videoSurface.setLayoutParams(lp);
                }
            } catch (Throwable ignored) {}
            call.resolve();
        });
    }

    @PluginMethod
    public void stopEmbedded(PluginCall call) {
        currentPlayingUrl = null;
        pendingUrl = null;
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                stopAllEnginesInternal();
                if (videoSurface != null) {
                    videoSurface.setVisibility(View.GONE);
                }
            } catch (Throwable ignored) {}
            call.resolve();
        });
    }

    @PluginMethod
    public void openExternal(PluginCall call) {
        String url = call.getString("url");
        String title = call.getString("title", "IPTV Stream");
        if (url == null || url.isEmpty() || getActivity() == null) {
            call.reject("URL o Activity vacia");
            return;
        }
        Uri uri = Uri.parse(url);
        for (String pkg : new String[] { "org.videolan.vlc", "com.mxtech.videoplayer.pro", "com.mxtech.videoplayer.ad", "org.xbmc.kodi" }) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, "video/*");
                intent.setPackage(pkg);
                intent.putExtra("title", title);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(intent);
                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("package", pkg);
                call.resolve(ret);
                return;
            } catch (Throwable ignored) {}
        }
        try {
            Intent generic = new Intent(Intent.ACTION_VIEW);
            generic.setDataAndType(uri, "video/*");
            generic.putExtra("title", title);
            generic.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(generic);
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("package", "system-chooser");
            call.resolve(ret);
        } catch (Throwable e) {
            call.reject("No hay reproductor disponible: " + e.getMessage());
        }
    }

    @Override
    protected void handleOnDestroy() {
        try {
            stopAllEnginesInternal();
            if (exoPlayer != null) {
                exoPlayer.release();
                exoPlayer = null;
            }
            if (vlcPlayer != null) {
                vlcPlayer.release();
                vlcPlayer = null;
            }
            if (libVLC != null) {
                libVLC.release();
                libVLC = null;
            }
        } catch (Throwable ignored) {}
        super.handleOnDestroy();
    }
}
'@
[System.IO.File]::WriteAllText("$javaDir\IptvNativePlayerPlugin.java", $pluginJava, (New-Object System.Text.UTF8Encoding($false)))

$mainActivityJava = @'
package com.xavi.iptvmobile;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(IptvNativePlayerPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
'@
[System.IO.File]::WriteAllText("$javaDir\MainActivity.java", $mainActivityJava, (New-Object System.Text.UTF8Encoding($false)))

Write-Host "=== 7. Sincronizando Capacitor y compilando APK Híbrido ExoPlayer + LibVLC ===" -ForegroundColor Cyan
npx cap sync android
Set-Location "$Root\android"
.\gradlew.bat clean assembleDebug

Set-Location $Root
New-Item -ItemType Directory -Path "$Root\entregables" -Force | Out-Null
Copy-Item "$Root\android\app\build\outputs\apk\debug\app-debug.apk" "$Root\entregables\IPTV-Pro-Universal-Movil-y-TVBox.apk" -Force
Write-Host "=== APK HÍBRIDO COMPILADO EN: $Root\entregables\IPTV-Pro-Universal-Movil-y-TVBox.apk ===" -ForegroundColor Green