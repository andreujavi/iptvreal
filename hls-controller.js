// hls-controller.js
export function getHlsCapabilities(videoElement = null) {
  const HlsLib = typeof window !== "undefined" ? window.Hls : null;
  const mseSupported = Boolean(HlsLib && typeof HlsLib.isSupported === "function" && HlsLib.isSupported());
  const nativeSupported = Boolean(
    videoElement &&
      typeof videoElement.canPlayType === "function" &&
      videoElement.canPlayType("application/vnd.apple.mpegurl")
  );

  return {
    loaded: Boolean(HlsLib),
    mseSupported,
    nativeSupported,
    available: mseSupported || nativeSupported,
    version: HlsLib?.version || null
  };
}

export function createIptvHlsController({
  videoElement,
  onEvent = () => {},
  onError = () => {},
  onManifestParsed = () => {},
  onLevelLoaded = () => {}
}) {
  const HlsLib = typeof window !== "undefined" ? window.Hls : null;
  let hls = null;
  let isDisposing = false;
  let mediaRecoveryAttempts = 0;
  let networkRecoveryAttempts = 0;
  let nativeErrorHandler = null;

  function clearNativeListeners() {
    if (videoElement && nativeErrorHandler) {
      videoElement.removeEventListener("error", nativeErrorHandler);
      nativeErrorHandler = null;
    }
  }

  function destroy() {
    isDisposing = true;
    mediaRecoveryAttempts = 0;
    networkRecoveryAttempts = 0;
    clearNativeListeners();

    if (hls) {
      const current = hls;
      hls = null;
      try {
        current.stopLoad();
      } catch (_) {}
      try {
        current.detachMedia();
      } catch (_) {}
      try {
        current.destroy();
      } catch (_) {}
    }

    queueMicrotask(() => {
      isDisposing = false;
    });
  }

  async function start(url, options = {}) {
    destroy();

    const {
      lowLatency = false,
      enableWorker = true,
      maxMediaRecoveries = 1,
      maxNetworkRecoveries = 1,
      xhrSetup = null
    } = options;

    if (HlsLib && typeof HlsLib.isSupported === "function" && HlsLib.isSupported()) {
      const config = {
        enableWorker,
        lowLatencyMode: Boolean(lowLatency),
        backBufferLength: 60,
        maxBufferLength: lowLatency ? 10 : 30,
        maxMaxBufferLength: lowLatency ? 20 : 60,
        liveSyncDurationCount: lowLatency ? 2 : 3,
        liveMaxLatencyDurationCount: lowLatency ? 5 : 10,
        manifestLoadingTimeOut: 10000,
        levelLoadingTimeOut: 10000,
        fragLoadingTimeOut: 15000,
        ...(typeof xhrSetup === "function" ? { xhrSetup } : {})
      };

      const instance = new HlsLib(config);
      hls = instance;

      instance.on(HlsLib.Events.MANIFEST_PARSED, (_ev, data) => {
        if (isDisposing || hls !== instance) return;
        onManifestParsed(data);
      });

      instance.on(HlsLib.Events.LEVEL_LOADED, (_ev, data) => {
        if (isDisposing || hls !== instance) return;
        onLevelLoaded(data);
      });

      instance.on(HlsLib.Events.ERROR, (_ev, data) => {
        if (isDisposing || hls !== instance) return;

        if (data.fatal) {
          if (data.type === HlsLib.ErrorTypes.MEDIA_ERROR && mediaRecoveryAttempts < maxMediaRecoveries) {
            mediaRecoveryAttempts += 1;
            onEvent("MEDIA_ERROR_RECOVERY", { attempt: mediaRecoveryAttempts, details: data.details });
            try {
              instance.recoverMediaError();
              return;
            } catch (_) {}
          }

          if (data.type === HlsLib.ErrorTypes.NETWORK_ERROR && networkRecoveryAttempts < maxNetworkRecoveries) {
            networkRecoveryAttempts += 1;
            onEvent("NETWORK_ERROR_RECOVERY", { attempt: networkRecoveryAttempts, details: data.details });
            try {
              instance.startLoad();
              return;
            } catch (_) {}
          }
        }

        onError({
          source: "hls.js",
          type: data.type,
          details: data.details,
          fatal: Boolean(data.fatal),
          reason: data.reason || "",
          response: data.response || null
        });
      });

      instance.loadSource(url);
      instance.attachMedia(videoElement);

      try {
        await videoElement.play();
        onEvent("PLAYING_STARTED", { mode: "hls.js" });
      } catch (err) {
        onEvent("PLAY_REJECTED", err);
      }

      return true;
    }

    if (videoElement && videoElement.canPlayType("application/vnd.apple.mpegurl")) {
      nativeErrorHandler = () => {
        if (isDisposing) return;
        const code = videoElement.error?.code || 0;
        onError({
          source: "hls-native",
          type: "NATIVE_MEDIA_ERROR",
          details: `MEDIA_ERR_${code}`,
          fatal: true,
          reason: videoElement.error?.message || "",
          response: null
        });
      };

      videoElement.addEventListener("error", nativeErrorHandler);
      videoElement.src = url;
      videoElement.load();

      try {
        await videoElement.play();
        onEvent("PLAYING_STARTED", { mode: "native-hls" });
      } catch (err) {
        onEvent("PLAY_REJECTED", err);
      }

      return true;
    }

    onError({
      source: "hls.js",
      type: "UNSUPPORTED",
      details: "HLS no soportado en este entorno",
      fatal: true,
      reason: "",
      response: null
    });
    return false;
  }

  return {
    start,
    stop: destroy,
    getInstance: () => hls
  };
}