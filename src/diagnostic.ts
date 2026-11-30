import { collectCompatSnapshot, type FeatureResult } from "./compat";
import {
  SpikeRealtimeClient,
  defaultSpikeWsUrl,
  type RealtimeStatus,
} from "./realtime";

function featureRow(item: FeatureResult): string {
  return `<div class="row"><span>${item.label}</span><span class="badge badge-${item.status}">${item.status}</span></div>
    <div class="muted" style="margin-top:-4px;margin-bottom:6px">${item.detail}</div>`;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function renderDiagnostic(): string {
  const snapshot = collectCompatSnapshot();
  const keyEvents: string[] = [];
  const wsLines: string[] = [];
  let lastError = "";
  let client: SpikeRealtimeClient | null = null;

  // Defer wiring until DOM is in place.
  queueMicrotask(() => {
    const paint = () => {
      const keyLog = document.querySelector("#key-log");
      const wsLog = document.querySelector("#ws-log");
      const errorLog = document.querySelector("#error-log");
      if (keyLog) keyLog.textContent = keyEvents.slice(-30).join("\n") || "waiting for keys…";
      if (wsLog) wsLog.textContent = wsLines.slice(-40).join("\n") || "idle";
      if (errorLog) errorLog.textContent = lastError || "none";
    };

    const setWsStatus = (status: RealtimeStatus, detail?: string) => {
      const el = document.querySelector("#ws-status");
      if (el) el.textContent = detail ? `${status} (${detail})` : status;
    };

    const pushWs = (line: string) => {
      wsLines.push(`[${new Date().toISOString().slice(11, 19)}] ${line}`);
      paint();
    };

    document.querySelector("#ws-connect")?.addEventListener("click", () => {
      client?.disconnect();
      client = new SpikeRealtimeClient(defaultSpikeWsUrl(), pushWs, setWsStatus);
      client.connect();
    });
    document.querySelector("#ws-ping")?.addEventListener("click", () => {
      client?.send({ type: "ping", ts: Date.now() });
    });
    document.querySelector("#ws-disconnect")?.addEventListener("click", () => {
      client?.disconnect();
    });

    const video = document.querySelector<HTMLVideoElement>("#probe-video");
    const videoResult = document.querySelector("#video-result");
    document.querySelector("#probe-native")?.addEventListener("click", () => {
      if (!video || !videoResult) return;
      videoResult.textContent = `native HLS: ${video.canPlayType("application/vnd.apple.mpegurl") || "no"}`;
    });
    document.querySelector("#probe-mp4")?.addEventListener("click", () => {
      if (!video || !videoResult) return;
      video.src = "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4";
      video
        .play()
        .then(() => {
          videoResult.textContent = "MP4 play() resolved";
        })
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error);
          videoResult.textContent = `MP4 failed: ${message}`;
          lastError = message;
          paint();
        });
    });

    window.addEventListener("keydown", (event) => {
      if (!location.hash.includes("diag")) return;
      keyEvents.push(`down ${event.key}/${event.keyCode} repeat=${event.repeat}`);
      paint();
    });
  });

  return `
    <div class="page diag-page">
      <h1>Cinema TV — Diagnostic</h1>
      <p class="muted"><a href="#/home">بازگشت به اپ</a></p>
      <div class="grid">
        <section class="panel">
          <h2>دستگاه</h2>
          <div class="row"><span>Platform</span><strong>${snapshot.platformHint}</strong></div>
          <div class="row"><span>Chrome major</span><strong>${snapshot.chromeMajor ?? "n/a"}</strong></div>
          <div class="mono muted">${escapeHtml(snapshot.userAgent)}</div>
        </section>
        <section class="panel">
          <h2>Features</h2>
          ${snapshot.features.map(featureRow).join("")}
        </section>
        <section class="panel">
          <h2>Codecs</h2>
          ${snapshot.codecs.map(featureRow).join("")}
        </section>
        <section class="panel">
          <h2>Realtime</h2>
          <div class="row"><span>Status</span><strong id="ws-status">idle</strong></div>
          <div class="mono" id="ws-url">${escapeHtml(defaultSpikeWsUrl())}</div>
          <div class="actions">
            <button type="button" class="primary" id="ws-connect" data-tv-focusable>Connect</button>
            <button type="button" id="ws-ping" data-tv-focusable>Ping</button>
            <button type="button" id="ws-disconnect" data-tv-focusable>Disconnect</button>
          </div>
          <div id="ws-log"></div>
        </section>
        <section class="panel">
          <h2>Video</h2>
          <video id="probe-video" controls playsinline muted></video>
          <div class="actions">
            <button type="button" id="probe-native" data-tv-focusable>Native HLS</button>
            <button type="button" id="probe-mp4" data-tv-focusable>MP4 sample</button>
          </div>
          <p class="muted" id="video-result">not tested</p>
        </section>
        <section class="panel">
          <h2>Keys</h2>
          <div id="key-log"></div>
        </section>
        <section class="panel">
          <h2>Last error</h2>
          <div id="error-log">none</div>
        </section>
      </div>
    </div>
  `;
}
