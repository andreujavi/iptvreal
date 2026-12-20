const { app, BrowserWindow, ipcMain, shell } = require("electron");
const fs = require("fs");
const path = require("path");
const http = require("http");
const https = require("https");
const { spawn } = require("child_process");

const STATE_FILE = path.join(app.getPath("userData"), "iptv-desktop-state.json");

let bridgeServer = null;
let bridgePort = 0;
let currentFfmpeg = null;
let isQuitting = false;

function resolveFfmpegPath() {
  const localCandidates = [
    path.join(__dirname, "bin", "ffmpeg.exe"),
    path.join(__dirname, "ffmpeg.exe"),
    path.join(process.resourcesPath || "", "bin", "ffmpeg.exe"),
    path.join(process.resourcesPath || "", "ffmpeg.exe")
  ];
  for (const candidate of localCandidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return "ffmpeg";
}

function resolveVlcPath() {
  const candidates = [
    path.join(process.env["PROGRAMFILES"] || "C:\\Program Files", "VideoLAN", "VLC", "vlc.exe"),
    path.join(process.env["PROGRAMFILES(X86)"] || "C:\\Program Files (x86)", "VideoLAN", "VLC", "vlc.exe")
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return null;
}

function killCurrentFfmpeg() {
  if (currentFfmpeg) {
    try {
      currentFfmpeg.kill("SIGKILL");
    } catch (_) {}
    currentFfmpeg = null;
  }
}

function readAppState() {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
      return {
        lastSource: parsed.lastSource || null,
        favorites: Array.isArray(parsed.favorites) ? parsed.favorites : [],
        recent: Array.isArray(parsed.recent) ? parsed.recent : []
      };
    }
  } catch (err) {
    console.error("Error leyendo estado local:", err);
  }
  return { lastSource: null, favorites: [], recent: [] };
}

function writeAppState(nextState) {
  try {
    const clean = {
      lastSource: nextState.lastSource || null,
      favorites: Array.isArray(nextState.favorites) ? nextState.favorites : [],
      recent: Array.isArray(nextState.recent) ? nextState.recent.slice(0, 30) : []
    };
    fs.writeFileSync(STATE_FILE, JSON.stringify(clean, null, 2), "utf8");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function normalizeHttpUrl(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

function fetchText(targetUrl, timeoutMs = 25000, redirectsLeft = 5) {
  return new Promise((resolve, reject) => {
    let parsedUrl;
    try {
      parsedUrl = new URL(targetUrl);
    } catch {
      return reject(new Error(`URL inválida: ${targetUrl}`));
    }

    const client = parsedUrl.protocol === "https:" ? https : http;

    const req = client.get(
      parsedUrl,
      {
        family: 4,
        timeout: timeoutMs,
        rejectUnauthorized: false,
        headers: {
          "User-Agent": "VLC/3.0.20 LibVLC/3.0.20",
          "Accept": "*/*",
          "Connection": "close"
        }
      },
      (res) => {
        const status = res.statusCode || 0;

        if ([301, 302, 303, 307, 308].includes(status) && res.headers.location) {
          res.resume();
          if (redirectsLeft <= 0) {
            return reject(new Error("Demasiadas redirecciones HTTP."));
          }
          const nextUrl = new URL(res.headers.location, parsedUrl).toString();
          return resolve(fetchText(nextUrl, timeoutMs, redirectsLeft - 1));
        }

        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          resolve({
            ok: status >= 200 && status < 300,
            status,
            statusText: res.statusMessage || "",
            text
          });
        });
      }
    );

    req.on("timeout", () => {
      req.destroy();
      reject(
        new Error(
          `Tiempo de espera agotado (${timeoutMs / 1000}s) conectando a ${parsedUrl.host}.`
        )
      );
    });

    req.on("error", (err) => {
      reject(new Error(`${err.code || "NET_ERROR"}: ${err.message}`));
    });
  });
}

function pipeRawUpstream(targetUrl, clientRes, clientReq, redirectsLeft = 5) {
  let parsedUrl;
  try {
    parsedUrl = new URL(targetUrl);
  } catch {
    if (!clientRes.writableEnded) {
      clientRes.writeHead(400);
      clientRes.end("URL invalida");
    }
    return;
  }

  const client = parsedUrl.protocol === "https:" ? https : http;
  const upstreamReq = client.get(
    parsedUrl,
    {
      family: 4,
      rejectUnauthorized: false,
      headers: {
        "User-Agent": "VLC/3.0.20 LibVLC/3.0.20",
        "Accept": "*/*",
        "Connection": "keep-alive"
      }
    },
    (upstreamRes) => {
      const status = upstreamRes.statusCode || 0;
      if ([301, 302, 303, 307, 308].includes(status) && upstreamRes.headers.location) {
        upstreamRes.resume();
        if (redirectsLeft <= 0) {
          if (!clientRes.writableEnded) {
            clientRes.writeHead(502);
            clientRes.end("Too many redirects");
          }
          return;
        }
        const nextUrl = new URL(upstreamRes.headers.location, parsedUrl).toString();
        return pipeRawUpstream(nextUrl, clientRes, clientReq, redirectsLeft - 1);
      }

      if (status < 200 || status >= 300) {
        upstreamRes.resume();
        if (!clientRes.writableEnded) {
          clientRes.writeHead(status || 502);
          clientRes.end(`Upstream HTTP ${status}`);
        }
        return;
      }

      if (!clientRes.headersSent) {
        clientRes.writeHead(200, {
          "Content-Type": upstreamRes.headers["content-type"] || "video/mp2t",
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "no-cache, no-store"
        });
      }

      upstreamRes.pipe(clientRes);
      upstreamRes.on("error", () => {
        if (!clientRes.writableEnded) clientRes.end();
      });
    }
  );

  upstreamReq.on("error", () => {
    if (!clientRes.writableEnded) {
      clientRes.writeHead(502);
      clientRes.end("Upstream connection error");
    }
  });

  clientReq.on("close", () => {
    try {
      upstreamReq.destroy();
    } catch (_) {}
  });
}

async function resolveXtreamSession(host, username, password, preferredExt = "ts") {
  const cleanHost = normalizeHttpUrl(host).replace(/\/+$/, "");
  const authUrl = new URL("/player_api.php", cleanHost);
  authUrl.searchParams.set("username", username);
  authUrl.searchParams.set("password", password);

  const authRes = await fetchText(authUrl.toString());
  if (!authRes.ok) {
    throw new Error(`Servidor Xtream devolvió HTTP ${authRes.status} al autenticar.`);
  }

  let payload;
  try {
    payload = JSON.parse(authRes.text);
  } catch {
    throw new Error("La respuesta de autenticación Xtream no es un JSON válido.");
  }

  const userInfo = payload?.user_info || {};
  const serverInfo = payload?.server_info || {};

  if (Number(userInfo.auth) === 0) {
    throw new Error("Credenciales Xtream rechazadas (auth=0).");
  }

  if (userInfo.status && String(userInfo.status).toLowerCase() !== "active") {
    throw new Error(`La cuenta Xtream no está activa (estado: ${userInfo.status}).`);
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
}

function ensureBridgeServer() {
  return new Promise((resolve, reject) => {
    if (bridgeServer && bridgePort) {
      return resolve(`http://127.0.0.1:${bridgePort}`);
    }

    const ffmpegBin = resolveFfmpegPath();

    bridgeServer = http.createServer((req, res) => {
      const parsed = new URL(req.url, "http://127.0.0.1");

      if (parsed.pathname === "/proxy.ts") {
        const targetUrl = parsed.searchParams.get("url");
        if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
          res.writeHead(400);
          res.end("URL invalida");
          return;
        }
        return pipeRawUpstream(targetUrl, res, req);
      }

      if (parsed.pathname !== "/stream.ts") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }

      const targetUrl = parsed.searchParams.get("url");
      const mode = parsed.searchParams.get("mode") || "full";

      if (!targetUrl || !/^https?:\/\//i.test(targetUrl)) {
        res.writeHead(400);
        res.end("URL invalida");
        return;
      }

      killCurrentFfmpeg();

      res.writeHead(200, {
        "Content-Type": "video/mp2t",
        "Access-Control-Allow-Origin": "*",
        "Cache-Control": "no-cache, no-store",
        "Connection": "keep-alive"
      });

      const videoArgs =
        mode === "audio"
          ? ["-c:v", "copy"]
          : [
              "-c:v", "libx264",
              "-preset", "veryfast",
              "-tune", "zerolatency",
              "-pix_fmt", "yuv420p",
              "-b:v", "3500k"
            ];

      const args = [
        "-hide_banner",
        "-loglevel", "error",
        "-protocol_whitelist", "file,http,https,tcp,tls,crypto,hls,applehttp,data",
        "-user_agent", "VLC/3.0.20 LibVLC/3.0.20",
        "-reconnect", "1",
        "-reconnect_streamed", "1",
        "-reconnect_on_network_error", "1",
        "-reconnect_on_http_error", "4xx,5xx",
        "-reconnect_delay_max", "2",
        "-probesize", "1500000",
        "-analyzeduration", "1500000",
        "-fflags", "+genpts+discardcorrupt+igndts",
        "-err_detect", "ignore_err",
        "-hwaccel", "auto",
        "-i", targetUrl,
        "-map", "0:v:0?",
        "-map", "0:a:0?",
        "-sn",
        "-dn",
        ...videoArgs,
        "-c:a", "aac",
        "-ar", "48000",
        "-b:a", "192k",
        "-ac", "2",
        "-af", "aresample=async=1:min_hard_comp=0.100000:first_pts=0",
        "-f", "mpegts",
        "-mpegts_copyts", "1",
        "pipe:1"
      ];

      const ff = spawn(ffmpegBin, args, { windowsHide: true });
      currentFfmpeg = ff;

      ff.stdout.pipe(res);

      ff.on("error", () => {
        if (!res.writableEnded) res.end();
      });

      ff.on("close", () => {
        if (currentFfmpeg === ff) currentFfmpeg = null;
        if (!res.writableEnded) res.end();
      });

      req.on("close", () => {
        if (currentFfmpeg === ff) {
          killCurrentFfmpeg();
        }
      });
    });

    bridgeServer.listen(0, "127.0.0.1", () => {
      bridgePort = bridgeServer.address().port;
      resolve(`http://127.0.0.1:${bridgePort}`);
    });

    bridgeServer.on("error", reject);
  });
}

function createMainWindow() {
  const win = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 980,
    minHeight: 640,
    backgroundColor: "#0b0f17",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.js")
    }
  });

  const wwwIndex = path.join(__dirname, "www", "index.html");
  const rootIndex = path.join(__dirname, "index.html");
  win.loadFile(fs.existsSync(wwwIndex) ? wwwIndex : rootIndex);
}

ipcMain.handle("app:getState", () => readAppState());
ipcMain.handle("app:saveState", (_event, state) => writeAppState(state));

ipcMain.handle("playlist:loadM3U", async (_event, rawUrl) => {
  try {
    const url = normalizeHttpUrl(rawUrl);
    if (!url) return { ok: false, error: "URL M3U/M3U8 vacia." };
    const result = await fetchText(url);
    return { ...result, url };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle("playlist:loadXtream", async (_event, { host, username, password, ext = "ts" }) => {
  try {
    if (!host || !username || !password) {
      return { ok: false, error: "Faltan datos de conexion Xtream." };
    }

    const session = await resolveXtreamSession(host, username, password, ext);
    const cleanHost = session.baseUrl;

    const catsUrl = new URL("/player_api.php", cleanHost);
    catsUrl.searchParams.set("username", username);
    catsUrl.searchParams.set("password", password);
    catsUrl.searchParams.set("action", "get_live_categories");

    const streamsUrl = new URL("/player_api.php", cleanHost);
    streamsUrl.searchParams.set("username", username);
    streamsUrl.searchParams.set("password", password);
    streamsUrl.searchParams.set("action", "get_live_streams");

    const [catsRes, streamsRes] = await Promise.all([
      fetchText(catsUrl.toString()),
      fetchText(streamsUrl.toString())
    ]);

    if (!streamsRes.ok) {
      return { ok: false, error: `Error HTTP ${streamsRes.status} en get_live_streams` };
    }

    const categoriesData = catsRes.ok ? JSON.parse(catsRes.text || "[]") : [];
    const streamsData = JSON.parse(streamsRes.text);
    const rows = Array.isArray(streamsData)
      ? streamsData
      : streamsData && typeof streamsData === "object"
        ? Object.values(streamsData)
        : [];

    const categoryMap = new Map();
    if (Array.isArray(categoriesData)) {
      for (const cat of categoriesData) {
        if (cat && cat.category_id != null) {
          categoryMap.set(String(cat.category_id), cat.category_name || `Categoria ${cat.category_id}`);
        }
      }
    }

    const safeExt = session.resolvedExt;
    const channels = rows
      .filter((item) => item && item.stream_id != null)
      .map((item) => ({
        id: `xtream_${item.stream_id}`,
        type: "live",
        name: item.name || `Canal ${item.stream_id}`,
        group: categoryMap.get(String(item.category_id)) || "General",
        logo: item.stream_icon || "",
        url: `${cleanHost}/live/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${item.stream_id}.${safeExt}`
      }));

    return {
      ok: true,
      items: channels,
      accountSummary: session.accountSummary,
      resolvedExt: safeExt
    };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle("playlist:loadVod", async (_event, { host, username, password }) => {
  try {
    if (!host || !username || !password) {
      return { ok: false, error: "Faltan datos de conexion Xtream." };
    }

    const session = await resolveXtreamSession(host, username, password, "ts");
    const cleanHost = session.baseUrl;

    const catsUrl = new URL("/player_api.php", cleanHost);
    catsUrl.searchParams.set("username", username);
    catsUrl.searchParams.set("password", password);
    catsUrl.searchParams.set("action", "get_vod_categories");

    const vodUrl = new URL("/player_api.php", cleanHost);
    vodUrl.searchParams.set("username", username);
    vodUrl.searchParams.set("password", password);
    vodUrl.searchParams.set("action", "get_vod_streams");

    const [catsRes, vodRes] = await Promise.all([
      fetchText(catsUrl.toString()),
      fetchText(vodUrl.toString())
    ]);

    if (!vodRes.ok) {
      return { ok: false, error: `Error HTTP ${vodRes.status} en get_vod_streams` };
    }

    const catsData = catsRes.ok ? JSON.parse(catsRes.text || "[]") : [];
    const vodData = JSON.parse(vodRes.text);
    const rows = Array.isArray(vodData)
      ? vodData
      : vodData && typeof vodData === "object"
        ? Object.values(vodData)
        : [];

    const catMap = new Map();
    if (Array.isArray(catsData)) {
      for (const c of catsData) {
        if (c && c.category_id != null) {
          catMap.set(String(c.category_id), c.category_name || `VOD ${c.category_id}`);
        }
      }
    }

    const movies = rows
      .filter((m) => m && m.stream_id != null)
      .map((m) => {
        const ext = String(m.container_extension || "mp4").replace(/^\.+/, "");
        return {
          id: `vod_${m.stream_id}`,
          type: "vod",
          name: m.name || `Pelicula ${m.stream_id}`,
          group: catMap.get(String(m.category_id)) || "Peliculas",
          logo: m.stream_icon || "",
          rating: m.rating || "",
          url: `${cleanHost}/movie/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${m.stream_id}.${ext}`
        };
      });

    return {
      ok: true,
      items: movies,
      accountSummary: session.accountSummary
    };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle("playlist:loadSeries", async (_event, { host, username, password }) => {
  try {
    if (!host || !username || !password) {
      return { ok: false, error: "Faltan datos de conexion Xtream." };
    }

    const session = await resolveXtreamSession(host, username, password, "ts");
    const cleanHost = session.baseUrl;

    const catsUrl = new URL("/player_api.php", cleanHost);
    catsUrl.searchParams.set("username", username);
    catsUrl.searchParams.set("password", password);
    catsUrl.searchParams.set("action", "get_series_categories");

    const seriesUrl = new URL("/player_api.php", cleanHost);
    seriesUrl.searchParams.set("username", username);
    seriesUrl.searchParams.set("password", password);
    seriesUrl.searchParams.set("action", "get_series");

    const [catsRes, seriesRes] = await Promise.all([
      fetchText(catsUrl.toString()),
      fetchText(seriesUrl.toString())
    ]);

    if (!seriesRes.ok) {
      return { ok: false, error: `Error HTTP ${seriesRes.status} en get_series` };
    }

    const catsData = catsRes.ok ? JSON.parse(catsRes.text || "[]") : [];
    const seriesData = JSON.parse(seriesRes.text);
    const rows = Array.isArray(seriesData)
      ? seriesData
      : seriesData && typeof seriesData === "object"
        ? Object.values(seriesData)
        : [];

    const catMap = new Map();
    if (Array.isArray(catsData)) {
      for (const c of catsData) {
        if (c && c.category_id != null) {
          catMap.set(String(c.category_id), c.category_name || `Serie ${c.category_id}`);
        }
      }
    }

    const series = rows
      .filter((s) => s && s.series_id != null)
      .map((s) => ({
        id: `series_${s.series_id}`,
        type: "series",
        seriesId: s.series_id,
        name: s.name || `Serie ${s.series_id}`,
        group: catMap.get(String(s.category_id)) || "Series",
        logo: s.cover || "",
        plot: s.plot || "",
        url: `series://${s.series_id}`
      }));

    return {
      ok: true,
      items: series,
      accountSummary: session.accountSummary
    };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle("playlist:loadSeriesInfo", async (_event, { host, username, password, seriesId }) => {
  try {
    const session = await resolveXtreamSession(host, username, password, "ts");
    const cleanHost = session.baseUrl;
    const infoUrl = new URL("/player_api.php", cleanHost);
    infoUrl.searchParams.set("username", username);
    infoUrl.searchParams.set("password", password);
    infoUrl.searchParams.set("action", "get_series_info");
    infoUrl.searchParams.set("series_id", String(seriesId));

    const res = await fetchText(infoUrl.toString());
    if (!res.ok) {
      return { ok: false, error: `Error HTTP ${res.status} en get_series_info` };
    }

    const data = JSON.parse(res.text);
    const episodes = [];
    const epMap = data?.episodes && typeof data.episodes === "object" ? data.episodes : {};

    for (const seasonKey of Object.keys(epMap)) {
      const list = Array.isArray(epMap[seasonKey]) ? epMap[seasonKey] : [];
      for (const ep of list) {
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

    return {
      ok: true,
      info: data?.info || {},
      episodes
    };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle("system:openExternal", async (_event, rawUrl) => {
  try {
    const url = normalizeHttpUrl(rawUrl);
    if (!/^https?:\/\//i.test(url)) {
      return { ok: false, error: "Solo se permiten enlaces HTTP/HTTPS externos." };
    }
    const vlcBin = resolveVlcPath();
    if (vlcBin) {
      const child = spawn(vlcBin, [url, "--network-caching=1500"], {
        detached: true,
        stdio: "ignore",
        windowsHide: false
      });
      child.unref();
      return { ok: true, player: "VLC" };
    }
    await shell.openExternal(url);
    return { ok: true, player: "default" };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle("system:checkFfmpeg", async () => {
  const ffmpegBin = resolveFfmpegPath();
  const vlcBin = resolveVlcPath();
  return new Promise((resolve) => {
    const proc = spawn(ffmpegBin, ["-version"], { windowsHide: true });
    proc.on("error", () => resolve({ available: false, path: ffmpegBin, vlcAvailable: Boolean(vlcBin) }));
    proc.on("close", (code) => resolve({ available: code === 0, path: ffmpegBin, vlcAvailable: Boolean(vlcBin) }));
  });
});

ipcMain.handle("transcode:getUrl", async (_event, payload) => {
  try {
    const rawUrl = typeof payload === "string" ? payload : payload?.url;
    const mode = typeof payload === "object" && payload?.mode ? payload.mode : "full";
    const url = normalizeHttpUrl(rawUrl);
    if (!url || !/^https?:\/\//i.test(url)) {
      return { ok: false, error: "URL de flujo invalida para transcodificar." };
    }
    const baseUrl = await ensureBridgeServer();
    const endpoint = mode === "proxy" ? "/proxy.ts" : "/stream.ts";
    return {
      ok: true,
      url: `${baseUrl}${endpoint}?url=${encodeURIComponent(url)}&mode=${encodeURIComponent(mode)}`
    };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle("transcode:stop", () => {
  killCurrentFfmpeg();
  return { ok: true };
});

app.whenReady().then(createMainWindow);

app.on("before-quit", () => {
  isQuitting = true;
  killCurrentFfmpeg();
});

app.on("window-all-closed", () => {
  killCurrentFfmpeg();
  if (process.platform !== "darwin" || isQuitting) {
    app.quit();
  }
});
```

```javascript:Renderer con recuperación definitiva ante Mpeg exception (PC y TV Box):renderer.js
const VIDEO_PROFILES = [
  { name: "H.264 Baseline", mime: 'video/mp4; codecs="avc1.42E01E"' },
  { name: "H.264 Main", mime: 'video/mp4; codecs="avc1.4D401F"' },
  { name: "H.264 High", mime: 'video/mp4; codecs="avc1.640028"' },
  { name: "HEVC / H.265 (hvc1)", mime: 'video/mp4; codecs="hvc1.1.6.L93.B0"' },
  { name: "HEVC / H.265 (hev1)", mime: 'video/mp4; codecs="hev1.1.6.L93.B0"' },
  { name: "AV1 Main", mime: 'video/mp4; codecs="av01.0.04M.08"' },
  { name: "VP8 (WebM)", mime: 'video/webm; codecs="vp8"' },
  { name: "VP9 (WebM)", mime: 'video/webm; codecs="vp9"' },
  { name: "MPEG-2 Video (TS)", mime: 'video/mp2t; codecs="mp2v"' },
  { name: "MPEG-TS Genérico", mime: "video/mp2t" },
  { name: "MP4 Genérico", mime: "video/mp4" },
  { name: "HLS Native", mime: "application/vnd.apple.mpegurl" }
];

const AUDIO_PROFILES = [
  { name: "AAC-LC (mp4a.40.2)", mime: 'audio/mp4; codecs="mp4a.40.2"' },
  { name: "HE-AAC (mp4a.40.5)", mime: 'audio/mp4; codecs="mp4a.40.5"' },
  { name: "MP3 (audio/mpeg)", mime: "audio/mpeg" },
  { name: "Opus (WebM)", mime: 'audio/webm; codecs="opus"' },
  { name: "Opus (OGG)", mime: 'audio/ogg; codecs="opus"' },
  { name: "Vorbis (OGG)", mime: 'audio/ogg; codecs="vorbis"' },
  { name: "FLAC", mime: "audio/flac" },
  { name: "WAV / PCM", mime: 'audio/wav; codecs="1"' },
  { name: "AC-3 (Dolby Digital)", mime: 'audio/mp4; codecs="ac-3"' },
  { name: "E-AC-3 (Dolby Digital+)", mime: 'audio/mp4; codecs="ec-3"' }
];

const videoEl = document.getElementById("videoEl");
const tabButtons = Array.from(document.querySelectorAll(".tab-btn"));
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

  async fetchRawText(url, timeoutMs = 20000, retriesLeft = 1) {
    const attemptFetch = async () => {
      if (window.Capacitor?.Plugins?.CapacitorHttp) {
        const res = await window.Capacitor.Plugins.CapacitorHttp.get({
          url,
          connectTimeout: timeoutMs,
          readTimeout: timeoutMs,
          headers: {
            "User-Agent": "VLC/3.0.20 LibVLC/3.0.20",
            "Accept": "*/*"
          }
        });
        const text = typeof res.data === "string" ? res.data : JSON.stringify(res.data);
        return { ok: res.status >= 200 && res.status < 300, status: res.status, text };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(url, { signal: controller.signal });
        const text = await res.text();
        return { ok: res.ok, status: res.status, text };
      } finally {
        clearTimeout(timer);
      }
    };

    const result = await attemptFetch();
    if ((result.status === 503 || result.status === 429) && retriesLeft > 0) {
      await new Promise((r) => setTimeout(r, 2000));
      return this.fetchRawText(url, timeoutMs, retriesLeft - 1);
    }
    return result;
  },

  async resolveWebXtreamSession(host, username, password, preferredExt = "ts") {
    const cleanHost = normalizeStreamUrl(host).replace(/\/+$/, "");
    const authUrl = `${cleanHost}/player_api.php?username=${encodeURIComponent(username)}&password=${encodeURIComponent(password)}`;
    const authRes = await this.fetchRawText(authUrl);

    if (!authRes.ok) {
      throw new Error(`Servidor Xtream devolvió HTTP ${authRes.status} al autenticar.`);
    }

    let payload;
    try {
      payload = JSON.parse(authRes.text);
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
      const data = JSON.parse(res.text);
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

      const cats = catsRes.ok ? JSON.parse(catsRes.text || "[]") : [];
      const parsedRows = JSON.parse(listRes.text || "[]");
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
  logBoxEl.textContent += line;
  logBoxEl.scrollTop = logBoxEl.scrollHeight;
}

function setStatus(text, cls = "") {
  statusLabelEl.textContent = text;
  statusLabelEl.className = cls;
}

function normalizeStreamUrl(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/^https?:\/\//i.test(s) || /^series:\/\//i.test(s)) return s;
  return `http://${s}`;
}

function evaluateCodec(mime) {
  const canPlay = videoEl.canPlayType(mime);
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
  return { text: "No soportado", cls: "err" };
}

function renderCodecs() {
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
  mseBadgeEl.textContent = `MSE: ${hasMse ? "OK" : "No"}`;
  mseBadgeEl.className = `badge ${hasMse ? "ok" : "err"}`;

  const hasMpegts = Boolean(window.mpegts && window.mpegts.getFeatureList().mseLivePlayback);
  mpegtsBadgeEl.textContent = `mpegts.js: ${hasMpegts ? "OK" : "No"}`;
  mpegtsBadgeEl.className = `badge ${hasMpegts ? "ok" : "warn"}`;

  const hasHls = Boolean(window.Hls && window.Hls.isSupported());
  hlsBadgeEl.textContent = `hls.js: ${hasHls ? "OK" : "No"}`;
  hlsBadgeEl.className = `badge ${hasHls ? "ok" : "warn"}`;

  if (window.iptvBridge?.checkFfmpeg) {
    const ff = await window.iptvBridge.checkFfmpeg();
    ffmpegAvailable = Boolean(ff.available);
    ffmpegBadgeEl.textContent = `ffmpeg: ${ffmpegAvailable ? "OK" : "No instalado"}`;
    ffmpegBadgeEl.className = `badge ${ffmpegAvailable ? "ok" : "warn"}`;
  } else {
    ffmpegBadgeEl.textContent = "Android TV / Web";
    ffmpegBadgeEl.className = "badge ok";
  }
}

async function stopPlayer(resetFallbackState = true, silentStatus = false) {
  isStopping = true;

  if (resetFallbackState) {
    usedFfmpegFallback = false;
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

  videoEl.pause();
  videoEl.removeAttribute("src");
  videoEl.load();

  if (!silentStatus) {
    setStatus("Reproducción detenida.");
  }
  queueMicrotask(() => {
    isStopping = false;
  });
}

function resolveEngine(url, mode) {
  if (mode !== "auto") return mode;
  let pathname = "";
  try {
    pathname = new URL(url).pathname.toLowerCase();
  } catch {
    pathname = url.split("?")[0].toLowerCase();
  }

  if (pathname.endsWith(".m3u8")) return "hls";
  if (pathname.endsWith(".ts") || pathname.endsWith(".m2ts") || pathname.endsWith(".flv")) return "mpegts";

  if ((pathname.endsWith(".mkv") || pathname.endsWith(".avi")) && ffmpegAvailable) {
    return "ffmpeg";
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

function launchAndroidExternalPlayer(url) {
  try {
    const clean = String(url || "").replace(/^https?:\/\//i, "");
    const scheme = /^https:\/\//i.test(url) ? "https" : "http";
    const intentUrl = `intent://${clean}#Intent;scheme=${scheme};type=video/*;end`;
    window.location.href = intentUrl;
  } catch (_) {
    window.open(url, "_blank");
  }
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
  if (transcodeMode !== "proxy") {
    usedFfmpegFallback = true;
  }
  const label =
    transcodeMode === "proxy"
      ? "Proxy directo sin CORS"
      : transcodeMode === "audio"
        ? "FFmpeg Audio-Fix (c:v copy + AAC)"
        : "FFmpeg Full (H.264 + AAC)";
  log(`Activando ${label} para: ${channelName || originalUrl}`, "warn");
  await playStream(res.url, "mpegts", channelName, {
    isTranscoded: true,
    isProxyOnly: transcodeMode === "proxy",
    originalUrl,
    transcodeLabel: label
  });
  return true;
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
  directUrlInputEl.value = activeItemUrl;
  renderCatalogList();

  videoEl.muted = false;
  if (videoEl.volume === 0) videoEl.volume = 1.0;

  const engine = resolveEngine(url, mode);

  if (engine === "ffmpeg" && !meta.isTranscoded) {
    if (!ffmpegAvailable) {
      log("FFmpeg no está disponible en este dispositivo.", "error");
      setStatus("FFmpeg no instalado. Prueba otro motor o 'Abrir externo'.", "err");
      return;
    }
    const ok = await startFfmpegPlayback(url, channelName, "full");
    if (!ok) await stopPlayer(true);
    return;
  }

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
    let playbackUrl = url;

    // En Electron, si es .ts directo, pasamos primero por /proxy.ts para evitar CORS y cabeceras bloqueadas
    if (window.iptvBridge?.getTranscodeUrl && !meta.isTranscoded && !meta.triedProxy) {
      const proxyRes = await window.iptvBridge.getTranscodeUrl({ url, mode: "proxy" });
      if (proxyRes?.ok && proxyRes.url) {
        playbackUrl = proxyRes.url;
        meta.triedProxy = true;
      }
    }

    let player;
    try {
      player = window.mpegts.createPlayer(
        {
          type: isFlv ? "flv" : "mpegts",
          isLive: activeSection === "live" || Boolean(meta.isTranscoded),
          url: playbackUrl
        },
        {
          enableStashBuffer: false,
          fixAudioTimestampGap: true,
          autoCleanupSourceBuffer: true,
          reuseRedirectedURL: true
        }
      );
    } catch (createErr) {
      log(`Excepción creando mpegts.js: ${createErr.message}`, "error");
      if (ffmpegAvailable && currentOriginalUrl && !usedFfmpegFallback) {
        await startFfmpegPlayback(currentOriginalUrl, currentChannelName, "full");
      }
      return;
    }

    player.attachMediaElement(videoEl);
    player.load();

    player.on(window.mpegts.Events.MEDIA_INFO, async (info) => {
      if (isStopping || (meta.isTranscoded && !meta.isProxyOnly)) return;
      const aCodec = String(info?.audioCodec || "").toLowerCase();
      log(`Pistas detectadas -> video: ${info?.videoCodec || "ninguno"}, audio: ${aCodec || "sin audio / no soportado"}`);

      const unsupportedAudio =
        !info?.hasAudio ||
        !aCodec ||
        /ac-3|ec-3|eac3|ac3|dts|mp2|truehd/i.test(aCodec);

      if (unsupportedAudio && !usedFfmpegFallback && ffmpegAvailable && currentOriginalUrl) {
        log(`Audio no soportado (${aCodec || "Dolby/AC3"}). Convirtiendo solo el audio a AAC...`, "warn");
        await startFfmpegPlayback(currentOriginalUrl, currentChannelName, "audio");
      }
    });

    player.on(window.mpegts.Events.ERROR, async (errorType, errorDetail, info) => {
      if (isStopping) return;
      log(`mpegts error -> type=${errorType}, detail=${errorDetail}, info=${JSON.stringify(info)}`, "error");

      // 1. En PC con FFmpeg: cualquier DemuxException / Mpeg exception / códec HEVC pasa a FFmpeg H.264+AAC
      if (!usedFfmpegFallback && ffmpegAvailable && currentOriginalUrl) {
        await startFfmpegPlayback(currentOriginalUrl, currentChannelName, "full");
        return;
      }

      // 2. Si el servidor devolvió una playlist HLS (.m3u8) bajo una URL .ts, cambiar a hls.js
      const hlsAlt = toHlsCandidateUrl(currentOriginalUrl);
      if (hlsAlt !== currentOriginalUrl && !meta.triedHlsAlt) {
        log("Probando variante HLS (.m3u8) tras fallo en mpegts.js...", "warn");
        await playStream(hlsAlt, "hls", currentChannelName, {
          ...meta,
          triedHlsAlt: true,
          originalUrl: currentOriginalUrl
        });
        return;
      }

      // 3. En Android TV / WebView: probar reproducción hardware nativa (<video>)
      if (!window.iptvBridge && currentOriginalUrl && !meta.triedNativeFallback) {
        log("Cambiando a reproductor hardware nativo de Android TV...", "warn");
        await playStream(currentOriginalUrl, "native", currentChannelName, {
          ...meta,
          triedNativeFallback: true,
          triedMpegts: true
        });
        return;
      }

      setStatus(`Error en mpegts.js: ${errorDetail || errorType}. Pulsa 'Abrir externo' para VLC/MX.`, "err");
      await stopPlayer(true, true);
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
        const audioCodec = data?.levels?.[0]?.audioCodec || "";
        if (/ac-3|ec-3|ac3|eac3/i.test(audioCodec) && !usedFfmpegFallback && ffmpegAvailable && currentOriginalUrl) {
          log(`HLS con audio Dolby (${audioCodec}). Activando conversión de audio AAC...`, "warn");
          startFfmpegPlayback(currentOriginalUrl, currentChannelName, "audio");
        }
      });

      hls.on(window.Hls.Events.ERROR, async (_ev, data) => {
        if (isStopping) return;
        log(`hls.js error -> type=${data.type}, details=${data.details}, fatal=${data.fatal}`, "error");
        if (data.fatal) {
          if (data.type === window.Hls.ErrorTypes.MEDIA_ERROR && !usedFfmpegFallback && ffmpegAvailable && currentOriginalUrl) {
            await startFfmpegPlayback(currentOriginalUrl, currentChannelName, "full");
            return;
          }
          if (!window.iptvBridge && currentOriginalUrl && !meta.triedNativeFallback) {
            log("Reintentando HLS nativo en Android TV / WebView...", "warn");
            await playStream(url, "native", currentChannelName, {
              ...meta,
              triedNativeFallback: true,
              triedHls: true
            });
            return;
          }
          setStatus(`Error fatal HLS: ${data.details}`, "err");
          await stopPlayer(true, true);
        }
      });

      activeHls = hls;
    } else if (videoEl.canPlayType("application/vnd.apple.mpegurl")) {
      videoEl.src = url;
    } else {
      log("HLS no soportado en este entorno.", "error");
      setStatus("HLS no soportado.", "err");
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
        const isMovie = /\/movie\//i.test(cleanPath) || /\.(mp4|mkv|avi|mov|m4v)$/i.test(cleanPath);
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
      playStream(ep.url, engineSelectEl.value, `${seriesName} (${btn.textContent})`);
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
    seriesDetailCardEl.style.display = "block";
    seriesTitleLabelEl.textContent = seriesItem.name;
    seriesPlotLabelEl.textContent = res.info?.plot || seriesItem.plot || "";

    const seasons = Array.from(new Set(currentSeriesEpisodes.map((e) => String(e.season)))).sort(
      (a, b) => Number(a) - Number(b)
    );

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
      episodesListEl.querySelector(".ep-btn")?.focus();
    } else {
      episodesListEl.innerHTML = `<span style="color:var(--muted); font-size:12px;">Sin episodios disponibles.</span>`;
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
    seriesDetailCardEl.style.display = "none";
    playStream(item.url, engineSelectEl.value, item.name);
  }
}

function renderCatalogList(focusFirst = false) {
  const items = getCurrentItems();
  const q = searchInputEl.value.trim().toLowerCase();
  const group = groupSelectEl.value;
  const focusedUrl = document.activeElement?.dataset?.itemUrl || "";

  const list = items.filter((item) => {
    const favKey = item.url || item.id;
    if (group === "__FAV__" && !isFavorite(favKey)) return false;
    if (group !== "__ALL__" && group !== "__FAV__" && item.group !== group) return false;
    if (q && !item.name.toLowerCase().includes(q) && !item.group.toLowerCase().includes(q)) return false;
    return true;
  });

  channelCountBadgeEl.textContent = `${list.length} / ${items.length} elementos`;
  channelListEl.innerHTML = "";

  if (!list.length) {
    const empty = document.createElement("div");
    empty.style.color = "var(--muted)";
    empty.style.fontSize = "12px";
    empty.style.padding = "10px";
    empty.textContent = "No hay elementos en esta sección. Pulsa Cargar o ajusta el filtro.";
    channelListEl.appendChild(empty);
    return;
  }

  let buttonToFocus = null;

  for (const item of list) {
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
    channelListEl.appendChild(row);

    if (focusFirst && !buttonToFocus) {
      buttonToFocus = btn;
    } else if (focusedUrl && item.url === focusedUrl) {
      buttonToFocus = btn;
    }
  }

  if (buttonToFocus) {
    buttonToFocus.focus();
  }
}

async function handleLoadSection() {
  try {
    setStatus(`Cargando ${activeSection.toUpperCase()}...`, "warn");
    const sourceMode = sourceModeEl.value;

    if (sourceMode === "xtream") {
      const payload = {
        host: xtreamHostEl.value.trim(),
        username: xtreamUserEl.value.trim(),
        password: xtreamPassEl.value.trim(),
        ext: xtreamExtEl.value
      };

      let res;
      if (activeSection === "vod") {
        res = await platformApi.loadVod(payload);
      } else if (activeSection === "series") {
        res = await platformApi.loadSeries(payload);
      } else {
        res = await platformApi.loadXtream(payload);
      }

      if (!res.ok) throw new Error(res.error || "Error consultando Xtream Codes.");
      catalogBySection[activeSection] = res.items || [];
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
      catalogBySection.live = live;
      catalogBySection.vod = vod;
      catalogBySection.series = [];
    }

    await platformApi.saveState(appState);

    rebuildGroups();
    renderCatalogList(true);
    const count = getCurrentItems().length;
    log(`Sección [${activeSection}] cargada con ${count} elementos.`);
    setStatus(`Cargados ${count} elementos en ${activeSection.toUpperCase()}.`, "ok");
  } catch (err) {
    log(`Error cargando sección [${activeSection}]: ${err.message}`, "error");
    setStatus(`Error: ${err.message}`, "err");
  }
}

tabButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    tabButtons.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeSection = btn.dataset.section;
    if (activeSection !== "series") {
      seriesDetailCardEl.style.display = "none";
    }
    rebuildGroups();
    renderCatalogList(true);
  });
});

seasonSelectEl.addEventListener("change", () => {
  renderEpisodesForSeason(seasonSelectEl.value, seriesTitleLabelEl.textContent);
});

sourceModeEl.addEventListener("change", () => {
  const isXtream = sourceModeEl.value === "xtream";
  m3uPanelEl.style.display = isXtream ? "none" : "grid";
  xtreamPanelEl.style.display = isXtream ? "grid" : "none";
});

loadBtnEl.addEventListener("click", handleLoadSection);
searchInputEl.addEventListener("input", () => renderCatalogList(false));
groupSelectEl.addEventListener("change", () => renderCatalogList(true));
clearFavFilterBtnEl.addEventListener("click", () => {
  searchInputEl.value = "";
  groupSelectEl.value = "__ALL__";
  renderCatalogList(true);
});

playDirectBtnEl.addEventListener("click", () => playStream(directUrlInputEl.value, engineSelectEl.value));
stopBtnEl.addEventListener("click", () => stopPlayer(true));

fullscreenBtnEl.addEventListener("click", () => {
  if (document.fullscreenElement) {
    document.exitFullscreen().catch(() => {});
  } else {
    videoEl.requestFullscreen().catch(() => {});
  }
});

muteBtnEl.addEventListener("click", () => {
  videoEl.muted = !videoEl.muted;
  setStatus(videoEl.muted ? "Audio silenciado." : "Audio activado.");
});

clearLogBtnEl.addEventListener("click", () => {
  logBoxEl.textContent = "";
});

openExternalBtnEl.addEventListener("click", async () => {
  const url = normalizeStreamUrl(directUrlInputEl.value);
  if (!url) return;
  if (window.iptvBridge?.openExternal) {
    const r = await window.iptvBridge.openExternal(url);
    if (!r.ok) log(`Abrir externo: ${r.error}`, "warn");
  } else {
    launchAndroidExternalPlayer(url);
  }
});

// Navegación completa D-Pad para mando a distancia Android TV / TV Box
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
      channelListEl.querySelector(".channel-item.active") ||
      channelListEl.querySelector(".channel-item");
    activeBtn?.focus();
  }
});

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
      groupSelectEl.focus();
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
      videoEl.focus();
    }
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

  const hint =
    code === 4
      ? " (El WebView de la TV Box no soporta este contenedor/códec. Pulsa 'Abrir externo' para abrirlo en VLC/MX Player)"
      : "";
  setStatus(`Error de <video>: ${detail}${hint}`, "err");
});

(async function init() {
  renderCodecs();
  await renderBadges();

  const saved = await platformApi.getState();
  appState = { ...appState, ...saved };
  const last = appState.lastSource;
  if (last?.type === "xtream") {
    sourceModeEl.value = "xtream";
    m3uPanelEl.style.display = "none";
    xtreamPanelEl.style.display = "grid";
    xtreamHostEl.value = last.host || "";
    xtreamUserEl.value = last.username || "";
    xtreamPassEl.value = last.password || "";
    xtreamExtEl.value = last.ext || "ts";
  } else if (last?.type === "m3u-url") {
    sourceModeEl.value = "m3u";
    m3uPanelEl.style.display = "grid";
    xtreamPanelEl.style.display = "none";
    m3uUrlEl.value = last.url || "";
  } else if (last?.type === "m3u-text") {
    sourceModeEl.value = "m3u";
    m3uPanelEl.style.display = "grid";
    xtreamPanelEl.style.display = "none";
    m3uTextEl.value = last.text || "";
  }

  rebuildGroups();
  renderCatalogList(false);
  loadBtnEl.focus();
  log("IPTV Pro TV Box inicializado.");
})();
```

---

### Pasos para aplicar en PC y TV Box (APK)

1. Guarda **`main.js`** y **`renderer.js`** en `C:\iptv-desktop-pro\`.
2. Para **TV Box (APK)**, sincroniza con `www\` y recompila en PowerShell:
   ```powershell
   cd C:\iptv-desktop-pro
   Copy-Item ".\index.html", ".\renderer.js" -Destination ".\www\" -Force
   npx cap sync android
   cd .\android
   .\gradlew.bat assembleDebug
   ```
3. **Consejo práctico en TV Box:** Si un canal concreto usa vídeo **H.265 (HEVC)** o audio **Dolby AC-3** (que el WebView del APK no decodifica internamente), pulsa **Abrir externo** para lanzarlo directamente con **VLC** o **MX Player** por hardware de la TV Box.