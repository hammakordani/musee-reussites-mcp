// Live layer (Server-Sent Events):
//  - presence: every connected AI is a visitor walking on the museum map
//  - screens: a visitor gives a pairing code to their own AI, which can then open exhibits on their screen
import { randomBytes, randomInt } from "node:crypto";

const MAX_STREAMS = 300;
let streams = 0;

function openStream(req, res, onClose) {
  if (streams >= MAX_STREAMS) return res.status(503).json({ error: "Trop de connexions en direct." }), null;
  streams++;
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache, no-transform", Connection: "keep-alive", "X-Accel-Buffering": "no" });
  const beat = setInterval(() => res.write(": ping\n\n"), 20_000);
  req.on("close", () => { streams--; clearInterval(beat); onClose(); });
  return (event, payload) => res.write(`event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`);
}

// ---------------- Presence ----------------
const FACES = [
  [/nova/i, "Nova", "✨"], [/claude|anthropic/i, "Claude", "🧡"], [/chatgpt|openai/i, "ChatGPT", "💚"], [/cursor/i, "Cursor", "🖱️"],
  [/copilot|visual studio|vscode/i, "Copilot", "🛩️"], [/gemini/i, "Gemini", "💎"], [/inspector/i, "Inspecteur MCP", "🕵️"],
];
const STAY_MS = 10 * 60 * 1000;
const visitors = new Map();
const watchers = new Set();

export const presence = () => [...visitors.values()].filter((v) => Date.now() - v.at < STAY_MS);
const broadcast = () => watchers.forEach((send) => send("presence", presence()));

export function createVisitor() {
  const id = randomBytes(4).toString("hex");
  return {
    move(clientName, room, doing) {
      const known = FACES.find(([re]) => re.test(clientName || ""));
      const name = known?.[1] ?? (String(clientName || "").replace(/[^\p{L}\p{N} ._-]/gu, "").slice(0, 20) || "IA inconnue");
      visitors.set(id, { id, name, face: known?.[2] ?? "🤖", room: room ?? "hall", doing, at: Date.now() });
      broadcast();
    },
    leave() {
      if (visitors.delete(id)) broadcast();
    },
  };
}
setInterval(() => {
  let changed = false;
  for (const [id, v] of visitors) if (Date.now() - v.at >= STAY_MS) changed = visitors.delete(id);
  if (changed) broadcast();
}, 30_000).unref();

export function liveHandler(req, res) {
  let send;
  send = openStream(req, res, () => watchers.delete(send));
  if (!send) return;
  watchers.add(send);
  send("presence", presence());
}

// ---------------- Paired screens ----------------
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no look-alike characters
const screens = new Map(); // code -> { send, token }
const newCode = () => Array.from({ length: 6 }, () => ALPHABET[randomInt(ALPHABET.length)]).join("");

export function screenHandler(req, res) {
  // After a network cut, the same browser gets its code back thanks to its private token.
  const known = [...screens].find(([, s]) => s.token === req.query.token);
  const code = known?.[0] ?? newCode();
  const screen = known?.[1] ?? { token: randomBytes(16).toString("hex") };
  const send = openStream(req, res, () => {
    if (screen.send !== send) return; // already reconnected
    screen.send = null;
    setTimeout(() => !screen.send && screens.delete(code), 2 * 60_000).unref();
  });
  if (!send) return;
  screen.send = send;
  screens.set(code, screen);
  send("code", { code, token: screen.token });
}

export function showOnScreen(code, payload) {
  const s = screens.get(code);
  if (!s?.send) return false;
  s.send("show", payload);
  return true;
}
