export type RealtimeStatus =
  | "idle"
  | "connecting"
  | "connected"
  | "disconnected"
  | "error"
  | "unauthorized";

export type RealtimeLogFn = (line: string) => void;
export type RealtimeStatusFn = (status: RealtimeStatus, detail?: string) => void;

/**
 * Minimal native WebSocket client for Phase 1 spike.
 * Production remote/TV sessions will use the transport chosen in ADR 0001.
 */
export class SpikeRealtimeClient {
  private socket: WebSocket | null = null;
  private intentionalClose = false;
  private retries = 0;
  private readonly maxRetries = 5;

  constructor(
    private readonly url: string,
    private readonly onLog: RealtimeLogFn,
    private readonly onStatus: RealtimeStatusFn,
  ) {}

  connect(): void {
    if (typeof WebSocket === "undefined") {
      this.onStatus("error", "WebSocket API missing");
      this.onLog("ERROR: WebSocket API missing");
      return;
    }

    this.intentionalClose = false;
    this.onStatus("connecting");
    this.onLog(`Connecting to ${this.url}`);

    try {
      this.socket = new WebSocket(this.url);
    } catch (error) {
      this.onStatus("error", "constructor failed");
      this.onLog(`ERROR: ${String(error)}`);
      return;
    }

    this.socket.onopen = () => {
      this.retries = 0;
      this.onStatus("connected");
      this.onLog("OPEN");
      this.send({ type: "ping", ts: Date.now() });
    };

    this.socket.onmessage = (event) => {
      this.onLog(`MSG: ${String(event.data)}`);
    };

    this.socket.onerror = () => {
      this.onStatus("error", "socket error");
      this.onLog("ERROR event");
    };

    this.socket.onclose = (event) => {
      this.socket = null;
      this.onLog(`CLOSE code=${event.code} reason=${event.reason || "-"}`);

      if (event.code === 1008 || event.code === 4001) {
        this.onStatus("unauthorized", "server rejected connection");
        return;
      }

      if (this.intentionalClose) {
        this.onStatus("disconnected");
        return;
      }

      this.onStatus("disconnected", "unexpected close");
      this.scheduleReconnect();
    };
  }

  disconnect(): void {
    this.intentionalClose = true;
    if (this.socket) {
      this.socket.close(1000, "client disconnect");
      this.socket = null;
    }
    this.onStatus("disconnected");
  }

  send(payload: unknown): void {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) {
      this.onLog("SEND skipped (not open)");
      return;
    }
    this.socket.send(JSON.stringify(payload));
    this.onLog(`SENT: ${JSON.stringify(payload)}`);
  }

  private scheduleReconnect(): void {
    if (this.retries >= this.maxRetries) {
      this.onLog("Reconnect gave up");
      this.onStatus("error", "max retries");
      return;
    }

    const delay = Math.min(8000, 500 * Math.pow(2, this.retries));
    this.retries += 1;
    this.onLog(`Reconnect in ${delay}ms (attempt ${this.retries})`);
    window.setTimeout(() => {
      if (!this.intentionalClose) {
        this.connect();
      }
    }, delay);
  }
}

export function defaultSpikeWsUrl(): string {
  const params = new URLSearchParams(window.location.search);
  const fromQuery = params.get("ws");
  if (fromQuery) return fromQuery;
  return "ws://127.0.0.1:7091";
}
