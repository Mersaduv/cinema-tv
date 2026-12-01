import { API_BASE_URL } from "../config";
import type { RemoteEvent } from "./commandPoller";
import { normalizeWireToEvents } from "./remoteProtocol";

type SocketOptions = {
  sessionId: string;
  tvToken: string;
  onEvents: (events: RemoteEvent[]) => void;
  onStatus?: (line: string) => void;
  onPaired?: () => void;
};

/**
 * TV-side WebSocket consumer (movie.af relay model).
 * Falls back silently — CommandPoller remains as HTTP safety net.
 */
export class RemoteSocket {
  private socket: WebSocket | null = null;
  private intentionalClose = false;
  private reconnectTimer: number | null = null;
  private pairedNotified = false;

  constructor(private readonly options: SocketOptions) {}

  async start(): Promise<void> {
    this.intentionalClose = false;
    try {
      const joined = await this.join();
      await this.open(joined.tvWsUrl);
    } catch (error) {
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
  }

  send(message: Record<string, unknown>): void {
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  /** Publish screen_state to phone (and HTTP publish via Laravel). */
  publishScreenState(screen: string, extra: Record<string, unknown> = {}): void {
    const message = {
      type: "screen_state",
      screen,
      language: "fa",
      ...extra,
    };
    this.send(message);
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
      ws.onopen = () => {
        this.options.onStatus?.("WS متصل");
        resolve();
      };
      ws.onerror = () => reject(new Error("TV websocket error"));
      ws.onclose = () => {
        this.socket = null;
        if (!this.intentionalClose) this.scheduleReconnect();
      };
      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as Record<string, unknown>;
          if (parsed.type === "status" && parsed.state === "peer_joined") {
            if (parsed.role === "phone") this.notifyPaired();
          }
          if (parsed.type === "pong" || parsed.type === "ping") return;
          if (parsed.type === "screen_state" || parsed.type === "status") return;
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
