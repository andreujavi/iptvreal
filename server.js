/**
 * Servidor WebSocket Relay (Sin P2P) para la videollamada bidireccional de IPTV Pro.
 * Compatible con Render.com (usa process.env.PORT automáticamente).
 *
 * Requisitos en package.json:
 *   npm install ws
 *   "scripts": { "start": "node server.js" }
 */

const http = require("http");
const { WebSocketServer, WebSocket } = require("ws");

const PORT = Number(process.env.PORT) || 3000;

// Mapa en memoria de salas activas: Map<roomId, Set<WebSocket>>
const rooms = new Map();

// Servidor HTTP base (necesario para que Render verifique que el servicio está "Live")
const server = http.createServer((req, res) => {
  if (req.url === "/health" || req.url === "/") {
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(
      JSON.stringify({
        ok: true,
        service: "IPTV Pro Videollamada Relay (WebSocket)",
        activeRooms: rooms.size,
        timestamp: new Date().toISOString()
      })
    );
    return;
  }

  res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
  res.end("Not found");
});

// Servidor WebSocket acoplado al mismo puerto HTTP
const wss = new WebSocketServer({ server });

/**
 * Añade un cliente a una sala.
 */
function joinRoom(roomId, ws) {
  if (!rooms.has(roomId)) {
    rooms.set(roomId, new Set());
  }
  rooms.get(roomId).add(ws);
}

/**
 * Elimina un cliente de su sala y limpia la sala si queda vacía.
 */
function leaveRoom(roomId, ws) {
  const members = rooms.get(roomId);
  if (!members) return;
  members.delete(ws);
  if (members.size === 0) {
    rooms.delete(roomId);
  }
}

wss.on("connection", (ws, req) => {
  let roomId = "sala-iptv-1";
  let userName = "Usuario";

  try {
    const parsedUrl = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const qRoom = parsedUrl.searchParams.get("room");
    const qUser = parsedUrl.searchParams.get("user");
    if (qRoom && qRoom.trim()) roomId = qRoom.trim();
    if (qUser && qUser.trim()) userName = qUser.trim();
  } catch (_) {}

  ws.roomId = roomId;
  ws.userName = userName;
  ws.isAlive = true;

  joinRoom(roomId, ws);
  console.log(`[CONNECT] "${userName}" se unió a la sala "${roomId}"`);

  // Latido para detectar conexiones caídas
  ws.on("pong", () => {
    ws.isAlive = true;
  });

  // Reenvía cada mensaje/fotograma al resto de participantes de la misma sala
  ws.on("message", (rawData, isBinary) => {
    const members = rooms.get(ws.roomId);
    if (!members || members.size <= 1) return;

    for (const client of members) {
      if (client !== ws && client.readyState === WebSocket.OPEN) {
        try {
          client.send(rawData, { binary: isBinary });
        } catch (err) {
          console.error("[SEND ERROR]", err.message);
        }
      }
    }
  });

  ws.on("close", () => {
    leaveRoom(ws.roomId, ws);
    console.log(`[DISCONNECT] "${ws.userName}" salió de la sala "${ws.roomId}"`);
  });

  ws.on("error", (err) => {
    console.error(`[WS ERROR] (${ws.userName}):`, err.message);
    leaveRoom(ws.roomId, ws);
  });
});

// Limpieza periódica de clientes inactivos cada 30 segundos
const heartbeatInterval = setInterval(() => {
  for (const ws of wss.clients) {
    if (ws.isAlive === false) {
      leaveRoom(ws.roomId, ws);
      ws.terminate();
      continue;
    }
    ws.isAlive = false;
    try {
      ws.ping();
    } catch (_) {}
  }
}, 30000);

wss.on("close", () => {
  clearInterval(heartbeatInterval);
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Servidor WebSocket Relay activo en puerto ${PORT}`);
});