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
                call.reject("Error reproductor hÃ­brido: " + t.getMessage());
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