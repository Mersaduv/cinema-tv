import { API_BASE_URL } from "../config";
import {
  applyMediaRemoteAction,
  closePlayerScreen,
  getActivePlayerRemoteAdapter,
  isPlayerOpen,
} from "../player";
import { getFocusedElement, moveFocus } from "./focus";
import { navigate } from "./router";

export type RemoteEvent = {
  version: number;
  eventId: string;
  type: string;
  timestamp: number;
  payload: Record<string, unknown>;
};

type PollerOptions = {
  sessionId: string;
  tvToken: string;
  onText?: (value: string) => void;
  onStatus?: (line: string) => void;
  onPaired?: () => void;
};

/** When WS is healthy — quiet safety net for HTTP-only phones. */
const POLL_MS_WS_UP = 2500;
/** When WS is down — still calm vs old 50ms spam (CORS preflight doubles traffic). */
const POLL_MS_WS_DOWN = 600;

/**
 * HTTP command pull.
 * Always-on but slow while WS is up so Network stays quiet and HTTP remotes still work.
 */
export class CommandPoller {
  private timer: number | null = null;
  private seen = new Set<string>();
  private inflight = false;
  private stopped = true;
  private pairedNotified = false;
  private intervalMs = POLL_MS_WS_DOWN;

  constructor(private readonly options: PollerOptions) {}

  private notifyPaired(): void {
    if (this.pairedNotified) return;
    this.pairedNotified = true;
    this.options.onPaired?.();
  }

  start(): void {
    this.stop();
    this.stopped = false;
    const loop = () => {
      if (this.stopped) return;
      void this.tick().then(
        () => {
          if (this.stopped) return;
          this.timer = window.setTimeout(loop, this.intervalMs);
        },
        () => {
          if (this.stopped) return;
          this.timer = window.setTimeout(loop, this.intervalMs);
        },
      );
    };
    loop();
  }

  /** WS connected → slow poll only. */
  setRealtimeMode(up: boolean): void {
    this.intervalMs = up ? POLL_MS_WS_UP : POLL_MS_WS_DOWN;
    if (this.stopped) this.start();
  }

  pause(): void {
    this.stop();
  }

  resumeFallback(): void {
    this.intervalMs = POLL_MS_WS_DOWN;
    if (this.stopped) this.start();
  }

  stop(): void {
    this.stopped = true;
    if (this.timer !== null) {
      window.clearTimeout(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    if (this.inflight) return;
    this.inflight = true;
    try {
      const response = await fetch(
        `${API_BASE_URL}/tv/sessions/${encodeURIComponent(this.options.sessionId)}/commands`,
        {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${this.options.tvToken}`,
            "X-Cinema-TV-Token": this.options.tvToken,
          },
          cache: "no-store",
        },
      );
      const json = (await response.json()) as {
        success?: boolean;
        data?: { events?: RemoteEvent[] };
      };
      if (!response.ok || !json.success) return;

      for (const event of json.data?.events || []) {
        this.applyEvent(event);
      }
    } catch (error) {
      this.options.onStatus?.(error instanceof Error ? error.message : "poll failed");
    } finally {
      this.inflight = false;
    }
  }

  applyEvent(event: RemoteEvent): void {
    if (!event?.eventId) return;
    if (this.seen.has(event.eventId)) return;
    this.seen.add(event.eventId);
    if (this.seen.size > 400) {
      this.seen = new Set(Array.from(this.seen).slice(-200));
    }
    this.notifyPaired();
    this.apply(event);
  }

  private apply(event: RemoteEvent): void {
    if (event.type === "remote.key") {
      const key = String(event.payload.key || "").toUpperCase();
      if (key === "LEFT") moveFocus("left");
      else if (key === "RIGHT") moveFocus("right");
      else if (key === "UP") moveFocus("up");
      else if (key === "DOWN") moveFocus("down");
      else if (key === "OK") {
        const active =
          getFocusedElement() ||
          document.querySelector<HTMLElement>(`.is-focused`) ||
          (document.activeElement as HTMLElement | null);
        active?.click();
      } else if (key === "HOME") {
        navigate("home");
      } else if (key === "BACK") {
        if (isPlayerOpen()) {
          closePlayerScreen();
          return;
        }
        const modal = document.querySelector(".modal-overlay:not([data-tv-player])");
        if (modal) {
          (modal.querySelector('[data-action="close"]') as HTMLElement | null)?.click();
          return;
        }
        const detailSheet = document.querySelector(".detail-overlay");
        if (detailSheet) {
          (detailSheet.querySelector('[data-action="close-detail-sheet"]') as HTMLElement | null)?.click();
          return;
        }
        const infoBack = document.querySelector<HTMLElement>(
          '.detail-page[data-detail-view="info"] [data-detail-action="info-back"]',
        );
        if (infoBack) {
          infoBack.click();
          return;
        }
        navigate("home");
      }
      return;
    }

    if (event.type === "remote.navigate") {
      if (isPlayerOpen()) closePlayerScreen();
      const destination = String(event.payload.destination || "");
      if (
        [
          "home",
          "movies",
          "series",
          "search",
          "settings",
          "profile",
          "collections",
          "history",
          "channels",
        ].includes(destination)
      ) {
        navigate(destination === "channels" ? "home" : destination);
      }
      return;
    }

    if (event.type === "remote.text") {
      this.options.onText?.(String(event.payload.value || ""));
      return;
    }

    if (event.type === "remote.media") {
      const adapter = getActivePlayerRemoteAdapter();
      if (adapter) {
        void applyMediaRemoteAction(adapter, event.payload);
      }
      window.dispatchEvent(
        new CustomEvent("cinema-remote-media", { detail: event.payload }),
      );
    }
  }
}
