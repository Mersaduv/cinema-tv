/**
 * TV-side WebRTC answerer.
 * Accepts phone `input` (unreliable) + `control` (reliable) data channels.
 */

type SignalPayload = {
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

type PeerCallbacks = {
  sendSignal: (payload: SignalPayload) => void;
  onConnectedChange: (connected: boolean) => void;
  onMessage: (message: Record<string, unknown>) => void;
};

// Single STUN — fewer ICE candidates on the shared command WS (movie.af model).
const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.l.google.com:19302" },
];

export class RemotePeer {
  private peer: RTCPeerConnection | null = null;
  private channels = new Set<RTCDataChannel>();
  private iceQueue: RTCIceCandidateInit[] = [];
  private intentionallyClosing = false;
  private generation = 0;
  private failTimer: number | null = null;

  constructor(private readonly callbacks: PeerCallbacks) {}

  get connected(): boolean {
    for (const ch of this.channels) {
      if (ch.readyState === "open") return true;
    }
    return false;
  }

  send(message: Record<string, unknown> | string): boolean {
    for (const ch of this.channels) {
      if (ch.readyState !== "open") continue;
      // Prefer labeled "control" when publishing screen_state.
      if (ch.label === "input") continue;
      try {
        ch.send(typeof message === "string" ? message : JSON.stringify(message));
        return true;
      } catch {
        // try next
      }
    }
    for (const ch of this.channels) {
      if (ch.readyState !== "open") continue;
      try {
        ch.send(typeof message === "string" ? message : JSON.stringify(message));
        return true;
      } catch {
        // ignore
      }
    }
    return false;
  }

  async handleSignal(payload: SignalPayload): Promise<void> {
    const gen = this.generation;
    try {
      if (payload.description?.type === "offer") {
        await this.acceptOffer(payload.description);
        return;
      }

      const pc = this.peer;
      if (!pc) return;

      if (payload.candidate) {
        if (!pc.remoteDescription) {
          this.iceQueue.push(payload.candidate);
          return;
        }
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      }
    } catch {
      if (gen === this.generation) this.scheduleFailure();
    }
  }

  disconnect(): void {
    this.generation += 1;
    this.intentionallyClosing = true;
    if (this.failTimer !== null) {
      window.clearTimeout(this.failTimer);
      this.failTimer = null;
    }
    const pc = this.peer;
    const chans = [...this.channels];
    this.peer = null;
    this.channels.clear();
    this.iceQueue = [];
    for (const ch of chans) {
      try {
        ch.close();
      } catch {
        // ignore
      }
    }
    try {
      pc?.close();
    } catch {
      // ignore
    }
    this.callbacks.onConnectedChange(false);
    this.intentionallyClosing = false;
  }

  private async acceptOffer(offer: RTCSessionDescriptionInit): Promise<void> {
    if (this.peer) {
      const old = this.peer;
      this.peer = null;
      for (const ch of this.channels) {
        try {
          ch.close();
        } catch {
          // ignore
        }
      }
      this.channels.clear();
      try {
        old.close();
      } catch {
        // ignore
      }
    }

    const pc = new RTCPeerConnection({
      iceServers: ICE_SERVERS,
      bundlePolicy: "max-bundle",
      rtcpMuxPolicy: "require",
      iceCandidatePoolSize: 0,
    });
    this.peer = pc;
    this.iceQueue = [];

    pc.onicecandidate = (event) => {
      if (this.peer !== pc || !event.candidate) return;
      if (event.candidate.type === "relay") return;
      this.callbacks.sendSignal({ candidate: event.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (this.peer !== pc) return;
      if (pc.connectionState === "failed") this.scheduleFailure();
    };
    pc.oniceconnectionstatechange = () => {
      if (this.peer !== pc) return;
      if (pc.iceConnectionState === "failed") this.scheduleFailure();
    };
    pc.ondatachannel = (event) => {
      if (this.peer !== pc) {
        event.channel.close();
        return;
      }
      this.attachChannel(event.channel);
    };

    await pc.setRemoteDescription(offer);
    if (this.peer !== pc) return;

    for (const candidate of this.iceQueue) {
      await pc.addIceCandidate(new RTCIceCandidate(candidate));
      if (this.peer !== pc) return;
    }
    this.iceQueue = [];

    const answer = await pc.createAnswer();
    if (this.peer !== pc) return;
    await pc.setLocalDescription(answer);
    if (this.peer !== pc) return;
    this.callbacks.sendSignal({ description: answer });
  }

  private attachChannel(channel: RTCDataChannel): void {
    this.channels.add(channel);
    channel.binaryType = "arraybuffer";
    channel.onopen = () => {
      if (this.channels.has(channel)) this.callbacks.onConnectedChange(true);
    };
    channel.onmessage = (event) => {
      if (!this.channels.has(channel) || event.data == null) return;
      try {
        const raw =
          typeof event.data === "string"
            ? event.data
            : new TextDecoder().decode(event.data as ArrayBuffer);
        this.callbacks.onMessage(JSON.parse(raw) as Record<string, unknown>);
      } catch {
        // ignore
      }
    };
    channel.onclose = () => {
      this.channels.delete(channel);
      if (!this.connected) {
        this.callbacks.onConnectedChange(false);
        if (!this.intentionallyClosing) this.scheduleFailure();
      }
    };
  }

  private scheduleFailure(): void {
    if (this.intentionallyClosing) return;
    if (this.failTimer !== null) return;
    this.failTimer = window.setTimeout(() => {
      this.failTimer = null;
      if (this.intentionallyClosing || this.connected) return;
      this.disconnect();
    }, 1500);
  }
}
