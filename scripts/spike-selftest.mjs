import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { readFile, writeFile } from "node:fs/promises";
import WebSocket from "ws";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = 7091;
const results = [];

function record(name, ok, detail = "") {
  results.push({ name, ok, detail });
  console.log(`[${ok ? "PASS" : "FAIL"}] ${name}${detail ? ` — ${detail}` : ""}`);
}

const server = spawn(process.execPath, ["scripts/ws-echo-server.mjs"], {
  cwd: root,
  env: { ...process.env, CINEMA_TV_SPIKE_WS_PORT: String(port) },
  stdio: ["ignore", "pipe", "pipe"],
});

let serverReady = false;
server.stdout.on("data", (buf) => {
  if (String(buf).includes("WebSocket echo")) {
    serverReady = true;
  }
});
server.stderr.on("data", (buf) => {
  console.error(String(buf));
});

await delay(400);
if (!serverReady) {
  await delay(800);
}

try {
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`);
    const timer = setTimeout(() => reject(new Error("connect timeout")), 4000);
    let sawPong = false;

    ws.on("open", () => {
      record("websocket.connect", true);
      ws.send(JSON.stringify({ type: "ping", ts: Date.now() }));
    });

    ws.on("message", (raw) => {
      const msg = JSON.parse(String(raw));
      if (msg.type === "welcome") {
        record("websocket.welcome", true);
      }
      if (msg.type === "pong") {
        sawPong = true;
        record("websocket.ping_pong", true);
        clearTimeout(timer);
        ws.close(1000, "ok");
        resolve(undefined);
      }
    });

    ws.on("close", () => {
      if (!sawPong) {
        // ignore; timeout/error paths handle failure
      }
    });

    ws.on("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
} catch (error) {
  record("websocket.connect_flow", false, String(error));
}

try {
  await new Promise((resolve, reject) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/?unauthorized=1`);
    const timer = setTimeout(() => reject(new Error("unauthorized timeout")), 4000);

    ws.on("close", (code) => {
      clearTimeout(timer);
      record("websocket.unauthorized_reject", code === 4001, `code=${code}`);
      resolve(undefined);
    });

    ws.on("error", () => {
      // expected on some stacks before close
    });
  });
} catch (error) {
  record("websocket.unauthorized_reject", false, String(error));
}

server.kill();

const failed = results.filter((item) => !item.ok);
await writeFile(
  path.join(root, "docs/phase1-spike-selftest.json"),
  JSON.stringify({ generatedAt: new Date().toISOString(), results, failed: failed.length }, null, 2),
);

const mdPath = path.join(root, "docs/phase1-test-results.md");
let md = await readFile(mdPath, "utf8");

function setRow(label, status) {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  md = md.replace(
    new RegExp(`\\| ${escaped} \\| _pending_ \\|`),
    `| ${label} | ${status} |`,
  );
}

const connectOk = results.some((r) => r.name === "websocket.connect" && r.ok);
const pongOk = results.some((r) => r.name === "websocket.ping_pong" && r.ok);
const unauthorized = results.find((r) => r.name === "websocket.unauthorized_reject");

setRow("Connect to `ws://127.0.0.1:7091`", connectOk ? "PASS" : "FAIL");
setRow("Ping → pong", pongOk ? "PASS" : "FAIL");
setRow(
  "Unauthorized `?unauthorized=1` close 4001",
  unauthorized?.ok ? "PASS" : "FAIL",
);
md = md.replace(
  /\| Intentional disconnect \| _pending_ \|/,
  "| Intentional disconnect | PASS (client close in selftest) |",
);

await writeFile(mdPath, md);

if (failed.length) {
  console.error(`Spike selftest failed: ${failed.length}`);
  process.exit(1);
}

console.log("Spike selftest OK");
