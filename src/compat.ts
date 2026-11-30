export type FeatureStatus = "ok" | "bad" | "warn";

export type FeatureResult = {
  id: string;
  label: string;
  status: FeatureStatus;
  detail: string;
};

export type CompatSnapshot = {
  userAgent: string;
  chromeMajor: number | null;
  platformHint: string;
  features: FeatureResult[];
  codecs: FeatureResult[];
};

function badge(ok: boolean, warn = false): FeatureStatus {
  if (ok) return "ok";
  if (warn) return "warn";
  return "bad";
}

function detectChromeMajor(ua: string): number | null {
  const match = ua.match(/(?:Chrome|Chromium)\/(\d+)/i);
  if (!match) return null;
  return Number(match[1]);
}

function detectPlatformHint(ua: string): string {
  if (/tizen/i.test(ua)) return "tizen";
  if (/web0s|webos/i.test(ua)) return "webos";
  if (/android/i.test(ua) && !/mobile/i.test(ua)) return "androidtv";
  if (/smart-tv|smarttv|hbbtv/i.test(ua)) return "generic-tv";
  if (/mobile|iphone|android.*mobile/i.test(ua)) return "mobile";
  return "desktop";
}

function probeMediaSource(): boolean {
  if (typeof window.MediaSource === "undefined") return false;
  try {
    if (!MediaSource.isTypeSupported('video/mp4; codecs="avc1.42E01E"')) {
      return false;
    }
    const ms = new MediaSource();
    const url = URL.createObjectURL(ms);
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

function canPlay(type: string): string {
  const video = document.createElement("video");
  return video.canPlayType(type) || "";
}

export function collectCompatSnapshot(): CompatSnapshot {
  const ua = navigator.userAgent || "";
  const chromeMajor = detectChromeMajor(ua);
  const hasFetch = typeof fetch === "function";
  const hasPromise = typeof Promise !== "undefined";
  const hasUrl = typeof URL !== "undefined";
  const hasParams = typeof URLSearchParams !== "undefined";
  const hasWs = typeof WebSocket !== "undefined";
  const hasMse = probeMediaSource();
  const nativeHls =
    canPlay("application/vnd.apple.mpegurl") !== "" ||
    canPlay("application/x-mpegURL") !== "";

  let localStorageOk = false;
  let sessionStorageOk = false;
  try {
    localStorage.setItem("__cinema_tv_probe", "1");
    localStorage.removeItem("__cinema_tv_probe");
    localStorageOk = true;
  } catch {
    localStorageOk = false;
  }
  try {
    sessionStorage.setItem("__cinema_tv_probe", "1");
    sessionStorage.removeItem("__cinema_tv_probe");
    sessionStorageOk = true;
  } catch {
    sessionStorageOk = false;
  }

  const flex =
    typeof CSS !== "undefined" && typeof CSS.supports === "function"
      ? CSS.supports("display", "flex")
      : true;
  const grid =
    typeof CSS !== "undefined" && typeof CSS.supports === "function"
      ? CSS.supports("display", "grid")
      : false;
  const objectFit =
    typeof CSS !== "undefined" && typeof CSS.supports === "function"
      ? CSS.supports("object-fit", "contain")
      : false;

  const features: FeatureResult[] = [
    {
      id: "websocket",
      label: "WebSocket",
      status: badge(hasWs),
      detail: hasWs ? "available" : "missing",
    },
    {
      id: "fetch",
      label: "Fetch",
      status: badge(hasFetch),
      detail: hasFetch ? "available" : "missing",
    },
    {
      id: "promise",
      label: "Promise",
      status: badge(hasPromise),
      detail: hasPromise ? "available" : "missing",
    },
    {
      id: "url",
      label: "URL",
      status: badge(hasUrl),
      detail: hasUrl ? "available" : "missing",
    },
    {
      id: "urlsearchparams",
      label: "URLSearchParams",
      status: badge(hasParams),
      detail: hasParams ? "available" : "missing",
    },
    {
      id: "localstorage",
      label: "LocalStorage",
      status: badge(localStorageOk),
      detail: localStorageOk ? "writable" : "blocked",
    },
    {
      id: "sessionstorage",
      label: "SessionStorage",
      status: badge(sessionStorageOk),
      detail: sessionStorageOk ? "writable" : "blocked",
    },
    {
      id: "mse",
      label: "MediaSource",
      status: badge(hasMse, !hasMse && nativeHls),
      detail: hasMse ? "functional probe ok" : "unavailable",
    },
    {
      id: "native-hls",
      label: "Native HLS",
      status: badge(nativeHls, !nativeHls && hasMse),
      detail: nativeHls ? "canPlayType ok" : "not reported",
    },
    {
      id: "flexbox",
      label: "CSS Flexbox",
      status: badge(flex),
      detail: String(flex),
    },
    {
      id: "grid",
      label: "CSS Grid",
      status: badge(grid, true),
      detail: grid ? "supported" : "prefer flex fallback",
    },
    {
      id: "object-fit",
      label: "object-fit",
      status: badge(objectFit, true),
      detail: objectFit ? "supported" : "fallback needed",
    },
    {
      id: "barcode",
      label: "BarcodeDetector (QR)",
      status: badge(
        typeof (window as Window & { BarcodeDetector?: unknown }).BarcodeDetector !==
          "undefined",
        true,
      ),
      detail:
        typeof (window as Window & { BarcodeDetector?: unknown }).BarcodeDetector !==
        "undefined"
          ? "available"
          : "not required on TV (QR shown, not scanned)",
    },
  ];

  const codecs: FeatureResult[] = [
    {
      id: "h264",
      label: "H.264 / AAC MP4",
      status: badge(canPlay('video/mp4; codecs="avc1.42E01E, mp4a.40.2"') !== ""),
      detail: canPlay('video/mp4; codecs="avc1.42E01E, mp4a.40.2"') || "no",
    },
    {
      id: "hevc",
      label: "HEVC",
      status: badge(canPlay('video/mp4; codecs="hvc1.1.6.L93.B0"') !== "", true),
      detail: canPlay('video/mp4; codecs="hvc1.1.6.L93.B0"') || "no",
    },
    {
      id: "webm",
      label: "VP9/WebM",
      status: badge(canPlay('video/webm; codecs="vp9"') !== "", true),
      detail: canPlay('video/webm; codecs="vp9"') || "no",
    },
  ];

  return {
    userAgent: ua,
    chromeMajor,
    platformHint: detectPlatformHint(ua),
    features,
    codecs,
  };
}
