const { contextBridge, ipcRenderer } = require("electron");

/**
 * Puente seguro entre el proceso principal (main.js) y la interfaz (renderer.js / index.html).
 * Expone los métodos IPC necesarios para cargar listas M3U/M3U8, Xtream Codes (Live, VOD, Series),
 * gestionar estado persistente y controlar FFmpeg / reproductor externo en PC.
 */
contextBridge.exposeInMainWorld("iptvBridge", {
  // Estado persistente (última fuente, favoritos, historial)
  getState: () => ipcRenderer.invoke("app:getState"),
  saveState: (state) => ipcRenderer.invoke("app:saveState", state),

  // Carga de listas M3U / M3U8 y descarga directa HTTP/HTTPS sin bloqueos CORS
  loadM3U: (url) => ipcRenderer.invoke("playlist:loadM3U", url),
  fetchRawText: (url) => ipcRenderer.invoke("playlist:loadM3U", url),

  // Carga de catálogo Xtream Codes (Live TV, Películas VOD, Series y Episodios)
  loadXtream: (payload) => ipcRenderer.invoke("playlist:loadXtream", payload),
  loadVod: (payload) => ipcRenderer.invoke("playlist:loadVod", payload),
  loadSeries: (payload) => ipcRenderer.invoke("playlist:loadSeries", payload),
  loadSeriesInfo: (payload) => ipcRenderer.invoke("playlist:loadSeriesInfo", payload),

  // Sistema, reproductor externo (VLC) y transcodificación local FFmpeg
  openExternal: (url) => ipcRenderer.invoke("system:openExternal", url),
  checkFfmpeg: () => ipcRenderer.invoke("system:checkFfmpeg"),
  getTranscodeUrl: (payload) => ipcRenderer.invoke("transcode:getUrl", payload),
  stopTranscode: () => ipcRenderer.invoke("transcode:stop")
});