import { API_BASE_URL } from "../config";
import type { RemoteEvent } from "./commandPoller";
import { RemotePeer } from "./remotePeer";
import { normalizeWireToEvents } from "./remoteProtocol";

type SocketOptions = {
  sessionId: string;
  tvToken: string;
  onEvents: (events: RemoteEvent[]) => void;
  /** Zero-alloc hot path for D-pad / select / back / home. */
  onWire?: (raw: Record<string, unknown>) => boolean;
  onStatus?: (line: string) => void;
  onPaired?: () => void;
  /**
   * Phone left / session reset — TV should remint pairing code.
   * `immediate` true for explicit remote_left / session_reset.
   */
  onRemoteLeft?: (info: { reason: string; immediate: boolean }) => void;
  /** Fired when WS or Peer is usable — pause HTTP poll. */
  onRealtimeUp?: () => void;
  /** Fired when both WS and Peer are down — resume HTTP fallback. */
  onRealtimeDown?: () => void;
};

/**
 * TV-side transport (movie.af live model):
 * - WebSocket relay = primary instant path
 * - WebRTC DataChannel = optional LAN upgrade
 * - HTTP CommandPoller = last resort only when realtime is down
 */
export class RemoteSocket {
  private socket: WebSocket | null = null;
  private peer: RemotePeer | null = null;
  private intentionalClose = false;
  private reconnectTimer: number | null = null;
  private pairedNotified = false;
  private realtimeUp = false;
  private wsUp = false;
  private peerUp = false;
  private remoteGoneTimer: number | null = null;
  private remoteLeftFired = false;

  constructor(private readonly options: SocketOptions) {}

  get isOpen(): boolean {
    return this.peer?.connected || this.socket?.readyState === WebSocket.OPEN;
  }

  async start(): Promise<void> {
    this.intentionalClose = false;
    try {
      const joined = await this.join();
      await this.open(joined.tvWsUrl);
    } catch (error) {
      this.wsUp = false;
      this.peerUp = false;
      this.markDown();
      this.options.onStatus?.(
        error instanceof Error ? error.message : "WS join failed — using HTTP poll",
      );
      this.scheduleReconnect();
    }
  }

  stop(): void {
    this.intentionalClose = true;
    this.clearRemoteGoneTimer();
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.peer?.disconnect();
    this.peer = null;
    this.socket?.close();
    this.socket = null;
    this.wsUp = false;
    this.peerUp = false;
    this.markDown();
  }

  send(message: Record<string, unknown>): void {
    if (this.peer?.send(message)) return;
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }

  /** Publish screen_state to phone; prefer peer, then WS. */
  publishScreenState(screen: string, extra: Record<string, unknown> = {}): void {
    const message = {
      type: "screen_state",
      screen,
      language: "fa",
      ...extra,
    };
    if (this.peer?.send(message)) return;
    if (this.socket?.readyState === WebSocket.OPEN) {
      this.socket.send(JSON.stringify(message));
      return;
    }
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

  private refreshRealtime(): void {
    if (this.wsUp || this.peerUp) this.markUp();
    else this.markDown();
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

  private ensurePeer(): RemotePeer {
    if (this.peer) return this.peer;
    this.peer = new RemotePeer({
      sendSignal: (payload) => {
        if (this.socket?.readyState === WebSocket.OPEN) {
          this.socket.send(JSON.stringify({ type: "signal", payload }));
        }
      },
      onConnectedChange: (connected) => {
        this.peerUp = connected;
        if (connected) {
          this.options.onStatus?.("Peer متصل");
          this.notifyPaired();
        }
        this.refreshRealtime();
      },
      onMessage: (msg) => this.ingest(msg),
    });
    return this.peer;
  }

  private clearRemoteGoneTimer(): void {
    if (this.remoteGoneTimer !== null) {
      window.clearTimeout(this.remoteGoneTimer);
      this.remoteGoneTimer = null;
    }
  }

  private fireRemoteLeft(reason: string, immediate: boolean): void {
    if (this.intentionalClose || this.remoteLeftFired) return;
    if (immediate) {
      this.clearRemoteGoneTimer();
      this.remoteLeftFired = true;
      this.options.onRemoteLeft?.({ reason, immediate: true });
      return;
    }
    // Grace — phone may briefly reconnect (refresh / network blip).
    this.clearRemoteGoneTimer();
    this.remoteGoneTimer = window.setTimeout(() => {
      this.remoteGoneTimer = null;
      if (this.intentionalClose || this.remoteLeftFired) return;
      this.remoteLeftFired = true;
      this.options.onRemoteLeft?.({ reason, immediate: false });
    }, 2200);
  }

  private ingest(parsed: Record<string, unknown>): void {
    if (parsed.type === "status") {
      const state = String(parsed.state || "");
      const role = String(parsed.role || "");
      const reason = String(parsed.reason || state);

      if (state === "peer_joined" && role === "phone") {
        this.clearRemoteGoneTimer();
        this.remoteLeftFired = false;
        this.notifyPaired();
        return;
      }
      if (state === "leaving" && role === "phone") {
        this.fireRemoteLeft(reason || "leaving", true);
        return;
      }
      if (state === "remote_left") {
        this.fireRemoteLeft(reason || "remote_left", true);
        return;
      }
      if (state === "disconnected" && reason === "session_reset") {
        this.fireRemoteLeft("session_reset", true);
        return;
      }
      if (state === "peer_left" && role === "phone") {
        this.fireRemoteLeft("peer_left", false);
        return;
      }
      return;
    }
    if (parsed.type === "pong" || parsed.type === "ping") return;
    if (parsed.type === "screen_state") return;
    if (parsed.type === "signal") return;

    // Fast path — skip eventId / array alloc when handler can apply wire directly.
    if (this.options.onWire?.(parsed)) {
      if (!this.pairedNotified) this.notifyPaired();
      return;
    }

    const events = normalizeWireToEvents(parsed);
    if (events.length) {
      this.notifyPaired();
      this.options.onEvents(events);
    }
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
        this.wsUp = true;
        this.refreshRealtime();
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
        this.wsUp = false;
        this.refreshRealtime();
        if (!this.intentionalClose) this.scheduleReconnect();
      };
      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(String(event.data)) as Record<string, unknown>;
          if (parsed.type === "signal" && parsed.payload && typeof parsed.payload === "object") {
            void this.ensurePeer()
              .handleSignal(
                parsed.payload as {
                  description?: RTCSessionDescriptionInit;
                  candidate?: RTCIceCandidateInit;
                },
              )
              .catch(() => undefined);
            return;
          }
          this.ingest(parsed);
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
    // Fast relay recovery — keep the movie.af-style instant path alive.
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = null;
      void this.start();
    }, 350);
  }
}
