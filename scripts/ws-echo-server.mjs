import { WebSocketServer } from "ws";

const port = Number(process.env.CINEMA_TV_SPIKE_WS_PORT || 7091);
const wss = new WebSocketServer({ port, host: "127.0.0.1" });

console.log(`[cinema-tv spike] WebSocket echo on ws://127.0.0.1:${port}`);

wss.on("connection", (socket, request) => {
  const unauthorized = new URL(request.url || "/", "http://127.0.0.1").searchParams.get(
    "unauthorized",
  );

  if (unauthorized === "1") {
    socket.close(4001, "unauthorized");
    return;
  }

  socket.send(JSON.stringify({ type: "welcome", ts: Date.now() }));

  socket.on("message", (raw) => {
    let parsed = null;
    try {
      parsed = JSON.parse(String(raw));
    } catch {
      parsed = { type: "raw", value: String(raw) };
    }

    if (parsed && parsed.type === "ping") {
      socket.send(JSON.stringify({ type: "pong", ts: Date.now(), echo: parsed }));
      return;
    }

    socket.send(JSON.stringify({ type: "echo", ts: Date.now(), payload: parsed }));
  });
});
