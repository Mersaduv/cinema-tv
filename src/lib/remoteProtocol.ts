import type { RemoteEvent } from "./commandPoller";

/**
 * Normalize movie.af-style wire messages (+ legacy envelopes) into RemoteEvent
 * so the existing CommandPoller.apply path can stay the single executor.
 */
export function normalizeWireToEvents(raw: unknown): RemoteEvent[] {
  if (!raw || typeof raw !== "object") return [];
  const msg = raw as Record<string, unknown>;
  const type = String(msg.type || "");

  // Already a cinema legacy envelope
  if (
    type === "remote.key" ||
    type === "remote.navigate" ||
    type === "remote.text" ||
    type === "remote.media"
  ) {
    return [
      {
        version: Number(msg.version || 1),
        eventId: String(msg.eventId || `ws_${Date.now()}_${Math.random().toString(16).slice(2)}`),
        type,
        timestamp: Number(msg.timestamp || Date.now()),
        payload: (msg.payload as Record<string, unknown>) || {},
      },
    ];
  }

  const eventId = String(
    msg.eventId || `ws_${Date.now()}_${Math.random().toString(16).slice(2)}`,
  );
  const timestamp = Number(msg.timestamp || Date.now());

  if (type === "dpad") {
    const dir = String(msg.dir || "").toLowerCase();
    const map: Record<string, string> = {
      up: "UP",
      down: "DOWN",
      left: "LEFT",
      right: "RIGHT",
    };
    const key = map[dir];
    if (!key) return [];
    return [
      {
        version: 1,
        eventId,
        type: "remote.key",
        timestamp,
        payload: { key, action: "down" },
      },
    ];
  }

  if (type === "select") {
    return [
      {
        version: 1,
        eventId,
        type: "remote.key",
        timestamp,
        payload: { key: "OK", action: "down" },
      },
    ];
  }

  if (type === "back") {
    return [
      {
        version: 1,
        eventId,
        type: "remote.key",
        timestamp,
        payload: { key: "BACK", action: "down" },
      },
    ];
  }

  if (type === "home") {
    return [
      {
        version: 1,
        eventId,
        type: "remote.key",
        timestamp,
        payload: { key: "HOME", action: "down" },
      },
    ];
  }

  if (type === "navigation") {
    return [
      {
        version: 1,
        eventId,
        type: "remote.navigate",
        timestamp,
        payload: {
          destination: String(msg.screen || "home"),
          ...(typeof msg.params === "object" && msg.params
            ? { params: msg.params }
            : {}),
        },
      },
    ];
  }

  if (type === "playback") {
    const { type: _t, action, ...rest } = msg;
    return [
      {
        version: 1,
        eventId,
        type: "remote.media",
        timestamp,
        payload: { action: String(action || "toggle"), ...rest },
      },
    ];
  }

  if (type === "text") {
    return [
      {
        version: 1,
        eventId,
        type: "remote.text",
        timestamp,
        payload: { value: String(msg.value || "") },
      },
    ];
  }

  if (type === "search") {
    return [
      {
        version: 1,
        eventId,
        type: "remote.navigate",
        timestamp,
        payload: { destination: "search" },
      },
      {
        version: 1,
        eventId: `${eventId}_q`,
        type: "remote.text",
        timestamp,
        payload: { value: String(msg.query || "") },
      },
    ];
  }

  return [];
}
