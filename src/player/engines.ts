import type { QualityLevel } from "./types";

export type EngineKind = "progressive" | "hls" | "native-hls";

export type AttachResult = {
  engine: EngineKind;
  destroy: () => void;
  getLevels: () => QualityLevel[];
  /** -1 = auto */
  setLevel: (id: number) => void;
  getCurrentLevel: () => number;
  recover?: () => void;
};

function canNativeHls(video: HTMLVideoElement): boolean {
  return video.canPlayType("application/vnd.apple.mpegurl") !== "";
}

function isHlsUrl(url: string): boolean {
  return /\.m3u8(\?|$)/i.test(url) || url.includes("playlist.m3u8");
}

function levelLabel(level: { height?: number; bitrate?: number }, index: number): string {
  if (level.height) {
    const mbps =
      typeof level.bitrate === "number" && level.bitrate > 0
        ? ` · ${(level.bitrate / 1_000_000).toFixed(1)}Mbps`
        : "";
    return `${level.height}p${mbps}`;
  }
  return `کیفیت ${index + 1}`;
}

/**
 * Layered attach (aligned with cinema-front / tv_player_docs):
 * 1) progressive MP4 when available
 * 2) hls.js + MSE (preferred on TV Chromium)
 * 3) native HLS fallback
 */
export async function attachSource(
  video: HTMLVideoElement,
  opts: {
    progressiveUrl?: string | null;
    hlsUrl?: string | null;
    onLevels?: () => void;
    onEngineError?: (message: string) => void;
  },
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
      getCurrentLevel: () => -1,
    };
  }

  const manifest = hlsUrl || (isHlsUrl(progressive) ? progressive : "");
  if (!manifest) {
    throw new Error("منبع پخش در دسترس نیست");
  }

  const HlsModule = await import("hls.js");
  const Hls = HlsModule.default;

  if (Hls.isSupported()) {
    const hls = new Hls({
      enableWorker: true,
      lowLatencyMode: false,
      backBufferLength: 90,
      maxBufferLength: 60,
      maxMaxBufferLength: 120,
      startLevel: -1,
      abrEwmaDefaultEstimate: 2_500_000,
    });
    hls.loadSource(manifest);
    hls.attachMedia(video);

    hls.on(Hls.Events.MANIFEST_PARSED, () => opts.onLevels?.());
    hls.on(Hls.Events.LEVELS_UPDATED, () => opts.onLevels?.());
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (!data?.fatal) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
        try {
          hls.startLoad();
          return;
        } catch {
          /* fall through */
        }
      }
      if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        try {
          hls.recoverMediaError();
          return;
        } catch {
          /* fall through */
        }
      }
      opts.onEngineError?.(data.details || "خطای پخش HLS");
    });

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
          label: levelLabel(level, index),
          height: level.height,
          bitrate: level.bitrate,
        })),
      setLevel: (id: number) => {
        hls.currentLevel = id;
      },
      getCurrentLevel: () => hls.currentLevel,
      recover: () => {
        try {
          hls.recoverMediaError();
        } catch {
          try {
            hls.startLoad();
          } catch {
            /* ignore */
          }
        }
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
      getCurrentLevel: () => -1,
    };
  }

  throw new Error("این دستگاه از پخش HLS پشتیبانی نمی‌کند");
}
