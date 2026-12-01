import { API_BASE_URL, REMOTE_PUBLIC_BASE } from "../config";
import { apiPost } from "../lib/api";
import { CommandPoller } from "../lib/commandPoller";
import { focusElement, focusFirst, invalidateFocusCache } from "../lib/focus";
import { ensureGuestProfile } from "../lib/guestProfile";
import { getRoute, navigate, onRouteChange } from "../lib/router";
import { RemoteSocket } from "../lib/remoteSocket";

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

const STORAGE_KEY = "cinema-tv-remote-session-v1";

let active: PairingController | null = null;
let poller: CommandPoller | null = null;
let remoteSocket: RemoteSocket | null = null;
let routeUnsub: (() => void) | null = null;
let cachedSession: RemoteSessionPayload | null = null;
let statusTimer: number | null = null;

function onPairedUi(): void {
  const overlay = document.querySelector<HTMLElement>(".modal-overlay[data-pairing-modal]");
  if (overlay) showConnected(overlay);
}

function startPoller(sessionId: string, tvToken: string): void {
  poller?.stop();
  remoteSocket?.stop();
  routeUnsub?.();
  routeUnsub = null;

  poller = new CommandPoller({
    sessionId,
    tvToken,
    onPaired: onPairedUi,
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

  // movie.af-style persistent WS (HTTP poll remains as fallback + dedup).
  remoteSocket = new RemoteSocket({
    sessionId,
    tvToken,
    onPaired: onPairedUi,
    onEvents: (events) => {
      for (const event of events) poller?.applyEvent(event);
    },
  });
  void remoteSocket.start();

  const publish = () => {
    const route = getRoute();
    const screen =
      route.name === "detail"
        ? route.kind === "series"
          ? "series_details"
          : "movie_details"
        : route.name === "category"
          ? "category"
          : route.name;
    remoteSocket?.publishScreenState(screen, {
      title: route.title || route.slug || "",
    });
  };
  publish();
  routeUnsub = onRouteChange(() => publish());
}

function toFaDigits(value: string): string {
  return value.replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)] ?? d);
}

function qrImageUrl(content: string): string {
  return `https://api.qrserver.com/v1/create-qr-code/?size=240x240&data=${encodeURIComponent(content)}`;
}

function loadStoredSession(): RemoteSessionPayload | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RemoteSessionPayload;
    if (!parsed?.sessionId || !parsed?.tvToken || !parsed?.pairingCode) return null;
    if (parsed.pairingExpiresAt) {
      const exp = Date.parse(parsed.pairingExpiresAt);
      // Allow reuse while pairing window still valid, or if already paired (no hard expiry on token here).
      if (Number.isFinite(exp) && exp < Date.now() - 60_000 && parsed.status !== "paired") {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function storeSession(session: RemoteSessionPayload): void {
  cachedSession = session;
  try {
    sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore quota / private mode
  }
}

function clearStoredSession(): void {
  cachedSession = null;
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    // ignore
  }
}

function stopStatusPoll(): void {
  if (statusTimer !== null) {
    window.clearTimeout(statusTimer);
    statusTimer = null;
  }
}

async function fetchSessionStatus(
  sessionId: string,
  tvToken: string,
): Promise<string | null> {
  try {
    const response = await fetch(
      `${API_BASE_URL}/tv/sessions/${encodeURIComponent(sessionId)}/heartbeat`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${tvToken}`,
          "X-Cinema-TV-Token": tvToken,
        },
        cache: "no-store",
      },
    );
    const json = (await response.json()) as {
      success?: boolean;
      data?: { status?: string };
    };
    if (!response.ok || !json.success) return null;
    return json.data?.status || null;
  } catch {
    return null;
  }
}

function showConnected(overlay: HTMLElement): void {
  if (overlay.getAttribute("data-paired") === "1") return;
  overlay.setAttribute("data-paired", "1");
  stopStatusPoll();
  void ensureGuestProfile();

  if (cachedSession) {
    storeSession({ ...cachedSession, status: "paired" });
  }

  const body = overlay.querySelector("#pairing-body");
  const actions = overlay.querySelector(".modal-actions");
  if (body) {
    body.innerHTML = `
      <div class="pairing-connected">
        <p class="ok-banner pairing-connected-msg">متصل شدید</p>
        <p class="muted pairing-connected-sub">گوشی به تلویزیون وصل شد — با ریموت کنترل کنید.</p>
      </div>
    `;
  }
  if (actions) {
    actions.innerHTML = `
      <button
        type="button"
        class="btn primary"
        data-tv-focusable
        data-tv-zone="modal"
        data-tv-row="modal-actions"
        data-tv-autofocus="1"
        data-action="close"
      >ادامه</button>
    `;
  }
  invalidateFocusCache();
  const cont = overlay.querySelector<HTMLElement>('[data-action="close"]');
  if (cont) focusElement(cont);
  else focusFirst(overlay);
}

function startStatusPoll(overlay: HTMLElement, session: RemoteSessionPayload): void {
  stopStatusPoll();
  if (session.status === "paired") {
    showConnected(overlay);
    return;
  }

  const tick = async () => {
    if (!overlay.isConnected) return;
    const status = await fetchSessionStatus(session.sessionId, session.tvToken);
    if (!overlay.isConnected) return;
    if (status === "paired") {
      showConnected(overlay);
      return;
    }
    statusTimer = window.setTimeout(() => {
      void tick();
    }, 120);
  };
  void tick();
}

export async function openPairingModal(host: HTMLElement): Promise<void> {
  // If already open, just focus it — do not mint a new code.
  const existing = host.querySelector<HTMLElement>(".modal-overlay[data-pairing-modal]");
  if (existing) {
    existing.hidden = false;
    invalidateFocusCache();
    if (existing.getAttribute("data-paired") === "1") {
      const cont = existing.querySelector<HTMLElement>('[data-action="close"]');
      if (cont) focusElement(cont);
      else focusFirst(existing);
    } else {
      focusFirst(existing);
    }
    return;
  }

  active?.close();

  const overlay = document.createElement("div");
  overlay.className = "modal-overlay";
  overlay.setAttribute("data-pairing-modal", "1");
  overlay.innerHTML = `
    <div class="modal-card" role="dialog" aria-modal="true" aria-label="ریموت مجازی">
      <div class="modal-header">
        <strong>ریموت مجازی</strong>
        <span class="muted">گوشی را به تلویزیون وصل کنید</span>
      </div>
      <div class="modal-body" id="pairing-body">
        <p class="muted">در حال آماده‌سازی...</p>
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
  let session: RemoteSessionPayload | null = cachedSession || loadStoredSession();
  let fullscreen = false;

  const renderSession = () => {
    if (!session) {
      body.innerHTML = `<p class="muted">نشست در دسترس نیست</p>`;
      return;
    }

    if (overlay.getAttribute("data-paired") === "1" || session.status === "paired") {
      showConnected(overlay);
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
        </div>
      </div>
    `;
  };

  const applySession = (next: RemoteSessionPayload, fromRefresh = false) => {
    if (!next.remoteUrl) {
      next.remoteUrl = `${REMOTE_PUBLIC_BASE}/remote?code=${next.pairingCode}`;
    }
    if (!next.qrUrl) {
      next.qrUrl = `${REMOTE_PUBLIC_BASE}/remote#ticket=`;
    }
    if (fromRefresh) {
      next.status = "pairing";
      overlay.removeAttribute("data-paired");
      // Restore default actions after a refresh from connected state.
      const actions = overlay.querySelector(".modal-actions");
      if (actions && !actions.querySelector('[data-action="refresh"]')) {
        actions.innerHTML = `
          <button type="button" class="btn" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-actions" data-action="close">بستن</button>
          <button type="button" class="btn primary" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-actions" data-action="refresh">دریافت کد جدید</button>
          <button type="button" class="btn danger" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-actions" data-action="qr-full">QR تمام صفحه</button>
        `;
      }
    }
    session = next;
    storeSession(next);
    if (next.sessionId && next.tvToken) {
      startPoller(next.sessionId, next.tvToken);
      startStatusPoll(overlay, next);
    }
    fullscreen = false;
    renderSession();
    focusFirst(overlay);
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
      if (!refresh) clearStoredSession();
      body.innerHTML = `
        <p class="error">${result.message || "ساخت نشست ناموفق بود"}</p>
        <p class="muted">کد وضعیت: ${result.status || 0}</p>
        <button type="button" class="btn primary" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-retry" data-action="retry">تلاش دوباره</button>
      `;
      focusFirst(overlay);
      return;
    }

    applySession(result.data, refresh);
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
    stopStatusPoll();
    overlay.removeEventListener("click", onClick);
    overlay.remove();
    active = null;
    // tv.movie.af: bootstrap guest profile when remote modal closes / after pair.
    void ensureGuestProfile();
  };

  overlay.addEventListener("click", onClick);
  active = { close };
  focusFirst(overlay);

  // Reuse existing session/code when opening from sidebar — only mint on first open or refresh.
  if (session?.sessionId && session.tvToken && session.pairingCode) {
    applySession(session, false);
    // Confirm live status (paired / still pairing / dead).
    void (async () => {
      const status = await fetchSessionStatus(session!.sessionId, session!.tvToken);
      if (!overlay.isConnected) return;
      if (status === "paired") {
        showConnected(overlay);
        return;
      }
      if (status === null && session!.status !== "paired") {
        // Token invalid / session gone → mint once.
        clearStoredSession();
        await createOrRefresh(false);
      }
    })();
  } else {
    await createOrRefresh(false);
  }
}

export function closePairingModal(): void {
  active?.close();
}
