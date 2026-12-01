/**
 * TV-side WebRTC DataChannel answerer (movie.af pattern).
 * Phone creates the offer + channel; TV answers and consumes frames here first.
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

const ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];

export class RemotePeer {
  private peer: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private iceQueue: RTCIceCandidateInit[] = [];
  private intentionallyClosing = false;
  private generation = 0;

  constructor(private readonly callbacks: PeerCallbacks) {}

  get connected(): boolean {
    return this.channel?.readyState === "open";
  }

  send(message: Record<string, unknown> | string): boolean {
    if (this.channel?.readyState !== "open") return false;
    try {
      this.channel.send(
        typeof message === "string" ? message : JSON.stringify(message),
      );
      return true;
    } catch {
      return false;
    }
  }

  async handleSignal(payload: SignalPayload): Promise<void> {
    const gen = this.generation;
    try {
      if (payload.description?.type === "offer") {
        await this.acceptOffer(payload.description);
        if (gen !== this.generation) return;
        return;
      }

      const pc = this.peer;
      if (!pc) return;

      if (payload.description?.type === "answer") {
        // TV is answerer only — ignore stray answers.
        return;
      }

      if (payload.candidate) {
        if (!pc.remoteDescription) {
          this.iceQueue.push(payload.candidate);
          return;
        }
        await pc.addIceCandidate(new RTCIceCandidate(payload.candidate));
      }
    } catch {
      if (gen === this.generation) this.handleFailure();
    }
  }

  disconnect(): void {
    this.generation += 1;
    this.intentionallyClosing = true;
    const pc = this.peer;
    const ch = this.channel;
    this.peer = null;
    this.channel = null;
    this.iceQueue = [];
    try {
      ch?.close();
    } catch {
      // ignore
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
    // Replace any previous peer when phone re-offers.
    if (this.peer) {
      const old = this.peer;
      this.peer = null;
      this.channel = null;
      try {
        old.close();
      } catch {
        // ignore
      }
    }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.peer = pc;
    this.iceQueue = [];

    pc.onicecandidate = (event) => {
      if (this.peer !== pc || !event.candidate) return;
      this.callbacks.sendSignal({ candidate: event.candidate.toJSON() });
    };
    pc.onconnectionstatechange = () => {
      if (this.peer !== pc) return;
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
        this.handleFailure();
      }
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
    this.channel = channel;
    channel.binaryType = "arraybuffer";
    channel.onopen = () => {
      if (this.channel === channel) this.callbacks.onConnectedChange(true);
    };
    channel.onmessage = (event) => {
      if (this.channel !== channel || event.data == null) return;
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
      if (this.channel === channel) {
        this.channel = null;
        this.callbacks.onConnectedChange(false);
        if (!this.intentionallyClosing) this.handleFailure();
      }
    };
  }

  private handleFailure(): void {
    if (this.intentionallyClosing) return;
    this.disconnect();
  }
}
