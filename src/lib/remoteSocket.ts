import { API_BASE_URL } from "../config";
import type { RemoteEvent } from "./commandPoller";
import { normalizeWireToEvents } from "./remoteProtocol";

type SocketOptions = {
  sessionId: string;
  tvToken: string;
  onEvents: (events: RemoteEvent[]) => void;
  onStatus?: (line: string) => void;
  onPaired?: () => void;
  /** Fired when WS is usable — pause HTTP poll. */
  onRealtimeUp?: () => void;
  /** Fired when WS drops — resume HTTP fallback. */
  onRealtimeDown?: () => void;
};

/**
 * TV-side WebSocket consumer (movie.af relay model).
 * HTTP CommandPoller is only a fallback while this is down.
 */
export class RemoteSocket {
  private socket: WebSocket | null = null;
  private intentionalClose = false;
  private reconnectTimer: number | null = null;
  private pairedNotified = false;
  private realtimeUp = false;

  constructor(private readonly options: SocketOptions) {}

  get isOpen(): boolean {
    return this.socket?.readyState === WebSocket.OPEN;
  }

  async start(): Promise<void> {
    this.intentionalClose = false;
    try {
      const joined = await this.join();
      await this.open(joined.tvWsUrl);
    } catch (error) {
      this.realtimeUp = false;
      this.options.onRealtimeDown?.();
      this.options.onStatus?.(
        error instanceof Error ? error.message : "WS join failed — using HTTP poll",
      );
      this.scheduleReconnect();
    }
  }

  stop(): void {
    this.intentionalClose = true;
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.socket?.close();
    this.socket = null;
    this.markDown();
  }

  send(message: Record<string, unknown>): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  /** Publish screen_state to phone; HTTP mirror is best-effort and throttled by caller. */
  publishScreenState(screen: string, extra: Record<string, unknown> = {}): void {
    const message = {
      type: "screen_state",
      screen,
      language: "fa",
      ...extra,
    };
    this.send(message);
    // Only HTTP-mirror when WS is down (phone may still use poll path via Laravel publish).
    if (this.socket?.readyState === WebSocket.OPEN) return;
    void fetch(
      `${API_BASE_URL}/tv/sessions/${encodeURIComponent(this.options.sessionId)}/state`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.options.tvToken}`,
          "X-Cinema-TV-Token": this.options.tvToken,
        },
        body: JSON.stringify({ screen, ...extra }),
        cache: "no-store",
        keepalive: true,
      },
    ).catch(() => undefined);
  }

  private markUp(): void {
    if (this.realtimeUp) return;
    this.realtimeUp = true;
    this.options.onRealtimeUp?.();
  }

  private markDown(): void {
    if (!this.realtimeUp) return;
    this.realtimeUp = false;
    this.options.onRealtimeDown?.();
  }

  private async join(): Promise<{ tvWsUrl: string }> {
    const response = await fetch(`${API_BASE_URL}/remote/join`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${this.options.tvToken}`,
        "X-Cinema-TV-Token": this.options.tvToken,
      },
      body: JSON.stringify({
        role: "tv",
        sessionId: this.options.sessionId,
        token: this.options.tvToken,
      }),
      cache: "no-store",
    });
    const json = (await response.json()) as {
      success?: boolean;
      message?: string;
      data?: { tvWsUrl?: string };
    };
    if (!response.ok || !json.success || !json.data?.tvWsUrl) {
      throw new Error(json.message || "TV join failed");
    }
    return { tvWsUrl: json.data.tvWsUrl };
  }

  private open(url: string): Promise<void> {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(url);
      this.socket = ws;
      let settled = false;
      ws.onopen = () => {
        this.options.onStatus?.("WS متصل");
        this.markUp();
        settled = true;
        resolve();
      };
      ws.onerror = () => {
        if (!settled) {
          settled = true;
          reject(new Error("TV websocket error"));
        }
      };
      ws.onclose = () => {
        this.socket = null;
        this.markDown();
        if (!this.intentionalClose) this.scheduleReconnect();
      };
      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as Record<string, unknown>;
          if (parsed.type === "status") {
            if (parsed.state === "peer_joined" && parsed.role === "phone") {
              this.notifyPaired();
            }
            return;
          }
          if (parsed.type === "pong" || parsed.type === "ping") return;
          if (parsed.type === "screen_state") return;
          const events = normalizeWireToEvents(parsed);
          if (events.length) {
            this.notifyPaired();
            this.options.onEvents(events);
          }
        } catch {
          // ignore
        }
      };
    });
  }

  private notifyPaired(): void {
    if (this.pairedNotified) return;
    this.pairedNotified = true;
    this.options.onPaired?.();
  }

  private scheduleReconnect(): void {
    if (this.intentionalClose || this.reconnectTimer !== null) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.start();
    }, 2000);
  }
}
