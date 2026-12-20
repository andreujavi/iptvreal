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
    const safeState = nextState && typeof nextState === "object" ? nextState : {};
    const clean = {
      lastSource: safeState.lastSource || null,
      favorites: Array.isArray(safeState.favorites) ? safeState.favorites : [],
      recent: Array.isArray(safeState.recent) ? safeState.recent.slice(0, 30) : []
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

function fetchTextSingle(targetUrl, timeoutMs = 25000, redirectsLeft = 6, userAgent = "IPTVSmartersPro") {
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
          "User-Agent": userAgent,
          "Accept": "application/json, text/plain, */*",
          "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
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
          return resolve(fetchTextSingle(nextUrl, timeoutMs, redirectsLeft - 1, userAgent));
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

async function fetchText(targetUrl, timeoutMs = 25000) {
  const userAgents = [
    "IPTVSmartersPro",
    "VLC/3.0.20 LibVLC/3.0.20",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/124.0.0.0 Safari/537.36"
  ];

  const candidateUrls = [targetUrl];
  if (/^https:\/\//i.test(targetUrl)) {
    candidateUrls.push(targetUrl.replace(/^https:\/\//i, "http://"));
  }

  let lastResponse = null;
  let lastError = null;

  for (const candidate of candidateUrls) {
    for (const ua of userAgents) {
      try {
        const res = await fetchTextSingle(candidate, timeoutMs, 6, ua);
        if (res.ok && res.text && res.text.trim().length > 0) {
          return res;
        }
        lastResponse = res;
      } catch (err) {
        lastError = err;
      }
    }
  }

  if (lastResponse) return lastResponse;
  throw lastError || new Error("No se pudo conectar con el servidor IPTV.");
}

function parseJsonSafe(rawText, contextLabel = "Xtream") {
  let cleaned = String(rawText || "").replace(/^\uFEFF/, "").trim();
  if (!cleaned) {
    throw new Error(`El servidor respondió vacío en ${contextLabel}.`);
  }
  if (/^<!doctype\s+html/i.test(cleaned) || /^<html/i.test(cleaned)) {
    throw new Error(`El servidor devolvió una página HTML de bloqueo o error en ${contextLabel}.`);
  }
  const firstBracket = cleaned.indexOf("[");
  const firstBrace = cleaned.indexOf("{");
  if (firstBracket === -1 && firstBrace === -1) {
    throw new Error(`Respuesta no válida en ${contextLabel}.`);
  }
  const startIdx =
    firstBracket !== -1 && (firstBrace === -1 || firstBracket < firstBrace)
      ? firstBracket
      : firstBrace;
  if (startIdx > 0) {
    cleaned = cleaned.slice(startIdx);
  }
  try {
    return JSON.parse(cleaned);
  } catch {
    throw new Error(`Respuesta JSON inválida en ${contextLabel}.`);
  }
}

function pipeRawUpstream(targetUrl, clientRes, clientReq, redirectsLeft = 6) {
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

  const forwardHeaders = {
    "User-Agent": "IPTVSmartersPro",
    "Accept": "*/*",
    "Connection": "keep-alive"
  };
  if (clientReq.headers && clientReq.headers.range) {
    forwardHeaders["Range"] = clientReq.headers.range;
  }

  const client = parsedUrl.protocol === "https:" ? https : http;
  const upstreamReq = client.get(
    parsedUrl,
    {
      family: 4,
      rejectUnauthorized: false,
      headers: forwardHeaders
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
        const respHeaders = {
          "Content-Type": upstreamRes.headers["content-type"] || "video/mp4",
          "Access-Control-Allow-Origin": "*",
          "Cache-Control": "no-cache, no-store"
        };
        if (upstreamRes.headers["content-length"]) {
          respHeaders["Content-Length"] = upstreamRes.headers["content-length"];
        }
        if (upstreamRes.headers["content-range"]) {
          respHeaders["Content-Range"] = upstreamRes.headers["content-range"];
        }
        if (upstreamRes.headers["accept-ranges"]) {
          respHeaders["Accept-Ranges"] = upstreamRes.headers["accept-ranges"];
        }
        clientRes.writeHead(status, respHeaders);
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
  let cleanHost = normalizeHttpUrl(host).replace(/\/+$/, "");
  try {
    const parsedHost = new URL(cleanHost);
    cleanHost = `${parsedHost.protocol}//${parsedHost.host}`;
  } catch (_) {}

  const authUrl = new URL("/player_api.php", cleanHost);
  authUrl.searchParams.set("username", username);
  authUrl.searchParams.set("password", password);

  const authRes = await fetchText(authUrl.toString());
  if (!authRes.ok) {
    throw new Error(`Servidor Xtream devolvió HTTP ${authRes.status} al autenticar en ${cleanHost}.`);
  }

  const payload = parseJsonSafe(authRes.text, "autenticación Xtream");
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
      let parsed;
      try {
        parsed = new URL(req.url, "http://127.0.0.1");
      } catch {
        res.writeHead(400);
        res.end("Bad request");
        return;
      }

      if (parsed.pathname === "/proxy.ts" || parsed.pathname === "/proxy.mp4") {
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

      const videoArgs = [
        "-c:v", "libx264",
        "-preset", "ultrafast",
        "-tune", "zerolatency",
        "-profile:v", "high",
        "-level", "4.1",
        "-pix_fmt", "yuv420p",
        "-b:v", "4500k",
        "-maxrate", "5500k",
        "-bufsize", "10000k"
      ];

      const buildFfmpegArgs = (useHwAccel) => [
        "-hide_banner",
        "-loglevel", "error",
        "-protocol_whitelist", "file,http,https,tcp,tls,crypto,hls,applehttp,data",
        "-user_agent", "IPTVSmartersPro",
        "-reconnect", "1",
        "-reconnect_streamed", "1",
        "-reconnect_on_network_error", "1",
        "-reconnect_on_http_error", "4xx,5xx",
        "-reconnect_delay_max", "2",
        "-probesize", "3000000",
        "-analyzeduration", "3000000",
        "-fflags", "+genpts+discardcorrupt+igndts",
        "-err_detect", "ignore_err",
        ...(useHwAccel ? ["-hwaccel", "auto"] : []),
        "-i", targetUrl,
        "-map", "0:v:0?",
        "-map", "0:a:0?",
        "-sn",
        "-dn",
        ...videoArgs,
        "-c:a", "aac",
        "-ar", "48000",
        "-b:a", "256k",
        "-ac", "2",
        "-af", "aresample=async=1:min_hard_comp=0.100000:first_pts=0",
        "-f", "mpegts",
        "pipe:1"
      ];

      let emittedBytes = false;
      const startProcess = (useHwAccel) => {
        const ff = spawn(ffmpegBin, buildFfmpegArgs(useHwAccel), { windowsHide: true });
        currentFfmpeg = ff;

        ff.stdout.on("data", (chunk) => {
          emittedBytes = true;
          if (!res.writableEnded) res.write(chunk);
        });

        ff.on("error", () => {
          if (!res.writableEnded) res.end();
        });

        ff.on("close", (code) => {
          if (currentFfmpeg === ff) currentFfmpeg = null;
          if (useHwAccel && !emittedBytes && code !== 0 && !res.writableEnded) {
            startProcess(false);
            return;
          }
          if (!res.writableEnded) res.end();
        });
      };

      startProcess(true);

      req.on("close", () => {
        killCurrentFfmpeg();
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
  const winIconPath = path.join(__dirname, "build", "icon.ico");
  const win = new BrowserWindow({
    width: 1400,
    height: 880,
    minWidth: 980,
    minHeight: 640,
    icon: fs.existsSync(winIconPath) ? winIconPath : undefined,
    backgroundColor: "#070a12",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      webSecurity: false,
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
    const result = await fetchText(url, 35000);
    if (!result.ok) {
      return { ok: false, status: result.status, error: `Servidor devolvió HTTP ${result.status}` };
    }
    const body = String(result.text || "").trim();
    if (!body || /^<!doctype\s+html/i.test(body) || /^<html/i.test(body)) {
      return { ok: false, status: result.status, error: "El enlace devolvió HTML en lugar de una lista #EXTM3U." };
    }
    return { ...result, url };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle("playlist:loadXtream", async (_event, payload = {}) => {
  try {
    const { host, username, password, ext = "ts" } = payload;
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

    const categoriesData = catsRes.ok ? parseJsonSafe(catsRes.text, "categorías Live") : [];
    const streamsData = parseJsonSafe(streamsRes.text, "canales Live");
    const rows = Array.isArray(streamsData)
      ? streamsData
      : streamsData && typeof streamsData === "object"
        ? Object.values(streamsData)
        : [];

    const categoryMap = new Map();
    const catArray = Array.isArray(categoriesData)
      ? categoriesData
      : categoriesData && typeof categoriesData === "object"
        ? Object.values(categoriesData)
        : [];
    for (const cat of catArray) {
      if (cat && cat.category_id != null) {
        categoryMap.set(String(cat.category_id), cat.category_name || `Categoria ${cat.category_id}`);
      }
    }

    const safeExt = session.resolvedExt;
    const channels = rows
      .filter((item) => item && (item.stream_id != null || item.id != null))
      .map((item) => {
        const sid = item.stream_id ?? item.id;
        return {
          id: `xtream_${sid}`,
          type: "live",
          name: item.name || `Canal ${sid}`,
          group: categoryMap.get(String(item.category_id)) || "General",
          logo: item.stream_icon || "",
          url: `${cleanHost}/live/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${sid}.${safeExt}`
        };
      });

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

ipcMain.handle("playlist:loadVod", async (_event, payload = {}) => {
  try {
    const { host, username, password } = payload;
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

    const catsRes = await fetchText(catsUrl.toString()).catch(() => ({ ok: false, text: "[]" }));
    const vodRes = await fetchText(vodUrl.toString());

    if (!vodRes.ok) {
      return { ok: false, error: `Error HTTP ${vodRes.status} en get_vod_streams` };
    }

    const catsData = catsRes.ok ? parseJsonSafe(catsRes.text, "categorías VOD") : [];
    const catArray = Array.isArray(catsData)
      ? catsData
      : catsData && typeof catsData === "object"
        ? Object.values(catsData)
        : [];
    const catMap = new Map();
    for (const c of catArray) {
      if (c && c.category_id != null) {
        catMap.set(String(c.category_id), c.category_name || `VOD ${c.category_id}`);
      }
    }

    const vodData = parseJsonSafe(vodRes.text, "películas VOD");
    let rows = Array.isArray(vodData)
      ? vodData
      : vodData && typeof vodData === "object"
        ? Object.values(vodData)
        : [];

    if (rows.length === 0 && catArray.length > 0) {
      for (const c of catArray.slice(0, 40)) {
        if (!c || c.category_id == null) continue;
        const byCatUrl = new URL("/player_api.php", cleanHost);
        byCatUrl.searchParams.set("username", username);
        byCatUrl.searchParams.set("password", password);
        byCatUrl.searchParams.set("action", "get_vod_streams");
        byCatUrl.searchParams.set("category_id", String(c.category_id));
        const byCatRes = await fetchText(byCatUrl.toString()).catch(() => ({ ok: false, text: "[]" }));
        if (byCatRes.ok) {
          const parsedCat = parseJsonSafe(byCatRes.text, "VOD categoría");
          const listCat = Array.isArray(parsedCat) ? parsedCat : Object.values(parsedCat || {});
          if (listCat.length > 0) rows.push(...listCat);
        }
      }
    }

    const movies = rows
      .filter((m) => m && (m.stream_id != null || m.vod_id != null || m.id != null))
      .map((m) => {
        const vid = m.stream_id ?? m.vod_id ?? m.id;
        const ext = String(m.container_extension || "mp4").replace(/^\.+/, "");
        return {
          id: `vod_${vid}`,
          type: "vod",
          name: m.name || m.title || `Pelicula ${vid}`,
          group: catMap.get(String(m.category_id)) || "Peliculas",
          logo: m.stream_icon || "",
          rating: m.rating || "",
          url: `${cleanHost}/movie/${encodeURIComponent(username)}/${encodeURIComponent(password)}/${vid}.${ext}`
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

ipcMain.handle("playlist:loadSeries", async (_event, payload = {}) => {
  try {
    const { host, username, password } = payload;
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

    const catsRes = await fetchText(catsUrl.toString()).catch(() => ({ ok: false, text: "[]" }));
    const seriesRes = await fetchText(seriesUrl.toString());

    if (!seriesRes.ok) {
      return { ok: false, error: `Error HTTP ${seriesRes.status} en get_series` };
    }

    const catsData = catsRes.ok ? parseJsonSafe(catsRes.text, "categorías Series") : [];
    const catArray = Array.isArray(catsData)
      ? catsData
      : catsData && typeof catsData === "object"
        ? Object.values(catsData)
        : [];
    const catMap = new Map();
    for (const c of catArray) {
      if (c && c.category_id != null) {
        catMap.set(String(c.category_id), c.category_name || `Serie ${c.category_id}`);
      }
    }

    const seriesData = parseJsonSafe(seriesRes.text, "catálogo Series");
    let rows = Array.isArray(seriesData)
      ? seriesData
      : seriesData && typeof seriesData === "object"
        ? Object.values(seriesData)
        : [];

    if (rows.length === 0 && catArray.length > 0) {
      for (const c of catArray.slice(0, 40)) {
        if (!c || c.category_id == null) continue;
        const byCatUrl = new URL("/player_api.php", cleanHost);
        byCatUrl.searchParams.set("username", username);
        byCatUrl.searchParams.set("password", password);
        byCatUrl.searchParams.set("action", "get_series");
        byCatUrl.searchParams.set("category_id", String(c.category_id));
        const byCatRes = await fetchText(byCatUrl.toString()).catch(() => ({ ok: false, text: "[]" }));
        if (byCatRes.ok) {
          const parsedCat = parseJsonSafe(byCatRes.text, "Series categoría");
          const listCat = Array.isArray(parsedCat) ? parsedCat : Object.values(parsedCat || {});
          if (listCat.length > 0) rows.push(...listCat);
        }
      }
    }

    const series = rows
      .filter((s) => s && (s.series_id != null || s.id != null))
      .map((s) => {
        const serId = s.series_id ?? s.id;
        return {
          id: `series_${serId}`,
          type: "series",
          seriesId: serId,
          name: s.name || s.title || `Serie ${serId}`,
          group: catMap.get(String(s.category_id)) || "Series",
          logo: s.cover || "",
          plot: s.plot || "",
          url: `series://${serId}`
        };
      });

    return {
      ok: true,
      items: series,
      accountSummary: session.accountSummary
    };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

ipcMain.handle("playlist:loadSeriesInfo", async (_event, payload = {}) => {
  try {
    const { host, username, password, seriesId } = payload;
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

    const data = parseJsonSafe(res.text, "episodios de serie");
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
    const endpoint = mode === "proxy" ? "/proxy.ts" : mode === "proxy-mp4" ? "/proxy.mp4" : "/stream.ts";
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