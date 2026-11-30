import { API_BASE_URL } from "../config";
import { moveFocus } from "./focus";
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
};

export class CommandPoller {
  private timer: number | null = null;
  private seen = new Set<string>();

  constructor(private readonly options: PollerOptions) {}

  start(): void {
    this.stop();
    this.timer = window.setInterval(() => {
      void this.tick();
    }, 700);
  }

  stop(): void {
    if (this.timer !== null) {
      window.clearInterval(this.timer);
      this.timer = null;
    }
  }

  private async tick(): Promise<void> {
    try {
      const response = await fetch(
        `${API_BASE_URL}/tv/sessions/${encodeURIComponent(this.options.sessionId)}/commands`,
        {
          headers: {
            Accept: "application/json",
            Authorization: `Bearer ${this.options.tvToken}`,
            "X-Cinema-TV-Token": this.options.tvToken,
          },
        },
      );
      const json = (await response.json()) as {
        success?: boolean;
        data?: { events?: RemoteEvent[] };
      };
      if (!response.ok || !json.success) return;
      for (const event of json.data?.events || []) {
        if (this.seen.has(event.eventId)) continue;
        this.seen.add(event.eventId);
        (
          window as Window & { __cinemaMarkPaired?: () => void }
        ).__cinemaMarkPaired?.();
        this.apply(event);
      }
    } catch (error) {
      this.options.onStatus?.(error instanceof Error ? error.message : "poll failed");
    }
  }

  private apply(event: RemoteEvent): void {
    if (event.type === "remote.key") {
      const key = String(event.payload.key || "").toUpperCase();
      if (key === "LEFT") moveFocus("left");
      if (key === "RIGHT") moveFocus("right");
      if (key === "UP") moveFocus("up");
      if (key === "DOWN") moveFocus("down");
      if (key === "OK") {
        const active = document.activeElement as HTMLElement | null;
        active?.click();
      }
      if (key === "HOME") navigate("home");
      if (key === "BACK") {
        const modal = document.querySelector(".modal-overlay");
        if (modal) {
          (modal.querySelector('[data-action="close"]') as HTMLElement | null)?.click();
        } else {
          navigate("home");
        }
      }
      return;
    }

    if (event.type === "remote.navigate") {
      const destination = String(event.payload.destination || "");
      if (["home", "movies", "series", "search", "settings"].includes(destination)) {
        navigate(destination);
      }
      return;
    }

    if (event.type === "remote.text") {
      this.options.onText?.(String(event.payload.value || ""));
      return;
    }

    if (event.type === "remote.media") {
      // Player lives in cinema-front /watch for now — broadcast for local handlers.
      window.dispatchEvent(
        new CustomEvent("cinema-remote-media", { detail: event.payload }),
      );
    }
  }
}
