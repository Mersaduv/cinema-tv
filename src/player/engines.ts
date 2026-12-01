import type { QualityLevel } from "./types";

export type EngineKind = "progressive" | "hls" | "native-hls";

export type AttachResult = {
  engine: EngineKind;
  destroy: () => void;
  getLevels: () => QualityLevel[];
  setLevel: (id: number) => void;
};

function canNativeHls(video: HTMLVideoElement): boolean {
  return video.canPlayType("application/vnd.apple.mpegurl") !== "";
}

function isHlsUrl(url: string): boolean {
  return /\.m3u8(\?|$)/i.test(url) || url.includes("playlist.m3u8");
}

/**
 * Layered attach strategy (tv_player_docs):
 * 1) progressive MP4 when available
 * 2) native HLS if browser/TV supports it
 * 3) hls.js + MSE (lazy-loaded)
 */
export async function attachSource(
  video: HTMLVideoElement,
  opts: { progressiveUrl?: string | null; hlsUrl?: string | null },
): Promise<AttachResult> {
  const progressive = (opts.progressiveUrl || "").trim();
  const hlsUrl = (opts.hlsUrl || "").trim();

  if (progressive && !isHlsUrl(progressive)) {
    video.src = progressive;
    return {
      engine: "progressive",
      destroy: () => {
        video.removeAttribute("src");
        video.load();
      },
      getLevels: () => [],
      setLevel: () => undefined,
    };
  }

  const manifest = hlsUrl || (isHlsUrl(progressive) ? progressive : "");
  if (!manifest) {
    throw new Error("منبع پخش در دسترس نیست");
  }

  // Prefer hls.js on TV Chromium (docs: TV browsers → MSE/hls.js).
  const HlsModule = await import("hls.js");
  const Hls = HlsModule.default;

  if (Hls.isSupported()) {
    const hls = new Hls({
      enableWorker: true,
      lowLatencyMode: false,
      backBufferLength: 60,
      maxBufferLength: 45,
      startLevel: -1,
    });
    hls.loadSource(manifest);
    hls.attachMedia(video);
    return {
      engine: "hls",
      destroy: () => {
        hls.destroy();
        video.removeAttribute("src");
        video.load();
      },
      getLevels: () =>
        (hls.levels || []).map((level, index) => ({
          id: index,
          label: level.height ? `${level.height}p` : `کیفیت ${index + 1}`,
          height: level.height,
        })),
      setLevel: (id: number) => {
        hls.currentLevel = id;
      },
    };
  }

  if (canNativeHls(video)) {
    video.src = manifest;
    return {
      engine: "native-hls",
      destroy: () => {
        video.removeAttribute("src");
        video.load();
      },
      getLevels: () => [],
      setLevel: () => undefined,
    };
  }

  throw new Error("این دستگاه از پخش HLS پشتیبانی نمی‌کند");
}
