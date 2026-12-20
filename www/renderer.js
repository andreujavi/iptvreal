const VIDEO_PROFILES = [
  { name: "H.264 / AVC Baseline", mime: 'video/mp4; codecs="avc1.42E01E"' },
  { name: "H.264 / AVC Main", mime: 'video/mp4; codecs="avc1.4D401F"' },
  { name: "H.264 / AVC High", mime: 'video/mp4; codecs="avc1.640028"' },
  { name: "H.264 High 10-bit", mime: 'video/mp4; codecs="avc1.6E0028"' },
  { name: "HEVC / H.265 (hvc1)", mime: 'video/mp4; codecs="hvc1.1.6.L93.B0"' },
  { name: "HEVC / H.265 (hev1)", mime: 'video/mp4; codecs="hev1.1.6.L93.B0"' },
  { name: "HEVC Main 10 (HDR)", mime: 'video/mp4; codecs="hvc1.2.4.L120.B0"' },
  { name: "AV1 Main (8-bit)", mime: 'video/mp4; codecs="av01.0.04M.08"' },
  { name: "AV1 Main (10-bit)", mime: 'video/mp4; codecs="av01.0.08M.10"' },
  { name: "VP8 (WebM)", mime: 'video/webm; codecs="vp8"' },
  { name: "VP9 Profile 0 (WebM)", mime: 'video/webm; codecs="vp9"' },
  { name: "VP9 Profile 2 (10-bit)", mime: 'video/webm; codecs="vp09.02.10.10"' },
  { name: "MPEG-2 Video (TS)", mime: 'video/mp2t; codecs="mp2v"' },
  { name: "MPEG-4 Part 2 (DivX/Xvid)", mime: 'video/mp4; codecs="mp4v.20.9"' },
  { name: "VC-1 / WMV9", mime: 'video/mp4; codecs="vc-1"' },
  { name: "Theora (OGG)", mime: 'video/ogg; codecs="theora"' },
  { name: "MPEG-TS Contenedor", mime: "video/mp2t" },
  { name: "MP4 Contenedor", mime: "video/mp4" },
  { name: "Matroska / MKV", mime: "video/x-matroska" },
  { name: "HLS Native (.m3u8)", mime: "application/vnd.apple.mpegurl" }
];

const AUDIO_PROFILES = [
  { name: "AAC-LC (mp4a.40.2)", mime: 'audio/mp4; codecs="mp4a.40.2"' },
  { name: "HE-AAC v1 (mp4a.40.5)", mime: 'audio/mp4; codecs="mp4a.40.5"' },
  { name: "HE-AAC v2 (mp4a.40.29)", mime: 'audio/mp4; codecs="mp4a.40.29"' },
  { name: "MP3 (audio/mpeg)", mime: "audio/mpeg" },
  { name: "MP2 (MPEG-1 Layer II)", mime: 'audio/mp2t; codecs="mp3"' },
  { name: "AC-3 (Dolby Digital)", mime: 'audio/mp4; codecs="ac-3"' },
  { name: "E-AC-3 (Dolby Digital+)", mime: 'audio/mp4; codecs="ec-3"' },
  { name: "AC-4 (Dolby AC-4)", mime: 'audio/mp4; codecs="ac-4"' },
  { name: "DTS (Coherent Acoustics)", mime: 'audio/mp4; codecs="dtsc"' },
  { name: "DTS-HD / Master Audio", mime: 'audio/mp4; codecs="dtsh"' },
  { name: "Dolby TrueHD / MLP", mime: 'audio/mp4; codecs="mlpa"' },
  { name: "Opus (WebM)", mime: 'audio/webm; codecs="opus"' },
  { name: "Opus (OGG)", mime: 'audio/ogg; codecs="opus"' },
  { name: "Vorbis (OGG)", mime: 'audio/ogg; codecs="vorbis"' },
  { name: "FLAC Lossless", mime: "audio/flac" },
  { name: "ALAC (Apple Lossless)", mime: 'audio/mp4; codecs="alac"' },
  { name: "WAV / PCM Linear", mime: 'audio/wav; codecs="1"' }
];

const UNSUPPORTED_VIDEO_REGEX = /hev1|hvc1|hevc|h265|mp2v|mpeg2|mpeg1|mp4v|xvid|divx|vc1|wmv|av01|av1|vp9|vp8|theora/i;
const UNSUPPORTED_AUDIO_REGEX = /ac-3|ec-3|eac3|ac3|ac-4|ac4|dts|dtsc|dtsh|dtse|dtsl|truehd|mlpa|mp2|mp1|wma|pcm|lpcm|alac/i;

const videoEl = document.getElementById("videoEl");
const hubTileButtons = Array.from(document.querySelectorAll(".hub-tile"));
const sourceConfigPanelEl = document.getElementById("sourceConfigPanel");
const diagnosticsSectionEl = document.getElementById("diagnosticsSection");
const sourceModeEl = document.getElementById("sourceMode");
const loadBtnEl = document.getElementById("loadBtn");
const m3uPanelEl = document.getElementById("m3uPanel");
const xtreamPanelEl = document.getElementById("xtreamPanel");
const m3uUrlEl = document.getElementById("m3uUrl");
const m3uTextEl = document.getElementById("m3uText");
const xtreamHostEl = document.getElementById("xtreamHost");
const xtreamUserEl = document.getElementById("xtreamUser");
const xtreamPassEl = document.getElementById("xtreamPass");
const xtreamExtEl = document.getElementById("xtreamExt");

const searchInputEl = document.getElementById("searchInput");
const groupSelectEl = document.getElementById("groupSelect");
const clearFavFilterBtnEl = document.getElementById("clearFavFilterBtn");
const channelListEl = document.getElementById("channelList");
const channelCountBadgeEl = document.getElementById("channelCountBadge");

const directUrlInputEl = document.getElementById("directUrlInput");
const engineSelectEl = document.getElementById("engineSelect");
const playDirectBtnEl = document.getElementById("playDirectBtn");
const stopBtnEl = document.getElementById("stopBtn");
const fullscreenBtnEl = document.getElementById("fullscreenBtn");
const openExternalBtnEl = document.getElementById("openExternalBtn");
const muteBtnEl = document.getElementById("muteBtn");
const clearLogBtnEl = document.getElementById("clearLogBtn");

const seriesDetailCardEl = document.getElementById("seriesDetailCard");
const seriesTitleLabelEl = document.getElementById("seriesTitleLabel");
const seriesPlotLabelEl = document.getElementById("seriesPlotLabel");
const seasonSelectEl = document.getElementById("seasonSelect");
const episodesListEl = document.getElementById("episodesList");

const statusLabelEl = document.getElementById("statusLabel");
const logBoxEl = document.getElementById("logBox");
const videoCodecsEl = document.getElementById("videoCodecs");
const audioCodecsEl = document.getElementById("audioCodecs");

const mseBadgeEl = document.getElementById("mseBadge");
const mpegtsBadgeEl = document.getElementById("mpegtsBadge");
const hlsBadgeEl = document.getElementById("hlsBadge");
const ffmpegBadgeEl = document.getElementById("ffmpegBadge");

let activeSection = "live";
let catalogBySection = { live: [], vod: [], series: [] };
let loadingSections = { live: false, vod: false, series: false };
let lastErrorBySection = { live: "", vod: "", series: "" };
let currentSeriesEpisodes = [];
let activeItemUrl = "";
let activeEpisodeUrl = "";
let currentOriginalUrl = "";
let currentChannelName = "";
let activeMpegts = null;
let activeHls = null;
let isStopping = false;
let ffmpegAvailable = false;
let usedFfmpegFallback = false;
let appState = { lastSource: null, favorites: [], recent: [] };

const STORAGE_KEY = "iptv_pro_tvbox_state_v1";

function parseJsonFlexible(raw) {
  if (raw == null) return null;
  if (typeof raw === "object") return raw;
  const cleaned = String(raw).replace(/^\uFEFF/, "").trim();
  if (!cleaned) return null;
  if (/^<!doctype\s+html/i.test(cleaned) || /^<html/i.test(cleaned)) {
    throw new Error("El servidor devolvió HTML de bloqueo/error en lugar de JSON.");
  }
  return JSON.parse(cleaned);
}

const platformApi = {
  async getState() {
    if (window.iptvBridge?.getState) return window.iptvBridge.getState();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : { lastSource: null, favorites: [], recent: [] };
    } catch {
      return { lastSource: null, favorites: [], recent: [] };
    }
  },

  async saveState(state) {
    if (window.iptvBridge?.saveState) return window.iptvBridge.saveState(state);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
      return { ok: true };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },

  async fetchRawText(url, timeoutMs = 30000, retriesLeft = 1) {
    const attemptFetch = async () => {
      if (window.Capacitor?.Plugins?.IptvNativePlayer?.httpGet) {
        try {
          const nativeRes = await window.Capacitor.Plugins.IptvNativePlayer.httpGet({
            url,
            timeout: timeoutMs
          });
          if (nativeRes && typeof nativeRes.status === "number") {
            return {
              ok: nativeRes.status >= 200 && nativeRes.status < 300,
              status: nativeRes.status,
              data: nativeRes.data,
              text: String(nativeRes.data ?? "")
            };
          }
        } catch (natErr) {
          log(`IptvNativePlayer.httpGet aviso (${natErr.message}), probando CapacitorHttp...`, "warn");
        }
      }

      if (window.Capacitor?.Plugins?.CapacitorHttp) {
        try {
          const res = await window.Capacitor.Plugins.CapacitorHttp.get({
            url,
            connectTimeout: timeoutMs,
            readTimeout: timeoutMs,
            headers: {
              "User-Agent": "IPTVSmartersPro",
              "Accept": "*/*"
            }
          });
          return {
            ok: res.status >= 200 && res.status < 300,
            status: res.status,
            data: res.data,
            text: typeof res.data === "string" ? res.data : JSON.stringify(res.data)
          };
        } catch (capErr) {
          log(`CapacitorHttp aviso (${capErr.message}), probando fetch directo...`, "warn");
        }
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, { signal: controller.signal });
        const text = await res.text();
        return { ok: res.ok, status: res.status, data: text, text };
      } finally {
        clearTimeout(timer);
      }
    };

    const result = await attemptFetch();
    if ([521, 522, 525].includes(result.status) && /^https:\/\//i.test(url)) {
      const httpFallbackUrl = url.replace(/^https:\/\//i, "http://");
      return this.fetchRawText(httpFallbackUrl, timeoutMs, retriesLeft);
    }
    if ((result.status === 503 || result.status === 429) && retriesLeft > 0) {
      await new Promise((r) => setTimeout(r, 2000));
      return this.fetchRawText(url, timeoutMs, retriesLeft - 1);
    }
    return result;
  },

  extractXtreamFromM3uUrl(rawUrl) {
    try {
      const parsed = new URL(normalizeStreamUrl(rawUrl));
      const user = parsed.searchParams.get("username");
      const pass = parsed.searchParams.get("password");
      if (user && pass && (parsed.pathname.includes("get.php") || parsed.pathname.includes("player_api.php"))) {
        return {
          host: `${parsed.protocol}//${parsed.host}`,
          username: user,
          password: pass,
          ext: parsed.searchParams.get("output") === "m3u8" ? "m3u8" : "ts"
        };
      }
    } catch (_) {}
    return null;
  },

  async resolveWebXtreamSession(host, username, password, preferredExt = "ts") {
    let cleanHost = normalizeStreamUrl(host).replace(/\/+$/, "");
    try {
      const parsedHost = new URL(cleanHost);
      cleanHost = `${parsedHost.protocol}//${parsedHost.host}`;
    } catch (_) {}

    const authUrl = `${cleanHost}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
    const authRes = await this.fetchRawText(authUrl);

    if (!authRes.ok) {
      throw new Error(`Servidor Xtream devolvió HTTP ${authRes.status} al autenticar.`);
    }

    let payload;
    try {
      payload = parseJsonFlexible(authRes.data ?? authRes.text);
    } catch {
      throw new Error("Respuesta de autenticación Xtream inválida (no es JSON).");
    }

    const userInfo = payload?.user_info || {};
    const serverInfo = payload?.server_info || {};

    if (Number(userInfo.auth) === 0) {
      throw new Error("Credenciales Xtream rechazadas (auth=0).");
    }
    if (userInfo.status && String(userInfo.status).toLowerCase() !== "active") {
      throw new Error(`Cuenta Xtream no activa (estado: ${userInfo.status}).`);
    }

    const allowedFormats = Array.isArray(userInfo.allowed_output_formats)
      ? userInfo.allowed_output_formats.map((f) => String(f).toLowerCase())
      : [];

    let resolvedExt = preferredExt === "m3u8" ? "m3u8" : "ts";
    if (allowedFormats.length > 0 && !allowedFormats.includes(resolvedExt)) {
      resolvedExt = allowedFormats.includes("m3u8") ? "m3u8" : allowedFormats[0];
    }

    let effectiveBaseUrl = cleanHost;
    try {
      const parsedInput = new URL(cleanHost);
      const proto = serverInfo.server_protocol
        ? `${String(serverInfo.server_protocol).replace(/:+$/, "")}:`
        : parsedInput.protocol;
      const srvHost = serverInfo.url || parsedInput.hostname;
      const srvPort =
        proto === "https:"
          ? serverInfo.https_port || parsedInput.port
          : serverInfo.port || parsedInput.port;

      if (srvHost) {
        effectiveBaseUrl = srvPort ? `${proto}//${srvHost}:${srvPort}` : `${proto}//${srvHost}`;
      }
    } catch (_) {}

    return {
      baseUrl: effectiveBaseUrl.replace(/\/+$/, ""),
      resolvedExt,
      accountSummary: {
        status: userInfo.status || "Active",
        expDate: userInfo.exp_date ? Number(userInfo.exp_date) : null,
        activeCons: userInfo.active_cons ?? "0",
        maxConnections: userInfo.max_connections ?? "1",
        allowedFormats
      }
    };
  },

  async loadM3U(rawUrl) {
    if (window.iptvBridge?.loadM3U) return window.iptvBridge.loadM3U(rawUrl);
    try {
      const url = normalizeStreamUrl(rawUrl);
      const r = await this.fetchRawText(url);
      return { ...r, url };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },

  async loadXtream(payload) {
    if (window.iptvBridge?.loadXtream) return window.iptvBridge.loadXtream(payload);
    return this.webXtreamFetch(payload, "live");
  },

  async loadVod(payload) {
    if (window.iptvBridge?.loadVod) return window.iptvBridge.loadVod(payload);
    return this.webXtreamFetch(payload, "vod");
  },

  async loadSeries(payload) {
    if (window.iptvBridge?.loadSeries) return window.iptvBridge.loadSeries(payload);
    return this.webXtreamFetch(payload, "series");
  },

  async loadSeriesInfo({ host, username, password, seriesId }) {
    if (window.iptvBridge?.loadSeriesInfo) {
      return window.iptvBridge.loadSeriesInfo({ host, username, password, seriesId });
    }
    try {
      const session = await this.resolveWebXtreamSession(host, username, password, "ts");
      const cleanHost = session.baseUrl;
      const url = `${cleanHost}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}&action=get_series_info&series_id=${encodeURIComponent(seriesId)}`;
      const res = await this.fetchRawText(url);
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const data = parseJsonFlexible(res.data ?? res.text) || {};
      const episodes = [];
      const epMap = data?.episodes || {};
      for (const seasonKey of Object.keys(epMap)) {
        for (const ep of epMap[seasonKey] || []) {
          if (!ep || ep.id == null) continue;
          const ext = String(ep.container_extension || "mp4").replace(/^\.+/, "");
          episodes.push({
            id: `ep_${ep.id}`,
            season: String(seasonKey),
            episodeNum: ep.episode_num || "",
            title: ep.title || `T${seasonKey}E${ep.episode_num || ""}`,
            url: `${cleanHost}/series/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${ep.id}.${ext}`
          });
        }
      }
      return { ok: true, info: data?.info || {}, episodes };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  },

  async webXtreamFetch({ host, username, password, ext = "ts" }, section) {
    try {
      if (!host || !username || !password) {
        return { ok: false, error: "Faltan datos de conexión Xtream." };
      }
      const session = await this.resolveWebXtreamSession(host, username, password, ext);
      const cleanHost = session.baseUrl;
      const safeExt = session.resolvedExt;

      const catAction =
        section === "vod" ? "get_vod_categories" : section === "series" ? "get_series_categories" : "get_live_categories";
      const listAction =
        section === "vod" ? "get_vod_streams" : section === "series" ? "get_series" : "get_live_streams";

      const base = `${cleanHost}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
      const [catsRes, listRes] = await Promise.all([
        this.fetchRawText(`${base}&action=${catAction}`),
        this.fetchRawText(`${base}&action=${listAction}`)
      ]);
      if (!listRes.ok) return { ok: false, error: `HTTP ${listRes.status}` };

      const cats = catsRes.ok ? parseJsonFlexible(catsRes.data ?? catsRes.text) || [] : [];
      const parsedRows = parseJsonFlexible(listRes.data ?? listRes.text) || [];
      const rows = Array.isArray(parsedRows)
        ? parsedRows
        : parsedRows && typeof parsedRows === "object"
          ? Object.values(parsedRows)
          : [];

      if (!rows.length) {
        return { ok: false, error: "El servidor respondió sin elementos en esta categoría." };
      }

      const catArray = Array.isArray(cats)
        ? cats
        : cats && typeof cats === "object"
          ? Object.values(cats)
          : [];
      const catMap = new Map(
        catArray.map((c) => [String(c.category_id), c.category_name])
      );

      if (section === "series") {
        return {
          ok: true,
          accountSummary: session.accountSummary,
          items: rows
            .filter((s) => s && s.series_id != null)
            .map((s) => ({
              id: `series_${s.series_id}`,
              type: "series",
              seriesId: s.series_id,
              name: s.name || `Serie ${s.series_id}`,
              group: catMap.get(String(s.category_id)) || "Series",
              plot: s.plot || "",
              url: `series://${s.series_id}`
            }))
        };
      }

      if (section === "vod") {
        return {
          ok: true,
          accountSummary: session.accountSummary,
          items: rows
            .filter((m) => m && m.stream_id != null)
            .map((m) => {
              const mExt = String(m.container_extension || "mp4").replace(/^\.+/, "");
              return {
                id: `vod_${m.stream_id}`,
                type: "vod",
                name: m.name || `Pelicula ${m.stream_id}`,
                group: catMap.get(String(m.category_id)) || "Películas",
                url: `${cleanHost}/movie/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${m.stream_id}.${mExt}`
              };
            })
        };
      }

      return {
        ok: true,
        resolvedExt: safeExt,
        accountSummary: session.accountSummary,
        items: rows
          .filter((ch) => ch && ch.stream_id != null)
          .map((ch) => ({
            id: `xtream_${ch.stream_id}`,
            type: "live",
            name: ch.name || `Canal ${ch.stream_id}`,
            group: catMap.get(String(ch.category_id)) || "General",
            url: `${cleanHost}/live/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${ch.stream_id}.${safeExt}`
          }))
      };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
};

function log(message, level = "info") {
  const stamp = new Date().toLocaleTimeString();
  const line = `[${stamp}] [${level.toUpperCase()}] ${message}\n`;
  if (logBoxEl) {
    logBoxEl.textContent += line;
    logBoxEl.scrollTop = logBoxEl.scrollHeight;
  }
}

function setStatus(text, cls = "") {
  if (statusLabelEl) {
    statusLabelEl.textContent = text;
    statusLabelEl.className = cls;
  }
}

function normalizeStreamUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s) || /^series:\/\//i.test(s)) return s;
  return `http://${s}`;
}

function evaluateCodec(mime) {
  const canPlay = videoEl ? videoEl.canPlayType(mime) : "";
  const mse =
    typeof MediaSource !== "undefined"
      ? MediaSource
      : typeof ManagedMediaSource !== "undefined"
        ? ManagedMediaSource
        : null;
  const mseOk = mse && typeof mse.isTypeSupported === "function" ? Boolean(mse.isTypeSupported(mime)) : false;

  if (mseOk) return { text: "MSE + Nativo", cls: "ok" };
  if (canPlay === "probably") return { text: "Nativo", cls: "ok" };
  if (canPlay === "maybe") return { text: "Posible", cls: "warn" };
  if (ffmpegAvailable) return { text: "FFmpeg Auto", cls: "ok" };
  if (window.Capacitor?.Plugins?.IptvNativePlayer) return { text: "LibVLC / Nativo", cls: "ok" };
  return { text: "VLC / Externo", cls: "warn" };
}

function renderCodecs() {
  if (!videoCodecsEl || !audioCodecsEl) return;
  videoCodecsEl.innerHTML = "";
  audioCodecsEl.innerHTML = "";

  for (const item of VIDEO_PROFILES) {
    const res = evaluateCodec(item.mime);
    const pill = document.createElement("div");
    pill.className = "codec-pill";
    pill.innerHTML = `<span title="${item.mime}">${item.name}</span><span class="${res.cls}">${res.text}</span>`;
    videoCodecsEl.appendChild(pill);
  }

  for (const item of AUDIO_PROFILES) {
    const res = evaluateCodec(item.mime);
    const pill = document.createElement("div");
    pill.className = "codec-pill";
    pill.innerHTML = `<span title="${item.mime}">${item.name}</span><span class="${res.cls}">${res.text}</span>`;
    audioCodecsEl.appendChild(pill);
  }
}

async function renderBadges() {
  const hasMse = typeof MediaSource !== "undefined" || typeof ManagedMediaSource !== "undefined";
  if (mseBadgeEl) {
    mseBadgeEl.textContent = `MSE: ${hasMse ? "OK" : "No"}`;
    mseBadgeEl.className = `badge ${hasMse ? "ok" : "err"}`;
  }

  const hasMpegts = Boolean(window.mpegts && window.mpegts.getFeatureList().mseLivePlayback);
  if (mpegtsBadgeEl) {
    mpegtsBadgeEl.textContent = `mpegts.js: ${hasMpegts ? "OK" : "No"}`;
    mpegtsBadgeEl.className = `badge ${hasMpegts ? "ok" : "warn"}`;
  }

  const hasHls = Boolean(window.Hls && window.Hls.isSupported());
  if (hlsBadgeEl) {
    hlsBadgeEl.textContent = `hls.js: ${hasHls ? "OK" : "No"}`;
    hlsBadgeEl.className = `badge ${hasHls ? "ok" : "warn"}`;
  }

  if (ffmpegBadgeEl) {
    if (window.iptvBridge?.checkFfmpeg) {
      const ff = await window.iptvBridge.checkFfmpeg();
      ffmpegAvailable = Boolean(ff.available);
      const vlcTag = ff.vlcAvailable ? " + VLC" : "";
      ffmpegBadgeEl.textContent = `ffmpeg: ${ffmpegAvailable ? "OK" : "No"}${vlcTag}`;
      ffmpegBadgeEl.className = `badge ${ffmpegAvailable || ff.vlcAvailable ? "ok" : "warn"}`;
    } else if (window.Capacitor?.Plugins?.IptvNativePlayer) {
      ffmpegBadgeEl.textContent = "LibVLC Hardware: OK";
      ffmpegBadgeEl.className = "badge ok";
    } else {
      ffmpegBadgeEl.textContent = "Android TV / Web";
      ffmpegBadgeEl.className = "badge ok";
    }
  }
}

async function stopPlayer(resetFallbackState = true, silentStatus = false) {
  isStopping = true;

  if (resetFallbackState) {
    usedFfmpegFallback = false;
  }

  if (window.Capacitor?.Plugins?.IptvNativePlayer?.stopEmbedded) {
    try {
      await window.Capacitor.Plugins.IptvNativePlayer.stopEmbedded();
    } catch (_) {}
  }

  if (activeMpegts) {
    try {
      activeMpegts.pause();
      activeMpegts.unload();
      activeMpegts.detachMediaElement();
      activeMpegts.destroy();
    } catch (_) {}
    activeMpegts = null;
  }

  if (activeHls) {
    try {
      activeHls.stopLoad();
      activeHls.destroy();
    } catch (_) {}
    activeHls = null;
  }

  if (window.iptvBridge?.stopTranscode) {
    try {
      await window.iptvBridge.stopTranscode();
    } catch (_) {}
  }

  if (videoEl) {
    videoEl.pause();
    videoEl.removeAttribute("src");
    videoEl.load();
  }

  if (!silentStatus) {
    setStatus("Reproducción detenida.");
  }
  queueMicrotask(() => {
    isStopping = false;
  });
}

function resolveEngine(url, mode) {
  if (mode === "libvlc") return "libvlc";
  if (mode === "external") return "external";
  if (mode !== "auto") return mode;
  let pathname = "";
  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch {
    pathname = url.split("?")[0].toLowerCase();
  }

  if (window.Capacitor?.Plugins?.IptvNativePlayer?.playEmbedded) {
    if (activeSection === "live" || /\.(ts|m2ts|flv|mkv|avi|wmv|mpg|mpeg)$/i.test(pathname) || !/\.[a-z0-9]{2,5}$/i.test(pathname)) {
      return "libvlc";
    }
  }

  if (pathname.endsWith(".m3u8")) return "hls";
  if (pathname.endsWith(".ts") || pathname.endsWith(".m2ts") || pathname.endsWith(".flv")) return "mpegts";

  if (/\.(mkv|avi|wmv|asf|vob|mpg|mpeg|divx|rmvb|3gp|ogv)$/i.test(pathname)) {
    if (ffmpegAvailable) return "ffmpeg";
    if (window.Capacitor?.Plugins?.IptvNativePlayer) return "external";
    return "native";
  }

  const hasKnownExtension = /\.[a-z0-9]{2,5}$/i.test(pathname);
  if (activeSection === "live" && !hasKnownExtension) {
    return "mpegts";
  }

  return "native";
}

function toHlsCandidateUrl(url) {
  return String(url || "").replace(/\.ts(\?.*)?$/i, ".m3u8$1");
}

function getVideoBoxNativeBounds() {
  const box = document.querySelector(".video-box");
  if (!box) return { x: 0, y: 0, width: 0, height: 0 };
  const rect = box.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  return {
    x: Math.round(rect.left * dpr),
    y: Math.round(rect.top * dpr),
    width: Math.round(rect.width * dpr),
    height: Math.round(rect.height * dpr)
  };
}

async function launchEmbeddedLibVlc(url, title = "") {
  const nativePlugin = window.Capacitor?.Plugins?.IptvNativePlayer;
  if (!nativePlugin?.playEmbedded) {
    return false;
  }
  try {
    const bounds = getVideoBoxNativeBounds();
    const res = await nativePlugin.playEmbedded({ url, title, ...bounds });
    if (res?.ok) {
      log(`LibVLC integrado decodificando por hardware dentro de la app -> ${title || url}`, "ok");
      return true;
    }
  } catch (e) {
    log(`Error iniciando LibVLC integrado: ${e.message}`, "warn");
  }
  return false;
}

async function launchAndroidExternalPlayer(url, title = "") {
  const nativePlugin = window.Capacitor?.Plugins?.IptvNativePlayer;
  if (nativePlugin?.openExternal) {
    try {
      const res = await nativePlugin.openExternal({ url, title: title || "IPTV Stream" });
      if (res?.ok) {
        log(`Abierto en reproductor externo (${res.package}) -> ${title || url}`, "ok");
        return true;
      }
    } catch (e) {
      log(`Aviso reproductor externo: ${e.message}`, "warn");
    }
  }

  const withoutProto = url.replace(/^https?:\/\//i, "");
  const proto = /^https:\/\//i.test(url) ? "https" : "http";
  const intentUrl = `intent://${withoutProto}#Intent;scheme=${proto};type=video/*;S.title=${encodeURIComponent(title || "IPTV")};end`;
  window.location.href = intentUrl;
  return true;
}

async function triggerFinalDevicePlayerFallback(url, title = "", reason = "") {
  log(`Puente automático de códecs activado (${reason})...`, "warn");
  if (await launchEmbeddedLibVlc(url, title)) {
    setStatus(`Reproduciendo con LibVLC Integrado -> ${title || url}`, "ok");
    return;
  }
  if (window.iptvBridge?.openExternal) {
    setStatus(`Abriendo en reproductor instalado en PC (VLC/sistema) -> ${title || url}`, "ok");
    const r = await window.iptvBridge.openExternal(url);
    if (!r.ok) {
      log(`No se pudo abrir reproductor externo en PC: ${r.error}`, "error");
      setStatus(`Error abriendo reproductor externo: ${r.error}`, "err");
    }
    return;
  }

  setStatus(`Redirigiendo al decodificador hardware Android / VLC -> ${title || url}`, "ok");
  await launchAndroidExternalPlayer(url, title);
}

async function startFfmpegPlayback(originalUrl, channelName = "", transcodeMode = "full") {
  if (!window.iptvBridge?.getTranscodeUrl) {
    return false;
  }
  const res = await window.iptvBridge.getTranscodeUrl({ url: originalUrl, mode: transcodeMode });
  if (!res.ok || !res.url) {
    log(`No se pudo iniciar FFmpeg: ${res.error || "error desconocido"}`, "error");
    return false;
  }
  usedFfmpegFallback = true;
  const label = transcodeMode === "audio" ? "FFmpeg Audio-Fix (c:v copy + AAC)" : "FFmpeg Universal (H.264 + AAC)";
  log(`Activando ${label} para: ${channelName || originalUrl}`, "warn");
  await playStream(res.url, "mpegts", channelName, {
    isTranscoded: true,
    originalUrl,
    transcodeLabel: label
  });
  return true;
}

async function resolvePlaybackUrl(url, engine, meta) {
  if (meta.isTranscoded) return url;
  if (engine === "mpegts" && window.iptvBridge?.getTranscodeUrl && /^https?:\/\//i.test(url)) {
    const proxied = await window.iptvBridge.getTranscodeUrl({ url, mode: "proxy" });
    if (proxied?.ok && proxied.url) {
      return proxied.url;
    }
  }
  return url;
}

async function playStream(rawUrl, mode = "auto", channelName = "", meta = {}) {
  const url = normalizeStreamUrl(rawUrl);
  if (!url || /^series:\/\//i.test(url)) return;

  if (!meta.isTranscoded) {
    currentOriginalUrl = url;
    currentChannelName = channelName;
  }

  await stopPlayer(!meta.isTranscoded);

  activeItemUrl = meta.originalUrl || url;
  if (directUrlInputEl) directUrlInputEl.value = activeItemUrl;
  renderCatalogList();

  if (videoEl) {
    videoEl.muted = false;
    if (videoEl.volume === 0) videoEl.volume = 1.0;
  }

  const engine = resolveEngine(url, mode);

  if (engine === "libvlc") {
    activeItemUrl = url;
    if (directUrlInputEl) directUrlInputEl.value = url;
    renderCatalogList();
    const ok = await launchEmbeddedLibVlc(url, channelName);
    if (ok) {
      setStatus(`Reproduciendo (LibVLC Hardware) -> ${channelName || url}`, "ok");
      return;
    }
    await triggerFinalDevicePlayerFallback(url, channelName, "LibVLC no disponible");
    return;
  }

  if (engine === "external") {
    activeItemUrl = url;
    if (directUrlInputEl) directUrlInputEl.value = url;
    renderCatalogList();
    setStatus(`Abriendo en VLC / Reproductor Nativo -> ${channelName || url}`, "ok");
    log(`Lanzando decodificador nativo / VLC -> ${url}`);
    if (window.iptvBridge?.openExternal) {
      await window.iptvBridge.openExternal(url);
    } else {
      await launchAndroidExternalPlayer(url, channelName);
    }
    return;
  }

  if (engine === "ffmpeg" && !meta.isTranscoded) {
    if (!ffmpegAvailable) {
      log("FFmpeg no está disponible; abriendo automáticamente en VLC/nativo...", "warn");
      await triggerFinalDevicePlayerFallback(url, channelName, "FFmpeg no instalado");
      return;
    }
    const ok = await startFfmpegPlayback(url, channelName, "full");
    if (!ok) {
      await triggerFinalDevicePlayerFallback(url, channelName, "Fallo iniciando FFmpeg");
    }
    return;
  }

  const streamUrl = await resolvePlaybackUrl(url, engine, meta);

  setStatus(`Conectando (${engine}) -> ${channelName || url}`, "warn");
  log(`Reproduciendo [${engine}] "${channelName || "Stream"}" -> ${url}`);

  if (engine === "mpegts") {
    if (!window.mpegts || !window.mpegts.getFeatureList().mseLivePlayback) {
      log("mpegts.js no disponible; intentando reproductor nativo...", "warn");
      videoEl.src = url;
      videoEl.load();
      await videoEl.play().catch(() => {});
      return;
    }

    const isFlv = url.split("?")[0].toLowerCase().endsWith(".flv");
    const player = window.mpegts.createPlayer(
      {
        type: isFlv ? "flv" : "mpegts",
        isLive: activeSection === "live" || Boolean(meta.isTranscoded),
        url: streamUrl
      },
      {
        enableStashBuffer: false,
        fixAudioTimestampGap: true,
        autoCleanupSourceBuffer: true
      }
    );

    player.attachMediaElement(videoEl);
    player.load();

    player.on(window.mpegts.Events.MEDIA_INFO, async (info) => {
      if (isStopping || meta.isTranscoded) return;
      const vCodec = String(info?.videoCodec || "").toLowerCase();
      const aCodec = String(info?.audioCodec || "").toLowerCase();
      log(`Pistas detectadas -> video: ${vCodec || "ninguno"}, audio: ${aCodec || "sin audio / no soportado"}`);

      const unsupportedVideo = UNSUPPORTED_VIDEO_REGEX.test(vCodec);
      if (unsupportedVideo && !usedFfmpegFallback && currentOriginalUrl) {
        log(`Vídeo ${vCodec} no soportado por WebView; activando decodificación nativa...`, "warn");
        if (ffmpegAvailable) {
          await startFfmpegPlayback(currentOriginalUrl, currentChannelName, "full");
        } else {
          await stopPlayer(true, true);
          await triggerFinalDevicePlayerFallback(currentOriginalUrl, currentChannelName, `Vídeo ${vCodec}`);
        }
        return;
      }

      const unsupportedAudio =
        !info?.hasAudio ||
        !aCodec ||
        UNSUPPORTED_AUDIO_REGEX.test(aCodec);

      if (unsupportedAudio && !usedFfmpegFallback && currentOriginalUrl) {
        log(`Audio no soportado (${aCodec || "Dolby/AC3/DTS"}). Rescatando sonido...`, "warn");
        if (ffmpegAvailable) {
          await startFfmpegPlayback(currentOriginalUrl, currentChannelName, "audio");
        } else if (!window.iptvBridge) {
          await stopPlayer(true, true);
          await triggerFinalDevicePlayerFallback(currentOriginalUrl, currentChannelName, `Audio ${aCodec || "AC3"}`);
        }
      }
    });

    player.on(window.mpegts.Events.ERROR, async (errorType, errorDetail, info) => {
      if (isStopping) return;
      log(`mpegts error -> type=${errorType}, detail=${errorDetail}, info=${JSON.stringify(info)}`, "error");

      if (!usedFfmpegFallback && ffmpegAvailable && currentOriginalUrl) {
        await startFfmpegPlayback(currentOriginalUrl, currentChannelName, "full");
        return;
      }

      const hlsCandidate = toHlsCandidateUrl(currentOriginalUrl);
      if (!meta.triedHls && hlsCandidate !== currentOriginalUrl) {
        log("Probando variante HLS (.m3u8) automáticamente...", "warn");
        await playStream(hlsCandidate, "hls", currentChannelName, {
          ...meta,
          triedHls: true,
          triedMpegts: true
        });
        return;
      }

      if (!meta.triedNativeFallback && currentOriginalUrl) {
        log("Cambiando a reproductor hardware nativo (<video>)...", "warn");
        await playStream(currentOriginalUrl, "native", currentChannelName, {
          ...meta,
          triedNativeFallback: true,
          triedMpegts: true
        });
        return;
      }

      await stopPlayer(true, true);
      await triggerFinalDevicePlayerFallback(currentOriginalUrl || url, currentChannelName, errorDetail || errorType);
    });

    activeMpegts = player;
    try {
      await videoEl.play();
      setStatus(`Reproduciendo (${meta.transcodeLabel || "mpegts.js"}) -> ${channelName || activeItemUrl}`, "ok");
    } catch (err) {
      log(`play() pendiente/bloqueado (${err.name}): ${err.message}`, "warn");
    }
    return;
  }

  if (engine === "hls") {
    if (window.Hls && window.Hls.isSupported()) {
      const hls = new window.Hls({ enableWorker: true });
      hls.loadSource(url);
      hls.attachMedia(videoEl);

      hls.on(window.Hls.Events.MANIFEST_PARSED, (_ev, data) => {
        const level = data?.levels?.[0] || {};
        const videoCodec = level.videoCodec || "";
        const audioCodec = level.audioCodec || "";
        if (UNSUPPORTED_VIDEO_REGEX.test(videoCodec) && !usedFfmpegFallback && currentOriginalUrl) {
          if (ffmpegAvailable) {
            startFfmpegPlayback(currentOriginalUrl, currentChannelName, "full");
          } else {
            stopPlayer(true, true).then(() =>
              triggerFinalDevicePlayerFallback(currentOriginalUrl, currentChannelName, `HLS ${videoCodec}`)
            );
          }
          return;
        }
        if (UNSUPPORTED_AUDIO_REGEX.test(audioCodec) && !usedFfmpegFallback && currentOriginalUrl) {
          if (ffmpegAvailable) {
            startFfmpegPlayback(currentOriginalUrl, currentChannelName, "audio");
          } else if (!window.iptvBridge) {
            stopPlayer(true, true).then(() =>
              triggerFinalDevicePlayerFallback(currentOriginalUrl, currentChannelName, `HLS Audio ${audioCodec}`)
            );
          }
        }
      });

      hls.on(window.Hls.Events.ERROR, async (_ev, data) => {
        if (isStopping) return;
        log(`hls.js error -> type=${data.type}, details=${data.details}, fatal=${data.fatal}`, "error");
        if (data.fatal) {
          if (!usedFfmpegFallback && ffmpegAvailable && currentOriginalUrl) {
            await startFfmpegPlayback(currentOriginalUrl, currentChannelName, "full");
            return;
          }
          if (!meta.triedNativeFallback && currentOriginalUrl) {
            log("Reintentando HLS nativo en el sistema...", "warn");
            await playStream(url, "native", currentChannelName, {
              ...meta,
              triedNativeFallback: true,
              triedHls: true
            });
            return;
          }
          await stopPlayer(true, true);
          await triggerFinalDevicePlayerFallback(currentOriginalUrl || url, currentChannelName, data.details);
        }
      });

      activeHls = hls;
    } else if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
      videoEl.src = url;
    } else {
      log("HLS no soportado en este entorno; pasando a reproductor externo...", "warn");
      await triggerFinalDevicePlayerFallback(url, channelName, "HLS no soportado");
      return;
    }

    try {
      await videoEl.play();
      setStatus(`Reproduciendo (HLS) -> ${channelName || activeItemUrl}`, "ok");
    } catch (err) {
      log(`play() HLS pendiente (${err.name}): ${err.message}`, "warn");
    }
    return;
  }

  videoEl.src = url;
  videoEl.dataset.triedHls = meta.triedHls ? "1" : "";
  videoEl.dataset.triedMpegts = meta.triedMpegts ? "1" : "";
  videoEl.load();
  try {
    await videoEl.play();
    setStatus(`Reproduciendo (Nativo) -> ${channelName || activeItemUrl}`, "ok");
  } catch (err) {
    log(`play() nativo pendiente (${err.name}): ${err.message}`, "warn");
  }
}

function parseM3UContent(rawText) {
  const lines = String(rawText || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const live = [];
  const vod = [];
  let pendingName = "";
  let pendingGroup = "General";
  let pendingLogo = "";

  for (const line of lines) {
    if (line.startsWith("#EXTINF:")) {
      const groupMatch = line.match(/group-title="([^"]*)"/i);
      const logoMatch = line.match(/tvg-logo="([^"]*)"/i);
      const commaIdx = line.lastIndexOf(",");
      pendingGroup = groupMatch && groupMatch[1].trim() ? groupMatch[1].trim() : "General";
      pendingLogo = logoMatch && logoMatch[1].trim() ? logoMatch[1].trim() : "";
      pendingName = commaIdx !== -1 ? line.slice(commaIdx + 1).trim() : "Canal sin nombre";
    } else if (!line.startsWith("#")) {
      const normUrl = normalizeStreamUrl(line);
      if (normUrl) {
        const cleanPath = normUrl.split("?")[0].toLowerCase();
        const isMovie = /\/movie\//i.test(cleanPath) || /\.(mp4|mkv|avi|mov|m4v|wmv|divx)$/i.test(cleanPath);
        const item = {
          id: `m3u_${live.length + vod.length}_${normUrl}`,
          type: isMovie ? "vod" : "live",
          name: pendingName || normUrl,
          group: pendingGroup,
          logo: pendingLogo,
          url: normUrl
        };
        if (isMovie) vod.push(item);
        else live.push(item);
      }
      pendingName = "";
      pendingGroup = "General";
      pendingLogo = "";
    }
  }
  return { live, vod };
}

function getCurrentItems() {
  return catalogBySection[activeSection] || [];
}

function rebuildGroups() {
  if (!groupSelectEl) return;
  const items = getCurrentItems();
  const current = groupSelectEl.value;
  const groups = Array.from(new Set(items.map((c) => c.group))).sort((a, b) => a.localeCompare(b));

  groupSelectEl.innerHTML = "";
  const allOpt = document.createElement("option");
  allOpt.value = "__ALL__";
  allOpt.textContent = `Todas las categorías (${items.length})`;
  groupSelectEl.appendChild(allOpt);

  const favOpt = document.createElement("option");
  favOpt.value = "__FAV__";
  favOpt.textContent = `★ Favoritos (${appState.favorites.length})`;
  groupSelectEl.appendChild(favOpt);

  for (const g of groups) {
    const opt = document.createElement("option");
    opt.value = g;
    opt.textContent = g;
    groupSelectEl.appendChild(opt);
  }

  if (Array.from(groupSelectEl.options).some((o) => o.value === current)) {
    groupSelectEl.value = current;
  } else {
    groupSelectEl.value = "__ALL__";
  }
}

function isFavorite(idOrUrl) {
  return appState.favorites.includes(idOrUrl);
}

async function toggleFavorite(idOrUrl) {
  if (isFavorite(idOrUrl)) {
    appState.favorites = appState.favorites.filter((u) => u !== idOrUrl);
  } else {
    appState.favorites.push(idOrUrl);
  }
  await platformApi.saveState(appState);
  rebuildGroups();
  renderCatalogList();
}

function renderEpisodesForSeason(seasonKey, seriesName) {
  if (!episodesListEl) return;
  episodesListEl.innerHTML = "";
  const filtered = currentSeriesEpisodes.filter((ep) => String(ep.season) === String(seasonKey));

  for (const ep of filtered) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.tabIndex = 0;
    btn.className = ep.url === activeEpisodeUrl ? "ep-btn active" : "ep-btn";
    btn.textContent = `T${ep.season}E${ep.episodeNum || "?"} - ${ep.title}`;
    btn.title = btn.textContent;
    btn.addEventListener("click", () => {
      activeEpisodeUrl = ep.url;
      renderEpisodesForSeason(seasonKey, seriesName);
      playStream(ep.url, engineSelectEl ? engineSelectEl.value : "auto", `${seriesName} (${btn.textContent})`);
    });
    episodesListEl.appendChild(btn);
  }
}

async function openSeriesDetails(seriesItem) {
  try {
    activeItemUrl = seriesItem.url;
    renderCatalogList();
    setStatus(`Cargando episodios de "${seriesItem.name}"...`, "warn");

    const res = await platformApi.loadSeriesInfo({
      host: xtreamHostEl.value.trim(),
      username: xtreamUserEl.value.trim(),
      password: xtreamPassEl.value.trim(),
      seriesId: seriesItem.seriesId
    });

    if (!res.ok) {
      throw new Error(res.error || "No se pudo obtener información de la serie.");
    }

    currentSeriesEpisodes = res.episodes || [];
    if (seriesDetailCardEl) seriesDetailCardEl.style.display = "block";
    if (seriesTitleLabelEl) seriesTitleLabelEl.textContent = seriesItem.name;
    if (seriesPlotLabelEl) seriesPlotLabelEl.textContent = res.info?.plot || seriesItem.plot || "";

    const seasons = Array.from(new Set(currentSeriesEpisodes.map((e) => String(e.season)))).sort(
      (a, b) => Number(a) - Number(b)
    );

    if (seasonSelectEl) {
      seasonSelectEl.innerHTML = "";
      for (const s of seasons) {
        const opt = document.createElement("option");
        opt.value = s;
        opt.textContent = `Temporada ${s}`;
        seasonSelectEl.appendChild(opt);
      }

      if (seasons.length > 0) {
        seasonSelectEl.value = seasons[0];
        renderEpisodesForSeason(seasons[0], seriesItem.name);
        setStatus(`Serie "${seriesItem.name}" cargada (${currentSeriesEpisodes.length} episodios).`, "ok");
        episodesListEl?.querySelector(".ep-btn")?.focus();
      } else if (episodesListEl) {
        episodesListEl.innerHTML = `<span style="color:var(--muted); font-size:12px;">Sin episodios disponibles.</span>`;
      }
    }
  } catch (err) {
    log(`Error cargando serie: ${err.message}`, "error");
    setStatus(`Error: ${err.message}`, "err");
  }
}

function selectCatalogItem(item) {
  if (!item) return;
  if (item.type === "series") {
    openSeriesDetails(item);
  } else {
    if (seriesDetailCardEl) seriesDetailCardEl.style.display = "none";
    playStream(item.url, engineSelectEl ? engineSelectEl.value : "auto", item.name);
  }
}

function renderCatalogList(focusFirst = false) {
  if (!channelListEl) return;
  const items = getCurrentItems();
  const q = searchInputEl ? searchInputEl.value.trim().toLowerCase() : "";
  const group = groupSelectEl ? groupSelectEl.value : "__ALL__";
  const focusedUrl = document.activeElement?.dataset?.itemUrl || "";

  const list = items.filter((item) => {
    const favKey = item.url || item.id;
    if (group === "__FAV__" && !isFavorite(favKey)) return false;
    if (group !== "__ALL__" && group !== "__FAV__" && item.group !== group) return false;
    if (q && !item.name.toLowerCase().includes(q) && !item.group.toLowerCase().includes(q)) return false;
    return true;
  });

  if (channelCountBadgeEl) {
    channelCountBadgeEl.textContent = `${list.length} / ${items.length} elementos`;
  }
  channelListEl.innerHTML = "";

  if (loadingSections[activeSection]) {
    const loadingDiv = document.createElement("div");
    loadingDiv.style.color = "var(--accent)";
    loadingDiv.style.fontSize = "13px";
    loadingDiv.style.padding = "12px";
    loadingDiv.textContent = `Descargando catálogo de ${activeSection.toUpperCase()}... Espera unos segundos.`;
    channelListEl.appendChild(loadingDiv);
    return;
  }

  if (!list.length) {
    const empty = document.createElement("div");
    empty.style.color = lastErrorBySection[activeSection] ? "var(--err)" : "var(--muted)";
    empty.style.fontSize = "12px";
    empty.style.padding = "10px";
    empty.textContent = lastErrorBySection[activeSection]
      ? `Error en ${activeSection.toUpperCase()}: ${lastErrorBySection[activeSection]}`
      : "No hay elementos en esta sección. Abre Configuración, verifica tus datos y pulsa Cargar.";
    channelListEl.appendChild(empty);
    return;
  }

  let buttonToFocus = null;
  const fragment = document.createDocumentFragment();
  const maxVisible = 600;
  const slicedList = list.slice(0, maxVisible);

  for (const item of slicedList) {
    const row = document.createElement("div");
    row.className = "channel-row";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.tabIndex = 0;
    btn.dataset.itemUrl = item.url;
    btn.className = item.url === activeItemUrl ? "channel-item active" : "channel-item";
    btn.title = `${item.name} (${item.group})`;

    const nameEl = document.createElement("span");
    nameEl.className = "channel-name";
    nameEl.textContent = item.name;

    const groupEl = document.createElement("span");
    groupEl.className = "channel-group";
    groupEl.textContent = item.group;

    btn.append(nameEl, groupEl);

    btn.addEventListener("click", () => selectCatalogItem(item));
    btn.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        selectCatalogItem(item);
      }
    });

    const favKey = item.url || item.id;
    const favBtn = document.createElement("button");
    favBtn.type = "button";
    favBtn.tabIndex = 0;
    favBtn.className = isFavorite(favKey) ? "fav-btn active" : "fav-btn";
    favBtn.textContent = isFavorite(favKey) ? "★" : "☆";
    favBtn.title = "Marcar favorito";
    favBtn.addEventListener("click", () => toggleFavorite(favKey));

    row.append(btn, favBtn);
    fragment.appendChild(row);

    if (focusFirst && !buttonToFocus) {
      buttonToFocus = btn;
    } else if (focusedUrl && item.url === focusedUrl) {
      buttonToFocus = btn;
    }
  }

  if (list.length > maxVisible) {
    const hint = document.createElement("div");
    hint.style.color = "var(--muted)";
    hint.style.fontSize = "11px";
    hint.style.padding = "8px";
    hint.textContent = `Mostrando primeros ${maxVisible} de ${list.length}. Usa el buscador o categoría para filtrar al instante.`;
    fragment.appendChild(hint);
  }

  channelListEl.appendChild(fragment);

  if (buttonToFocus) {
    buttonToFocus.focus();
  }
}

async function handleLoadSection(targetSectionParam = null) {
  const sectionToLoad = targetSectionParam || activeSection;
  if (loadingSections[sectionToLoad]) return;

  try {
    loadingSections[sectionToLoad] = true;
    lastErrorBySection[sectionToLoad] = "";
    if (sectionToLoad === activeSection) {
      renderCatalogList(false);
    }
    setStatus(`Cargando ${sectionToLoad.toUpperCase()}...`, "warn");
    const sourceMode = sourceModeEl ? sourceModeEl.value : "xtream";

    if (sourceMode === "xtream") {
      const payload = {
        host: xtreamHostEl.value.trim(),
        username: xtreamUserEl.value.trim(),
        password: xtreamPassEl.value.trim(),
        ext: xtreamExtEl.value
      };

      let res;
      if (sectionToLoad === "vod") {
        res = await platformApi.loadVod(payload);
      } else if (sectionToLoad === "series") {
        res = await platformApi.loadSeries(payload);
      } else {
        res = await platformApi.loadXtream(payload);
      }

      if (!res.ok) throw new Error(res.error || "Error consultando Xtream Codes.");
      catalogBySection[sectionToLoad] = res.items || [];
      appState.lastSource = { type: "xtream", ...payload };

      if (res.resolvedExt && xtreamExtEl.value !== res.resolvedExt) {
        xtreamExtEl.value = res.resolvedExt;
      }

      if (res.accountSummary) {
        const acc = res.accountSummary;
        const expText = acc.expDate ? new Date(acc.expDate * 1000).toLocaleDateString() : "Sin caducidad";
        log(`Cuenta Xtream (${acc.status}) | Conexiones: ${acc.activeCons}/${acc.maxConnections} | Caduca: ${expText}`);
      }
    } else {
      let rawText = "";
      if (m3uTextEl.value.trim()) {
        rawText = m3uTextEl.value;
        appState.lastSource = { type: "m3u-text", text: rawText };
      } else if (m3uUrlEl.value.trim()) {
        const res = await platformApi.loadM3U(m3uUrlEl.value.trim());
        if (!res.ok) throw new Error(res.error || `HTTP ${res.status}`);
        rawText = res.text;
        appState.lastSource = { type: "m3u-url", url: m3uUrlEl.value.trim() };
      } else {
        throw new Error("Introduce una URL M3U/M3U8, pega contenido #EXTM3U o usa Xtream Codes.");
      }

      const { live, vod } = parseM3UContent(rawText);
      if (live.length === 0 && vod.length === 0) {
        const extracted = appState.lastSource?.url
          ? platformApi.extractXtreamFromM3uUrl(appState.lastSource.url)
          : null;
        if (extracted) {
          log("Detectado enlace Xtream en URL M3U; cargando vía API Xtream...", "warn");
          const xtRes = await platformApi.loadXtream(extracted);
          if (xtRes.ok && Array.isArray(xtRes.items) && xtRes.items.length > 0) {
            catalogBySection.live = xtRes.items;
            catalogBySection.vod = [];
            catalogBySection.series = [];
          } else {
            throw new Error("La lista M3U no contiene canales #EXTINF válidos.");
          }
        } else {
          throw new Error("La lista M3U descargada está vacía o no contiene canales #EXTINF válidos.");
        }
      } else {
        catalogBySection.live = live;
        catalogBySection.vod = vod;
        catalogBySection.series = [];
      }
    }

    await platformApi.saveState(appState);

    sourceConfigPanelEl?.classList.add("collapsed");
    hubTileButtons.forEach((b) => {
      b.classList.toggle("active", b.dataset.section === activeSection);
    });
  } catch (err) {
    lastErrorBySection[sectionToLoad] = err.message;
    log(`Error cargando sección [${sectionToLoad}]: ${err.message}`, "error");
    setStatus(`Error en ${sectionToLoad.toUpperCase()}: ${err.message}`, "err");
  } finally {
    loadingSections[sectionToLoad] = false;
    if (sectionToLoad === activeSection) {
      rebuildGroups();
      renderCatalogList(true);
      const count = getCurrentItems().length;
      if (count > 0) {
        log(`Sección [${sectionToLoad}] cargada con ${count} elementos.`);
        setStatus(`Cargados ${count} elementos en ${sectionToLoad.toUpperCase()}.`, "ok");
      }
    }
  }
}

hubTileButtons.forEach((btn) => {
  btn.addEventListener("click", async () => {
    const targetSection = btn.dataset.section;

    if (targetSection === "config") {
      const willOpen = sourceConfigPanelEl.classList.contains("collapsed");
      sourceConfigPanelEl.classList.toggle("collapsed");
      btn.classList.toggle("active", willOpen);
      if (willOpen) {
        diagnosticsSectionEl?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        sourceModeEl?.focus();
        setStatus("Panel de Configuración abierto. Introduce tu lista o cuenta Xtream y pulsa Cargar.");
      }
      return;
    }

    hubTileButtons.forEach((b) => {
      if (b.dataset.section !== "config") b.classList.remove("active");
    });
    btn.classList.add("active");
    activeSection = targetSection;

    if (activeSection !== "series" && seriesDetailCardEl) {
      seriesDetailCardEl.style.display = "none";
    }
    rebuildGroups();
    renderCatalogList(true);

    const hasXtreamCreds =
      sourceModeEl?.value === "xtream" &&
      xtreamHostEl?.value.trim() &&
      xtreamUserEl?.value.trim() &&
      xtreamPassEl?.value.trim();

    const hasM3uSource =
      sourceModeEl?.value === "m3u" &&
      (m3uUrlEl?.value.trim() || m3uTextEl?.value.trim());

    if ((hasXtreamCreds || hasM3uSource) && getCurrentItems().length === 0 && !loadingSections[activeSection]) {
      await handleLoadSection(activeSection);
    }
  });
});

if (seasonSelectEl) {
  seasonSelectEl.addEventListener("change", () => {
    renderEpisodesForSeason(seasonSelectEl.value, seriesTitleLabelEl ? seriesTitleLabelEl.textContent : "");
  });
}

if (sourceModeEl) {
  sourceModeEl.addEventListener("change", () => {
    const isXtream = sourceModeEl.value === "xtream";
    if (m3uPanelEl) m3uPanelEl.style.display = isXtream ? "none" : "grid";
    if (xtreamPanelEl) xtreamPanelEl.style.display = isXtream ? "grid" : "none";
  });
}

if (loadBtnEl) loadBtnEl.addEventListener("click", () => handleLoadSection(activeSection));
if (searchInputEl) searchInputEl.addEventListener("input", () => renderCatalogList(false));
if (groupSelectEl) groupSelectEl.addEventListener("change", () => renderCatalogList(true));
if (clearFavFilterBtnEl) {
  clearFavFilterBtnEl.addEventListener("click", () => {
    if (searchInputEl) searchInputEl.value = "";
    if (groupSelectEl) groupSelectEl.value = "__ALL__";
    renderCatalogList(true);
  });
}

if (playDirectBtnEl) playDirectBtnEl.addEventListener("click", () => playStream(directUrlInputEl.value, engineSelectEl.value));
if (stopBtnEl) stopBtnEl.addEventListener("click", () => stopPlayer(true));

if (openExternalBtnEl) {
  openExternalBtnEl.addEventListener("click", () => {
    const target = directUrlInputEl?.value.trim() || currentOriginalUrl;
    if (target) {
      triggerFinalDevicePlayerFallback(target, currentChannelName, "Apertura manual VLC");
    }
  });
}

if (muteBtnEl && videoEl) {
  muteBtnEl.addEventListener("click", () => {
    videoEl.muted = !videoEl.muted;
    setStatus(videoEl.muted ? "Audio silenciado." : "Audio activado.");
  });
}

if (clearLogBtnEl && logBoxEl) {
  clearLogBtnEl.addEventListener("click", () => {
    logBoxEl.textContent = "";
  });
}

if (fullscreenBtnEl && videoEl) {
  fullscreenBtnEl.addEventListener("click", () => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch(() => {});
    } else {
      videoEl.requestFullscreen().catch(() => {});
    }
    setTimeout(() => {
      if (window.Capacitor?.Plugins?.IptvNativePlayer?.updateBounds) {
        window.Capacitor.Plugins.IptvNativePlayer.updateBounds(getVideoBoxNativeBounds()).catch(() => {});
      }
    }, 250);
  });
}

window.addEventListener("resize", () => {
  if (window.Capacitor?.Plugins?.IptvNativePlayer?.updateBounds) {
    window.Capacitor.Plugins.IptvNativePlayer.updateBounds(getVideoBoxNativeBounds()).catch(() => {});
  }
});

if (videoEl) {
  videoEl.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {});
      } else {
        videoEl.requestFullscreen().catch(() => {});
      }
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      const activeBtn =
        channelListEl?.querySelector(".channel-item.active") ||
        channelListEl?.querySelector(".channel-item");
      activeBtn?.focus();
    }
  });

  videoEl.addEventListener("error", async () => {
    if (isStopping || !videoEl.error) return;
    const code = videoEl.error.code;
    const detail = `MEDIA_ERR_${code}`;
    log(`<video> error: ${detail} ${videoEl.error.message || ""}`, "error");

    if ((code === 3 || code === 4) && !usedFfmpegFallback && ffmpegAvailable && currentOriginalUrl) {
      const ok = await startFfmpegPlayback(currentOriginalUrl, currentChannelName, "full");
      if (ok) return;
    }

    if (code === 4 && currentOriginalUrl) {
      const cleanPath = currentOriginalUrl.split("?")[0].toLowerCase();
      if (!videoEl.dataset.triedHls && cleanPath.endsWith(".m3u8")) {
        videoEl.dataset.triedHls = "1";
        log("Nativo devolvió MEDIA_ERR_4 en .m3u8; probando hls.js...", "warn");
        await playStream(currentOriginalUrl, "hls", currentChannelName, { triedHls: true, triedNativeFallback: true });
        return;
      }
      if (!videoEl.dataset.triedMpegts && (activeSection === "live" || cleanPath.endsWith(".ts") || cleanPath.endsWith(".flv"))) {
        videoEl.dataset.triedMpegts = "1";
        log("Nativo devolvió MEDIA_ERR_4 en directo; probando mpegts.js...", "warn");
        await playStream(currentOriginalUrl, "mpegts", currentChannelName, { triedMpegts: true, triedNativeFallback: true });
        return;
      }
    }

    if ((code === 3 || code === 4) && currentOriginalUrl) {
      await stopPlayer(true, true);
      await triggerFinalDevicePlayerFallback(currentOriginalUrl, currentChannelName, detail);
      return;
    }

    setStatus(`Error de <video>: ${detail}`, "err");
  });

  videoEl.addEventListener("loadeddata", async () => {
    if (isStopping || !currentOriginalUrl) return;
    const hasAudioTrack =
      (typeof videoEl.mozHasAudio === "boolean" && videoEl.mozHasAudio) ||
      Boolean(videoEl.webkitAudioDecodedByteCount > 0) ||
      Boolean(videoEl.audioTracks && videoEl.audioTracks.length > 0);

    setTimeout(async () => {
      if (isStopping || videoEl.paused || !currentOriginalUrl) return;
      const stillNoAudio =
        typeof videoEl.webkitAudioDecodedByteCount === "number" &&
        videoEl.webkitAudioDecodedByteCount === 0 &&
        videoEl.currentTime > 1.5;

      if (!hasAudioTrack && stillNoAudio) {
        log("Vídeo reproduciéndose sin pista de audio decodificable (posible AC-3/EAC-3/DTS).", "warn");
        if (!usedFfmpegFallback && ffmpegAvailable) {
          await startFfmpegPlayback(currentOriginalUrl, currentChannelName, "audio");
        } else if (!window.iptvBridge) {
          await stopPlayer(true, true);
          await triggerFinalDevicePlayerFallback(currentOriginalUrl, currentChannelName, "Audio Dolby/AC-3 sin sonido");
        }
      }
    }, 1800);
  });
}

if (channelListEl) {
  channelListEl.addEventListener("keydown", (e) => {
    const buttons = Array.from(channelListEl.querySelectorAll(".channel-item"));
    const idx = buttons.indexOf(document.activeElement);

    if (e.key === "ArrowDown") {
      e.preventDefault();
      const nextIdx = idx === -1 ? 0 : Math.min(buttons.length - 1, idx + 1);
      buttons[nextIdx]?.focus();
      buttons[nextIdx]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (idx <= 0) {
        groupSelectEl?.focus();
      } else {
        buttons[idx - 1]?.focus();
        buttons[idx - 1]?.scrollIntoView({ block: "nearest" });
      }
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      const rowFav = document.activeElement?.parentElement?.querySelector(".fav-btn");
      if (rowFav) {
        rowFav.focus();
      } else {
        videoEl?.focus();
      }
    }
  });
}

(async function init() {
  await renderBadges();
  renderCodecs();

  const saved = await platformApi.getState();
  appState = { ...appState, ...saved };
  const last = appState.lastSource;
  if (last?.type === "xtream") {
    if (sourceModeEl) sourceModeEl.value = "xtream";
    if (m3uPanelEl) m3uPanelEl.style.display = "none";
    if (xtreamPanelEl) xtreamPanelEl.style.display = "grid";
    if (xtreamHostEl) xtreamHostEl.value = last.host || "";
    if (xtreamUserEl) xtreamUserEl.value = last.username || "";
    if (xtreamPassEl) xtreamPassEl.value = last.password || "";
    if (xtreamExtEl) xtreamExtEl.value = last.ext || "ts";
  } else if (last?.type === "m3u-url") {
    if (sourceModeEl) sourceModeEl.value = "m3u";
    if (m3uPanelEl) m3uPanelEl.style.display = "grid";
    if (xtreamPanelEl) xtreamPanelEl.style.display = "none";
    if (m3uUrlEl) m3uUrlEl.value = last.url || "";
  } else if (last?.type === "m3u-text") {
    if (sourceModeEl) sourceModeEl.value = "m3u";
    if (m3uPanelEl) m3uPanelEl.style.display = "grid";
    if (xtreamPanelEl) xtreamPanelEl.style.display = "none";
    if (m3uTextEl) m3uTextEl.value = last.text || "";
  }

  if (last) {
    sourceConfigPanelEl?.classList.add("collapsed");
  } else {
    document.getElementById("configTileBtn")?.classList.add("active");
  }

  rebuildGroups();
  renderCatalogList(false);
  loadBtnEl?.focus();
  log("IPTV Pro Smart TV, PC & Mobile inicializado.");

  if (last) {
    await handleLoadSection("live");
  }
})();