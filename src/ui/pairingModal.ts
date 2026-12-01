import { API_BASE_URL, REMOTE_PUBLIC_BASE } from "../config";
import { apiPost } from "../lib/api";
import { CommandPoller } from "../lib/commandPoller";
import { focusElement, focusFirst, invalidateFocusCache } from "../lib/focus";
import { ensureGuestProfile } from "../lib/guestProfile";
import { getRoute, navigate, onRouteChange } from "../lib/router";
import { RemoteSocket } from "../lib/remoteSocket";
import {
  recoverPairingModalFocus,
  setPairingActionRunner,
} from "./pairingActions";
import { setRemoteButtonConnected } from "./shell";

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
let lastPublishedScreen = "";
let remintInFlight = false;

function onPairedUi(): void {
  const overlay = document.querySelector<HTMLElement>(
    ".modal-overlay[data-pairing-modal]",
  );
  if (!overlay) return;
  // Do NOT rebuild connected UI on every first keypress — that detaches
  // the focused button and makes remote OK click a dead DOM node.
  if (overlay.getAttribute("data-paired") === "1") {
    recoverPairingModalFocus(overlay);
    return;
  }
  showConnected(overlay);
}

/**
 * Phone left / browser closed / session kicked.
 * Instant UX: tear down + remint first; HTTP cleanup is best-effort in parallel.
 */
export function handleRemoteDisconnected(reason = "remote_left"): void {
  if (remintInFlight) return;
  remintInFlight = true;
  setRemoteButtonConnected(false);
  void (async () => {
    try {
      stopTransports();
      stopStatusPoll();

      const previous = cachedSession || loadStoredSession();
      clearStoredSession();
      cachedSession = null;

      // Fire-and-forget session end — do not block the new pairing modal.
      if (previous?.sessionId && previous.tvToken) {
        void fetch(
          `${API_BASE_URL}/tv/sessions/${encodeURIComponent(previous.sessionId)}`,
          {
            method: "DELETE",
            headers: {
              Accept: "application/json",
              Authorization: `Bearer ${previous.tvToken}`,
              "X-Cinema-TV-Token": previous.tvToken,
            },
            cache: "no-store",
            keepalive: true,
          },
        ).catch(() => undefined);
      }

      const host =
        document.querySelector<HTMLElement>("#modal-root") ||
        document.querySelector<HTMLElement>("#app") ||
        document.body;

      // Drop any stale connected modal so openPairingModal mints a new code.
      const existing = host.querySelector<HTMLElement>(
        ".modal-overlay[data-pairing-modal]",
      );
      if (existing) {
        // Instant feedback before network remint completes.
        const body = existing.querySelector("#pairing-body");
        if (body) {
          body.innerHTML = `
            <div class="pairing-connected">
              <p class="ok-banner pairing-connected-msg">ریموت قطع شد</p>
              <p class="muted pairing-connected-sub">در حال صدور کد جدید…</p>
            </div>
          `;
        }
        existing.remove();
        active = null;
      }

      await openPairingModal(host);

      const overlay = host.querySelector<HTMLElement>(
        ".modal-overlay[data-pairing-modal]",
      );
      const body = overlay?.querySelector("#pairing-body");
      if (body && !body.querySelector(".pairing-disconnect-note")) {
        const note = document.createElement("p");
        note.className = "muted pairing-disconnect-note";
        note.textContent =
          reason === "peer_left"
            ? "ارتباط ریموت قطع شد — کد جدید صادر شد."
            : "ریموت قطع شد — برای اتصال دوباره کد جدید را اسکن یا وارد کنید.";
        body.prepend(note);
      }
      invalidateFocusCache();
      if (overlay) focusFirst(overlay);
    } finally {
      remintInFlight = false;
    }
  })();
}

function defaultModalActionsHtml(opts?: { connected?: boolean }): string {
  if (opts?.connected) {
    return `
      <button
        type="button"
        class="btn primary"
        data-tv-focusable
        data-tv-zone="modal"
        data-tv-row="modal-actions"
        data-tv-autofocus="1"
        data-action="close"
      >ادامه</button>
      <button
        type="button"
        class="btn danger"
        data-tv-focusable
        data-tv-zone="modal"
        data-tv-row="modal-actions"
        data-action="refresh"
        title="قطع گوشی قبلی و ساخت کد جدید"
      >دریافت کد جدید</button>
    `;
  }
  return `
    <button type="button" class="btn" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-actions" data-action="close">بستن</button>
    <button type="button" class="btn primary" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-actions" data-action="refresh">دریافت کد جدید</button>
    <button type="button" class="btn danger" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-actions" data-action="qr-full">QR تمام صفحه</button>
  `;
}

function stopTransports(): void {
  poller?.stop();
  poller = null;
  remoteSocket?.stop();
  remoteSocket = null;
  routeUnsub?.();
  routeUnsub = null;
  lastPublishedScreen = "";
}

function startTransports(sessionId: string, tvToken: string): void {
  stopTransports();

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

  // movie.af path: WS is primary (instant). Do NOT start HTTP poll while joining.
  remoteSocket = new RemoteSocket({
    sessionId,
    tvToken,
    onPaired: onPairedUi,
    onWire: (raw) => poller?.applyWire(raw) ?? false,
    onEvents: (events) => {
      // Apply immediately on the WS/peer turn — no rAF / debounce.
      for (const event of events) poller?.applyEvent(event);
    },
    onRemoteLeft: ({ reason }) => {
      handleRemoteDisconnected(reason);
    },
    onRealtimeUp: () => {
      poller?.pause();
    },
    onRealtimeDown: () => {
      // Last resort only when both WS and peer are down.
      poller?.resumeFallback();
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
    if (screen === lastPublishedScreen) return;
    lastPublishedScreen = screen;
    remoteSocket?.publishScreenState(screen, {
      title: route.title || route.slug || "",
    });
  };
  publish();
  routeUnsub = onRouteChange(() => publish());
  startPairedWatch(sessionId, tvToken);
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
      const exp = DateParseSafe(parsed.pairingExpiresAt);
      if (Number.isFinite(exp) && exp < Date.now() - 60_000 && parsed.status !== "paired") {
        return null;
      }
    }
    return parsed;
  } catch {
    return null;
  }
}

function DateParseSafe(value: string): number {
  const n = Date.parse(value);
  return Number.isFinite(n) ? n : NaN;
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
): Promise<string | null | "ended" | "error"> {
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
    // Phone leave ends the session → TV token no longer authorizes.
    if (response.status === 403 || response.status === 404) return "ended";
    const json = (await response.json()) as {
      success?: boolean;
      data?: { status?: string };
    };
    if (!response.ok || !json.success) return "error";
    const status = json.data?.status || null;
    if (status === "ended" || status === "locked") return "ended";
    return status;
  } catch {
    return "error";
  }
}

/**
 * Safety net while paired: WS usually delivers remote_left instantly.
 * Keep a light HTTP watch for silent kills (OS force-close without leave).
 */
function startPairedWatch(sessionId: string, tvToken: string): void {
  stopStatusPoll();
  let ticks = 0;
  const tick = async () => {
    const status = await fetchSessionStatus(sessionId, tvToken);
    if (status === "ended") {
      handleRemoteDisconnected("session_ended");
      return;
    }
    ticks += 1;
    // Faster for the first ~15s after pair, then relax.
    const delay = ticks < 10 ? 1200 : 3500;
    statusTimer = window.setTimeout(() => {
      void tick();
    }, delay);
  };
  statusTimer = window.setTimeout(() => {
    void tick();
  }, 1200);
}

function showConnected(overlay: HTMLElement): void {
  const already = overlay.getAttribute("data-paired") === "1";
  overlay.setAttribute("data-paired", "1");
  setRemoteButtonConnected(true);
  stopStatusPoll();
  if (!already) void ensureGuestProfile();

  if (cachedSession) {
    storeSession({ ...cachedSession, status: "paired" });
  }

  // Second call (e.g. poller onPaired after socket already showed UI): keep DOM stable.
  if (already) {
    const actions = overlay.querySelector(".modal-actions");
    if (actions && !actions.querySelector('[data-action="close"]')) {
      actions.innerHTML = defaultModalActionsHtml({ connected: true });
    }
    recoverPairingModalFocus(overlay);
    return;
  }

  const body = overlay.querySelector("#pairing-body");
  const actions = overlay.querySelector(".modal-actions");
  if (body) {
    body.innerHTML = `
      <div class="pairing-connected">
        <p class="ok-banner pairing-connected-msg">متصل شدید</p>
        <p class="muted pairing-connected-sub">گوشی به تلویزیون وصل شد — با ریموت کنترل کنید.</p>
        <p class="muted pairing-connected-hint">برای تعویض گوشی یا قطع اتصال قبلی، «دریافت کد جدید» را بزنید.</p>
      </div>
    `;
  }
  if (actions) {
    actions.innerHTML = defaultModalActionsHtml({ connected: true });
  }
  invalidateFocusCache();
  const cont = overlay.querySelector<HTMLElement>('[data-action="close"]');
  const refresh = overlay.querySelector<HTMLElement>('[data-action="refresh"]');
  if (cont) {
    cont.setAttribute("data-tv-autofocus", "1");
    refresh?.removeAttribute("data-tv-autofocus");
    focusElement(cont, overlay);
  } else {
    focusFirst(overlay);
  }
}

function startStatusPoll(overlay: HTMLElement, session: RemoteSessionPayload): void {
  stopStatusPoll();
  if (session.status === "paired") {
    showConnected(overlay);
    startPairedWatch(session.sessionId, session.tvToken);
    return;
  }

  const tick = async () => {
    if (!overlay.isConnected) return;
    const status = await fetchSessionStatus(session.sessionId, session.tvToken);
    if (!overlay.isConnected) return;
    if (status === "paired") {
      showConnected(overlay);
      startPairedWatch(session.sessionId, session.tvToken);
      return;
    }
    if (status === "ended") {
      handleRemoteDisconnected("session_ended");
      return;
    }
    statusTimer = window.setTimeout(() => {
      void tick();
    }, 2500);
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
        ${defaultModalActionsHtml()}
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
      const actions = overlay.querySelector(".modal-actions");
      if (actions) {
        actions.innerHTML = defaultModalActionsHtml();
      }
    }
    session = next;
    storeSession(next);
    if (next.sessionId && next.tvToken) {
      startTransports(next.sessionId, next.tvToken);
      startStatusPoll(overlay, next);
    }
    fullscreen = false;
    renderSession();
    focusFirst(overlay);
  };

  const endRemoteSession = async (target: RemoteSessionPayload): Promise<void> => {
    try {
      await fetch(
        `${API_BASE_URL}/tv/sessions/${encodeURIComponent(target.sessionId)}`,
        {
          method: "DELETE",
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${target.tvToken}`,
            "X-Cinema-TV-Token": target.tvToken,
          },
          cache: "no-store",
          keepalive: true,
        },
      );
    } catch {
      // Best-effort — still mint a fresh local session below.
    }
  };

  /**
   * Full reset: kill transports, end server session (invalidates old phone),
   * clear local cache, mint brand-new code/QR.
   */
  const createOrRefresh = async (refresh = false) => {
    body.innerHTML = `<p class="muted">${
      refresh
        ? "در حال قطع اتصال قبلی، پاک‌سازی نشست و دریافت کد جدید..."
        : "در حال ساخت نشست..."
    }</p>`;

    const actionsEl = overlay.querySelector(".modal-actions");
    if (refresh) {
      stopTransports();
      stopStatusPoll();
      overlay.removeAttribute("data-paired");
      if (actionsEl) actionsEl.innerHTML = defaultModalActionsHtml();

      const previous = session;
      if (previous?.sessionId && previous.tvToken) {
        await endRemoteSession(previous);
      }
      clearStoredSession();
      session = null;
    }

    const result = await apiPost<RemoteSessionPayload>("/tv/sessions", {
      device_label: "cinema-tv",
    });

    if (!result.ok || !result.data) {
      if (!refresh) clearStoredSession();
      body.innerHTML = `
        <p class="error">${result.message || "ساخت نشست ناموفق بود"}</p>
        <p class="muted">کد وضعیت: ${result.status || 0}</p>
        <button type="button" class="btn primary" data-tv-focusable data-tv-zone="modal" data-tv-row="modal-retry" data-action="retry">تلاش دوباره</button>
      `;
      if (actionsEl) actionsEl.innerHTML = defaultModalActionsHtml();
      focusFirst(overlay);
      return;
    }

    applySession(result.data, refresh);
  };

  const runAction = (action: string) => {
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

  const onClick = (event: Event) => {
    const target = event.target as HTMLElement | null;
    const action = target?.closest<HTMLElement>("[data-action]")?.getAttribute("data-action");
    if (action) runAction(action);
  };

  const close = () => {
    stopStatusPoll();
    setPairingActionRunner(null);
    overlay.removeEventListener("click", onClick);
    overlay.remove();
    active = null;
    // Keep transports alive after close so remote still works while browsing.
    void ensureGuestProfile();
  };

  setPairingActionRunner(runAction);
  overlay.addEventListener("click", onClick);
  active = { close };
  focusFirst(overlay);

  // Reuse existing session/code when opening from sidebar — only mint on first open or refresh.
  if (session?.sessionId && session.tvToken && session.pairingCode) {
    applySession(session, false);
    void (async () => {
      const status = await fetchSessionStatus(session!.sessionId, session!.tvToken);
      if (!overlay.isConnected) return;
      if (status === "paired") {
        showConnected(overlay);
        return;
      }
      if (status === null && session!.status !== "paired") {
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
