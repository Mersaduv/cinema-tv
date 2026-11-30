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
};

type PairingController = {
  close: () => void;
};

let active: PairingController | null = null;
let poller: CommandPoller | null = null;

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
  // External QR renderer for MVP; can be replaced with local generator later.
  return `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(content)}`;
}

export async function openPairingModal(host: HTMLElement): Promise<void> {
  active?.close();

  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="ریموت مجازی">
      <div class="modal-header">
        <strong>ریموت مجازی</strong>
      </div>
      <div class="modal-body" id="pairing-body">
        <p class="muted">در حال ساخت نشست...</p>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn danger" data-tv-focusable data-action="close">بستن</button>
        <button type="button" class="btn" data-tv-focusable data-action="refresh">دریافت کد جدید</button>
        <button type="button" class="btn" data-tv-focusable data-action="qr-full">QR تمام صفحه</button>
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
          <input class="mono" readonly value="${session.remoteUrl}" data-tv-focusable />
          <label>کد اتصال</label>
          <div class="code-box">${toFaDigits(session.pairingCode)}</div>
          <p class="muted">این کد را در ریموت گوشی وارد کنید</p>
          <p class="muted">انقضا: ${new Date(session.pairingExpiresAt).toLocaleTimeString("fa-IR")}</p>
        </div>
      </div>
    `;
  };

  const createOrRefresh = async (refresh = false) => {
    body.innerHTML = `<p class="muted">${refresh ? "در حال دریافت کد جدید..." : "در حال ساخت نشست..."}</p>`;
    const path = refresh && session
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
      body.innerHTML = `<p class="error">${result.message || "ساخت نشست ناموفق بود"}</p>
        <p class="muted">اگر API pairing هنوز deploy نشده، این مودال در فاز ۳ کامل می‌شود.</p>`;
      return;
    }

    session = result.data;
    // Prefer backend URLs; fall back to local remote base.
    if (!session.remoteUrl) {
      session.remoteUrl = `${REMOTE_PUBLIC_BASE}/remote?code=${session.pairingCode}`;
    }
    if (!session.qrUrl) {
      session.qrUrl = session.remoteUrl;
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
    } else if (action === "refresh") {
      void createOrRefresh(true);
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
}

export function closePairingModal(): void {
  active?.close();
}
