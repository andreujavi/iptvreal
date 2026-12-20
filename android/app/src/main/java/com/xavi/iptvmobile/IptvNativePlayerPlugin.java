package com.xavi.iptvmobile;

import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.SurfaceHolder;
import android.view.SurfaceView;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.widget.FrameLayout;

import androidx.annotation.NonNull;
import androidx.annotation.OptIn;
import androidx.media3.common.AudioAttributes;
import androidx.media3.common.C;
import androidx.media3.common.MediaItem;
import androidx.media3.common.PlaybackException;
import androidx.media3.common.Player;
import androidx.media3.common.VideoSize;
import androidx.media3.common.util.UnstableApi;
import androidx.media3.datasource.DefaultHttpDataSource;
import androidx.media3.exoplayer.DefaultLoadControl;
import androidx.media3.exoplayer.DefaultRenderersFactory;
import androidx.media3.exoplayer.ExoPlayer;
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory;
import androidx.media3.exoplayer.trackselection.DefaultTrackSelector;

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
import java.util.zip.InflaterInputStream;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

@CapacitorPlugin(name = "IptvNativePlayer")
public class IptvNativePlayerPlugin extends Plugin {
    private static final String DEFAULT_USER_AGENT = "IPTVSmartersPro";
    private static final String[] FALLBACK_USER_AGENTS = new String[] {
        "IPTVSmartersPro",
        "VLC/3.0.20 LibVLC/3.0.20",
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36",
        "Lavf/60.16.100"
    };
    private static final int MAX_RESPONSE_CHARS = 22 * 1024 * 1024;

    private FrameLayout playerContainer;
    private SurfaceView videoSurface;
    private boolean surfaceReady = false;
    private ExoPlayer exoPlayer;
    private LibVLC libVLC;
    private MediaPlayer vlcPlayer;

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private Runnable videoWatchdogRunnable = null;
    private boolean hasRenderedVideoFrame = false;
    private int playbackGeneration = 0;

    private String currentUrl = "";
    private String currentTitle = "IPTV Stream";
    private String preferredEngine = "auto";
    private String pendingUrl = null;
    private int pendingWidth = 0;
    private int pendingHeight = 0;
    private boolean isFullscreenMode = false;

    private int executeHttpRequest(String targetUrl, int timeout, String userAgent, SSLContext sc, StringBuilder outBody) throws Exception {
        HttpURLConnection conn = null;
        try {
            String currentUrlStr = targetUrl.trim();
            int status = 0;
            for (int redirects = 0; redirects < 8; redirects++) {
                URL url = new URL(currentUrlStr);
                conn = (HttpURLConnection) url.openConnection();
                if (conn instanceof HttpsURLConnection) {
                    ((HttpsURLConnection) conn).setSSLSocketFactory(sc.getSocketFactory());
                    ((HttpsURLConnection) conn).setHostnameVerifier((hostname, session) -> true);
                }
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(timeout);
                conn.setReadTimeout(timeout);
                conn.setInstanceFollowRedirects(false);
                conn.setRequestProperty("User-Agent", userAgent);
                conn.setRequestProperty("Accept", "*/*");
                conn.setRequestProperty("Accept-Language", "es-ES,es;q=0.9,en;q=0.8");
                conn.setRequestProperty("Accept-Encoding", "gzip, deflate, identity");
                conn.setRequestProperty("Connection", "close");

                status = conn.getResponseCode();
                if (status == 301 || status == 302 || status == 303 || status == 307 || status == 308) {
                    String loc = conn.getHeaderField("Location");
                    conn.disconnect();
                    if (loc == null || loc.isEmpty()) break;
                    currentUrlStr = new URL(url, loc).toString();
                    continue;
                }
                break;
            }

            InputStream rawStream = null;
            try {
                rawStream = (status >= 200 && status < 400) ? conn.getInputStream() : conn.getErrorStream();
            } catch (Throwable ignored) {
                rawStream = conn.getErrorStream();
            }

            if (rawStream != null) {
                String encoding = conn.getContentEncoding();
                InputStream decodedStream = rawStream;
                if (encoding != null) {
                    String encLower = encoding.toLowerCase();
                    if (encLower.contains("gzip")) {
                        decodedStream = new GZIPInputStream(rawStream);
                    } else if (encLower.contains("deflate")) {
                        decodedStream = new InflaterInputStream(rawStream);
                    }
                }
                try (BufferedReader br = new BufferedReader(new InputStreamReader(decodedStream, StandardCharsets.UTF_8))) {
                    char[] buf = new char[16384];
                    int n;
                    while ((n = br.read(buf)) != -1) {
                        if (outBody.length() + n > MAX_RESPONSE_CHARS) {
                            int remaining = MAX_RESPONSE_CHARS - outBody.length();
                            if (remaining > 0) {
                                outBody.append(buf, 0, remaining);
                            }
                            break;
                        }
                        outBody.append(buf, 0, n);
                    }
                }
            }
            return status;
        } finally {
            if (conn != null) {
                try {
                    conn.disconnect();
                } catch (Throwable ignored) {}
            }
        }
    }

    @PluginMethod
    public void httpGet(PluginCall call) {
        String urlStr = call.getString("url");
        int timeout = call.getInt("timeout", 45000);
        if (urlStr == null || urlStr.trim().isEmpty()) {
            call.reject("URL vacia");
            return;
        }
        call.setKeepAlive(true);
        new Thread(() -> {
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

                ArrayList<String> candidateUrls = new ArrayList<>();
                String cleanUrl = urlStr.trim();
                candidateUrls.add(cleanUrl);
                if (cleanUrl.toLowerCase().startsWith("https://")) {
                    candidateUrls.add("http://" + cleanUrl.substring(8));
                }

                int bestStatus = 0;
                String bestBody = "";
                Exception lastEx = null;

                outer:
                for (String candidate : candidateUrls) {
                    for (String ua : FALLBACK_USER_AGENTS) {
                        try {
                            StringBuilder sb = new StringBuilder(32768);
                            int status = executeHttpRequest(candidate, timeout, ua, sc, sb);
                            String body = sb.toString();
                            if (status >= 200 && status < 300 && !body.trim().isEmpty()) {
                                bestStatus = status;
                                bestBody = body;
                                break outer;
                            }
                            if (status > bestStatus) {
                                bestStatus = status;
                                bestBody = body;
                            }
                        } catch (Exception ex) {
                            lastEx = ex;
                        }
                    }
                }

                if (bestStatus == 0 && lastEx != null) {
                    throw lastEx;
                }

                JSObject ret = new JSObject();
                ret.put("status", bestStatus);
                ret.put("ok", bestStatus >= 200 && bestStatus < 300);
                ret.put("data", bestBody);
                call.resolve(ret);
            } catch (OutOfMemoryError oom) {
                System.gc();
                call.reject("Lista IPTV demasiado grande para la memoria RAM disponible.");
            } catch (Throwable t) {
                call.reject("HTTP nativo error: " + t.getClass().getSimpleName() + " - " + (t.getMessage() != null ? t.getMessage() : "Fallo de red"));
            }
        }).start();
    }

    private void cancelWatchdog() {
        if (videoWatchdogRunnable != null) {
            mainHandler.removeCallbacks(videoWatchdogRunnable);
            videoWatchdogRunnable = null;
        }
    }

    /**
     * Recrea limpiamente el SurfaceView nativo antes de cambiar entre ExoPlayer y LibVLC
     * para evitar el crash "Surface already connected" en Android / TV Box.
     */
    private void recreateFreshSurface() {
        if (getActivity() == null) return;

        FrameLayout contentRoot = getActivity().findViewById(android.R.id.content);
        if (contentRoot == null) return;

        if (playerContainer == null) {
            playerContainer = new FrameLayout(getActivity());
            playerContainer.setBackgroundColor(Color.BLACK);
            playerContainer.setClickable(false);
            playerContainer.setFocusable(false);
            contentRoot.addView(playerContainer, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
                Gravity.TOP | Gravity.START
            ));
        }

        if (videoSurface != null) {
            try {
                playerContainer.removeView(videoSurface);
            } catch (Throwable ignored) {}
            videoSurface = null;
        }
        surfaceReady = false;

        videoSurface = new SurfaceView(getActivity());
        videoSurface.setZOrderMediaOverlay(true);
        videoSurface.getHolder().setFormat(PixelFormat.OPAQUE);
        videoSurface.setClickable(false);
        videoSurface.setFocusable(false);

        videoSurface.getHolder().addCallback(new SurfaceHolder.Callback() {
            @Override
            public void surfaceCreated(@NonNull SurfaceHolder holder) {
                surfaceReady = true;
                if (pendingUrl != null) {
                    String urlToStart = pendingUrl;
                    pendingUrl = null;
                    dispatchSelectedEngine(urlToStart);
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
                releaseAllEnginesSafely();
            }
        });

        playerContainer.addView(videoSurface, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.MATCH_PARENT,
            Gravity.CENTER
        ));
    }

    private void releaseAllEnginesSafely() {
        cancelWatchdog();
        hasRenderedVideoFrame = false;

        try {
            if (exoPlayer != null) {
                exoPlayer.stop();
                exoPlayer.release();
                exoPlayer = null;
            }
        } catch (Throwable ignored) {
            exoPlayer = null;
        }

        try {
            if (vlcPlayer != null) {
                if (vlcPlayer.isPlaying()) {
                    vlcPlayer.stop();
                }
                if (vlcPlayer.getVLCVout().areViewsAttached()) {
                    vlcPlayer.getVLCVout().detachViews();
                }
                vlcPlayer.release();
                vlcPlayer = null;
            }
        } catch (Throwable ignored) {
            vlcPlayer = null;
        }
    }

    private void dispatchSelectedEngine(String url) {
        if (!surfaceReady || videoSurface == null) {
            pendingUrl = url;
            return;
        }
        final int gen = ++playbackGeneration;
        String lower = url.split("\\?")[0].toLowerCase();

        boolean isVodOrSeries = lower.contains("/movie/")
            || lower.contains("/series/")
            || lower.contains("/vod/")
            || lower.matches(".*\\.(mp4|mkv|m4v|mov|avi)$");

        if ("vlc".equals(preferredEngine)) {
            startLibVlcEngine(url, false, gen);
        } else if ("exo".equals(preferredEngine)) {
            startExoPlayerFastEngine(url, gen);
        } else if (isVodOrSeries) {
            // Películas y series: ExoPlayer Media3 con rescate automático seguro a LibVLC
            startExoPlayerFastEngine(url, gen);
        } else {
            // Live TV: LibVLC Hardware
            startLibVlcEngine(url, true, gen);
        }
    }

    @OptIn(markerClass = UnstableApi.class)
    private void startExoPlayerFastEngine(String url, final int gen) {
        if (getActivity() == null || !surfaceReady || videoSurface == null) return;
        try {
            releaseAllEnginesSafely();

            DefaultHttpDataSource.Factory httpFactory = new DefaultHttpDataSource.Factory()
                .setUserAgent(DEFAULT_USER_AGENT)
                .setConnectTimeoutMs(15000)
                .setReadTimeoutMs(25000)
                .setAllowCrossProtocolRedirects(true);

            DefaultLoadControl fastLoadControl = new DefaultLoadControl.Builder()
                .setBufferDurationsMs(5000, 30000, 1000, 2000)
                .setPrioritizeTimeOverSizeThresholds(true)
                .build();

            DefaultRenderersFactory renderersFactory = new DefaultRenderersFactory(getActivity().getApplicationContext())
                .setExtensionRendererMode(DefaultRenderersFactory.EXTENSION_RENDERER_MODE_PREFER)
                .setEnableDecoderFallback(true);

            DefaultTrackSelector trackSelector = new DefaultTrackSelector(getActivity().getApplicationContext());
            trackSelector.setParameters(
                trackSelector.buildUponParameters()
                    .setMaxAudioChannelCount(2)
                    .setExceedAudioConstraintsIfNecessary(true)
                    .setExceedRendererCapabilitiesIfNecessary(false)
            );

            AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setUsage(C.USAGE_MEDIA)
                .setContentType(C.AUDIO_CONTENT_TYPE_MOVIE)
                .build();

            exoPlayer = new ExoPlayer.Builder(getActivity().getApplicationContext(), renderersFactory)
                .setMediaSourceFactory(new DefaultMediaSourceFactory(httpFactory))
                .setLoadControl(fastLoadControl)
                .setTrackSelector(trackSelector)
                .setAudioAttributes(audioAttributes, true)
                .build();

            exoPlayer.setVolume(1.0f);

            exoPlayer.addListener(new Player.Listener() {
                @Override
                public void onRenderedFirstFrame() {
                    if (gen != playbackGeneration) return;
                    hasRenderedVideoFrame = true;
                    cancelWatchdog();
                }

                @Override
                public void onVideoSizeChanged(@NonNull VideoSize videoSize) {
                    if (gen != playbackGeneration) return;
                    if (videoSize.width > 0 && videoSize.height > 0) {
                        hasRenderedVideoFrame = true;
                        cancelWatchdog();
                    }
                }

                @Override
                public void onPlayerError(@NonNull PlaybackException error) {
                    if (gen != playbackGeneration) return;
                    final String fallbackUrl = currentUrl;
                    if (fallbackUrl != null && !fallbackUrl.isEmpty() && getActivity() != null) {
                        getActivity().runOnUiThread(() -> switchCleanlyToLibVlc(fallbackUrl, false));
                    }
                }
            });

            exoPlayer.setVideoSurfaceView(videoSurface);
            exoPlayer.setVolume(1.0f);
            exoPlayer.setMediaItem(MediaItem.fromUri(Uri.parse(url)));
            exoPlayer.prepare();
            exoPlayer.setPlayWhenReady(true);

            videoWatchdogRunnable = () -> {
                if (gen != playbackGeneration) return;
                if (!hasRenderedVideoFrame && currentUrl != null && !currentUrl.isEmpty()) {
                    switchCleanlyToLibVlc(currentUrl, false);
                }
            };
            mainHandler.postDelayed(videoWatchdogRunnable, 4500);
        } catch (Throwable t) {
            switchCleanlyToLibVlc(url, false);
        }
    }

    private void switchCleanlyToLibVlc(String url, boolean useHwDecoder) {
        if (getActivity() == null || url == null || url.isEmpty()) return;
        releaseAllEnginesSafely();
        final int nextGen = ++playbackGeneration;
        pendingUrl = null;
        recreateFreshSurface();
        if (surfaceReady && videoSurface != null) {
            startLibVlcEngine(url, useHwDecoder, nextGen);
        } else {
            preferredEngine = "vlc";
            pendingUrl = url;
        }
    }

    private void startLibVlcEngine(String url, boolean useHwDecoder, final int gen) {
        if (getActivity() == null || !surfaceReady || videoSurface == null) return;
        try {
            releaseAllEnginesSafely();

            if (libVLC == null) {
                ArrayList<String> options = new ArrayList<>();
                options.add("--network-caching=1500");
                options.add("--live-caching=1200");
                options.add("--file-caching=2000");
                options.add("--clock-jitter=0");
                options.add("--clock-synchro=0");
                options.add("--audio-resampler=soxr");
                options.add("--http-user-agent=" + DEFAULT_USER_AGENT);
                libVLC = new LibVLC(getActivity().getApplicationContext(), options);
            }

            vlcPlayer = new MediaPlayer(libVLC);
            vlcPlayer.setEventListener(event -> {
                if (gen != playbackGeneration) return;
                if (event.type == MediaPlayer.Event.Vout) {
                    hasRenderedVideoFrame = true;
                    cancelWatchdog();
                } else if (event.type == MediaPlayer.Event.Playing || event.type == MediaPlayer.Event.ESAdded) {
                    try {
                        if (vlcPlayer != null) {
                            vlcPlayer.setVolume(100);
                            if (vlcPlayer.getAudioTrack() == -1) {
                                MediaPlayer.TrackDescription[] tracks = vlcPlayer.getAudioTracks();
                                if (tracks != null) {
                                    for (MediaPlayer.TrackDescription t : tracks) {
                                        if (t.id != -1) {
                                            vlcPlayer.setAudioTrack(t.id);
                                            break;
                                        }
                                    }
                                }
                            }
                        }
                    } catch (Throwable ignored) {}
                }
            });

            IVLCVout vout = vlcPlayer.getVLCVout();
            vout.setVideoView(videoSurface);
            if (pendingWidth > 0 && pendingHeight > 0) {
                vout.setWindowSize(pendingWidth, pendingHeight);
            }
            vout.attachViews();

            Media media = new Media(libVLC, Uri.parse(url));
            media.setHWDecoderEnabled(useHwDecoder, false);
            if (!useHwDecoder) {
                media.addOption(":avcodec-hw=none");
                media.addOption(":codec=avcodec,all");
            }
            media.addOption(":network-caching=1500");
            media.addOption(":live-caching=1200");
            media.addOption(":file-caching=2000");
            media.addOption(":audio-track=0");
            media.addOption(":http-user-agent=" + DEFAULT_USER_AGENT);
            vlcPlayer.setMedia(media);
            media.release();

            vlcPlayer.setVolume(100);
            vlcPlayer.play();

            if (useHwDecoder) {
                videoWatchdogRunnable = () -> {
                    if (gen != playbackGeneration) return;
                    if (!hasRenderedVideoFrame && currentUrl != null && !currentUrl.isEmpty()) {
                        switchCleanlyToLibVlc(currentUrl, false);
                    }
                };
                mainHandler.postDelayed(videoWatchdogRunnable, 4500);
            }
        } catch (Throwable t) {
            stopInternal();
            openUrlInExternalPlayer(url, currentTitle);
        }
    }

    private void applySystemFullscreenUi(boolean enable) {
        if (getActivity() == null) return;
        try {
            View decorView = getActivity().getWindow().getDecorView();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                WindowInsetsController controller = decorView.getWindowInsetsController();
                if (controller != null) {
                    if (enable) {
                        controller.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                        controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                    } else {
                        controller.show(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                    }
                }
            } else {
                decorView.setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                    | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                );
            }

            if (enable) {
                getActivity().setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
            } else {
                getActivity().setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            }
        } catch (Throwable ignored) {}
    }

    private void applyPlayerLayout(int x, int y, int width, int height) {
        if (playerContainer == null) return;
        if (isFullscreenMode || width <= 20 || height <= 20) {
            FrameLayout.LayoutParams fullLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT,
                Gravity.TOP | Gravity.START
            );
            fullLp.leftMargin = 0;
            fullLp.topMargin = 0;
            playerContainer.setLayoutParams(fullLp);
            playerContainer.bringToFront();
        } else {
            FrameLayout.LayoutParams boxLp = new FrameLayout.LayoutParams(
                width,
                height,
                Gravity.TOP | Gravity.START
            );
            boxLp.leftMargin = Math.max(0, x);
            boxLp.topMargin = Math.max(0, y);
            playerContainer.setLayoutParams(boxLp);
            playerContainer.bringToFront();
        }
    }

    private void stopInternal() {
        try {
            playbackGeneration++;
            currentUrl = "";
            pendingUrl = null;
            releaseAllEnginesSafely();
            if (playerContainer != null) {
                playerContainer.setVisibility(View.GONE);
            }
            if (isFullscreenMode) {
                isFullscreenMode = false;
                applySystemFullscreenUi(false);
            }
        } catch (Throwable ignored) {}
    }

    private boolean openUrlInExternalPlayer(String url, String title) {
        if (getActivity() == null || url == null || url.isEmpty()) return false;
        Uri uri = Uri.parse(url);
        for (String pkg : new String[] { "org.videolan.vlc", "com.mxtech.videoplayer.pro", "com.mxtech.videoplayer.ad", "org.xbmc.kodi" }) {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, "video/*");
                intent.setPackage(pkg);
                intent.putExtra("title", title);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getActivity().startActivity(intent);
                return true;
            } catch (Throwable ignored) {}
        }
        try {
            Intent generic = new Intent(Intent.ACTION_VIEW);
            generic.setDataAndType(uri, "video/*");
            generic.putExtra("title", title);
            generic.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getActivity().startActivity(generic);
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    @PluginMethod
    public void playEmbedded(PluginCall call) {
        String url = call.getString("url");
        String title = call.getString("title", "IPTV Stream");
        String engine = call.getString("engine", "auto");
        if (url == null || url.isEmpty() || getActivity() == null) {
            call.reject("URL o Activity vacia");
            return;
        }

        int x = call.getInt("x", 0);
        int y = call.getInt("y", 0);
        int width = call.getInt("width", 0);
        int height = call.getInt("height", 0);

        getActivity().runOnUiThread(() -> {
            try {
                releaseAllEnginesSafely();
                currentUrl = url.trim();
                currentTitle = title;
                preferredEngine = engine != null ? engine : "auto";
                pendingWidth = width;
                pendingHeight = height;

                recreateFreshSurface();
                if (playerContainer == null || videoSurface == null) {
                    call.reject("No se pudo inicializar contenedor de vídeo");
                    return;
                }

                playerContainer.setVisibility(View.VISIBLE);
                applyPlayerLayout(x, y, width, height);

                if (surfaceReady) {
                    dispatchSelectedEngine(currentUrl);
                } else {
                    pendingUrl = currentUrl;
                }

                JSObject ret = new JSObject();
                ret.put("ok", true);
                ret.put("engine", "dual-safe-exoplayer-libvlc");
                call.resolve(ret);
            } catch (Throwable t) {
                stopInternal();
                call.reject("Error arrancando reproductor nativo: " + t.getMessage());
            }
        });
    }

    @PluginMethod
    public void setFullscreen(PluginCall call) {
        boolean fullscreen = call.getBoolean("fullscreen", true);
        int x = call.getInt("x", 0);
        int y = call.getInt("y", 0);
        int width = call.getInt("width", 0);
        int height = call.getInt("height", 0);

        if (getActivity() == null) {
            call.resolve();
            return;
        }

        getActivity().runOnUiThread(() -> {
            isFullscreenMode = fullscreen;
            applySystemFullscreenUi(fullscreen);
            if (playerContainer != null && playerContainer.getVisibility() == View.VISIBLE) {
                applyPlayerLayout(x, y, width, height);
            }
            JSObject ret = new JSObject();
            ret.put("ok", true);
            ret.put("fullscreen", isFullscreenMode);
            call.resolve(ret);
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
                if (playerContainer != null && playerContainer.getVisibility() == View.VISIBLE) {
                    applyPlayerLayout(x, y, width, height);
                }
            } catch (Throwable ignored) {}
            call.resolve();
        });
    }

    @PluginMethod
    public void stopEmbedded(PluginCall call) {
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            stopInternal();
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
        if (openUrlInExternalPlayer(url, title)) {
            JSObject ret = new JSObject();
            ret.put("ok", true);
            call.resolve(ret);
        } else {
            call.reject("No hay reproductor externo disponible");
        }
    }

    @Override
    protected void handleOnPause() {
        stopInternal();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        try {
            stopInternal();
            if (libVLC != null) {
                libVLC.release();
                libVLC = null;
            }
            videoSurface = null;
            playerContainer = null;
        } catch (Throwable ignored) {}
        super.handleOnDestroy();
    }
}