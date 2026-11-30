import { REMOTE_PUBLIC_BASE } from "../config";
import { apiPost } from "../lib/api";
import { CommandPoller } from "../lib/commandPoller";
import { focusFirst } from "../lib/focus";
import { navigate } from "../lib/router";

export type RemoteSessionPayload = {
  sessionId: string;
  pairingCode: string;
  tvToken: string;
  pairingExpiresAt: string;
  qrUrl: string;
  remoteUrl: string;
  status?: string;
};

type PairingController = {
  close: () => void;
};

let active: PairingController | null = null;
let poller: CommandPoller | null = null;
let pairedBannerShown = false;

function startPoller(sessionId: string, tvToken: string): void {
  poller?.stop();
  poller = new CommandPoller({
    sessionId,
    tvToken,
    onText: (value) => {
      navigate(`search`);
      window.setTimeout(() => {
        const input = document.querySelector<HTMLInputElement>("#tv-search-input");
        if (input) {
          input.value = value;
          input.dispatchEvent(new Event("input", { bubbles: true }));
          document.querySelector<HTMLButtonElement>("#tv-search-btn")?.click();
        }
      }, 50);
    },
  });
  poller.start();
}

function toFaDigits(value: string): string {
  return value.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] ?? d);
}

function qrImageUrl(content: string): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(content)}`;
}

function markPaired(overlay: HTMLElement): void {
  if (pairedBannerShown) return;
  pairedBannerShown = true;
  const body = overlay.querySelector("#pairing-body");
  if (!body) return;
  const note = document.createElement("p");
  note.className = "ok-banner";
  note.textContent = "گوشی متصل شد — می‌توانید با ریموت کنترل کنید.";
  body.prepend(note);
}

export async function openPairingModal(host: HTMLElement): Promise<void> {
  active?.close();
  pairedBannerShown = false;

  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="ریموت مجازی">
      <div class="modal-header">
        <strong>ریموت مجازی</strong>
        <span class="muted">گوشی را به تلویزیون وصل کنید</span>
      </div>
      <div class="modal-body" id="pairing-body">
        <p class="muted">در حال ساخت نشست...</p>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-actions" data-action="close">بستن</button>
        <button type="button" class="btn primary" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-actions" data-action="refresh">دریافت کد جدید</button>
        <button type="button" class="btn danger" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-actions" data-action="qr-full">QR تمام صفحه</button>
      </div>
    </div>
  `;

  host.appendChild(overlay);

  const body = overlay.querySelector("#pairing-body") as HTMLElement;
  let session: RemoteSessionPayload | null = null;
  let fullscreen = false;

  const renderSession = () => {
    if (!session) {
      body.innerHTML = `<p class="muted">نشست در دسترس نیست</p>`;
      return;
    }

    if (fullscreen) {
      body.innerHTML = `
        <div class="qr-full">
          <img alt="QR" src="${qrImageUrl(session.qrUrl)}" width="320" height="320" />
          <p class="code-xl">${toFaDigits(session.pairingCode)}</p>
          <p class="muted">${session.remoteUrl}</p>
        </div>
      `;
      return;
    }

    body.innerHTML = `
      <div class="pairing-grid">
        <div class="pairing-qr">
          <div class="muted">برای اتصال اسکن کنید</div>
          <img alt="QR" src="${qrImageUrl(session.qrUrl)}" width="200" height="200" />
        </div>
        <div class="pairing-meta">
          <label>لینک ریموت</label>
          <input class="mono" readonly value="${session.remoteUrl}" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-link" />
          <label>کد اتصال</label>
          <div class="code-box">${toFaDigits(session.pairingCode)}</div>
          <p class="muted">این کد را در ریموت گوشی وارد کنید</p>
          <p class="muted">انقضا: ${new Date(session.pairingExpiresAt).toLocaleTimeString("fa-IR")}</p>
          <p class="muted mono">API session: ${session.sessionId.slice(0, 8)}…</p>
        </div>
      </div>
    `;
  };

  const createOrRefresh = async (refresh = false) => {
    body.innerHTML = `<p class="muted">${refresh ? "در حال دریافت کد جدید..." : "در حال ساخت نشست..."}</p>`;
    const path =
      refresh && session
        ? `/tv/sessions/${encodeURIComponent(session.sessionId)}/refresh`
        : "/tv/sessions";

    const headers: Record<string, string> = {};
    if (refresh && session?.tvToken) {
      headers.Authorization = `Bearer ${session.tvToken}`;
      headers["X-Cinema-TV-Token"] = session.tvToken;
    }

    const result = await apiPost<RemoteSessionPayload>(
      path,
      refresh ? undefined : { device_label: "cinema-tv" },
      { headers },
    );

    if (!result.ok || !result.data) {
      body.innerHTML = `
        <p class="error">${result.message || "ساخت نشست ناموفق بود"}</p>
        <p class="muted">کد وضعیت: ${result.status || 0}</p>
        <p class="muted">اگر از پورت ۵۱۷۴ باز کرده‌اید، API باید روی :۸۰۰۶ در دسترس باشد.</p>
        <button type="button" class="btn primary" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-retry" data-action="retry">تلاش دوباره</button>
      `;
      return;
    }

    session = result.data;
    if (!session.remoteUrl) {
      session.remoteUrl = `${REMOTE_PUBLIC_BASE}/remote?code=${session.pairingCode}`;
    }
    if (!session.qrUrl) {
      session.qrUrl = `${REMOTE_PUBLIC_BASE}/remote#ticket=`;
    }
    if (session.sessionId && session.tvToken) {
      startPoller(session.sessionId, session.tvToken);
    }
    fullscreen = false;
    renderSession();
    focusFirst(overlay);
  };

  const onClick = (event: Event) => {
    const target = event.target as HTMLElement | null;
    const action = target?.closest<HTMLElement>("[data-action]")?.getAttribute("data-action");
    if (action === "close") {
      close();
    } else if (action === "refresh" || action === "retry") {
      void createOrRefresh(action === "refresh");
    } else if (action === "qr-full") {
      fullscreen = !fullscreen;
      renderSession();
      focusFirst(overlay);
    }
  };

  const close = () => {
    overlay.removeEventListener("click", onClick);
    overlay.remove();
    active = null;
  };

  overlay.addEventListener("click", onClick);
  active = { close };
  focusFirst(overlay);
  await createOrRefresh(false);

  // Expose helper for command poller to mark paired
  (window as Window & { __cinemaMarkPaired?: () => void }).__cinemaMarkPaired = () =>
    markPaired(overlay);
}

export function closePairingModal(): void {
  active?.close();
}
