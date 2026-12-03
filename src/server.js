// One server for everything: museum website (static) + REST API + MCP endpoint (Streamable HTTP).
import express from "express";
import { randomUUID } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { buildMcpServer } from "./mcp.js";
import * as data from "./data.js";
import { PORT, SITE_URL } from "./config.js";
import { requireApiKey, rateLimit } from "./security.js";
import { getApproval, decide } from "./approvals.js";
import { liveHandler, screenHandler, presence } from "./live.js";
import { chatHandler, chatEnabled } from "./chat.js";

const app = express();
app.set("trust proxy", 1);
app.disable("x-powered-by");
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  next();
});
app.use(express.json({ limit: "100kb" }));

// CORS: the national-subject site (and only it) may call our public API from the browser (Nova widget).
const ALLOWED_ORIGINS = new Set([data.MUSEUM_SITE, ...(process.env.EXTRA_ORIGINS || "http://localhost:5173").split(",")].filter(Boolean));
app.use("/api", (req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// ---------------- Website REST API (front-end uses it too) ----------------
app.get("/api/rooms", (req, res) => res.json(data.listRooms()));
app.get("/api/exhibits", (req, res) =>
  res.json(
    data.searchExhibits({
      query: String(req.query.q || ""),
      room: req.query.room || undefined,
      type: req.query.type || undefined,
      limit: 100,
    })
  )
);
app.get("/api/exhibits/:id", (req, res) => {
  const ex = data.getExhibit(req.params.id);
  ex ? res.json(ex) : res.status(404).json({ error: "not found" });
});
app.get("/api/tours/:id", (req, res) => {
  const t = data.getTour(req.params.id);
  t ? res.json(t) : res.status(404).json({ error: "not found" });
});
app.get("/api/stats", (req, res) => res.json(data.stats()));
app.get("/api/audit", (req, res) => res.json(data.getAuditLog(100))); // shown on admin page
app.get("/api/config", (req, res) =>
  res.json({ chat: chatEnabled(), mcpUrl: `${SITE_URL}/mcp`, repo: process.env.REPO_URL || null })
);
// Human visitors use the same data function as the MCP tool restore_memory.
app.post("/api/exhibits/:id/memory", rateLimit(20), (req, res) => {
  const testimony = String(req.body?.testimony || "").trim();
  const author = String(req.body?.author || "").trim();
  if (testimony.length < 10 || testimony.length > 300 || author.length < 2 || author.length > 40) {
    return res.status(400).json({ error: "Témoignage (10-300 caractères) et prénom (2-40) requis." });
  }
  const r = data.restoreMemory({ exhibitId: req.params.id, testimony, author });
  data.audit({ role: "site", tool: "restore_memory", args: { exhibitId: req.params.id, author }, ok: !r.error });
  r.error ? res.status(400).json(r) : res.json(r);
});
app.post("/api/chat", chatHandler);

// Live: AIs on the museum map, and screens guided by the visitor's own AI.
app.get("/api/presence", (req, res) => res.json(presence()));
app.get("/api/live", rateLimit(30), liveHandler);
app.get("/api/screen", rateLimit(30), screenHandler);

// Human approval of sensitive actions (the AI has no access to the PIN).
app.get("/api/approvals/:id", rateLimit(60), (req, res) => {
  const a = getApproval(req.params.id);
  a ? res.json(a) : res.status(404).json({ error: "Demande introuvable ou expirée." });
});
app.post("/api/approvals/:id", rateLimit(10), (req, res) => {
  const r = decide(req.params.id, String(req.body?.pin ?? ""), req.body?.approve === true);
  data.audit({ role: "humain", tool: "validation", args: { approve: req.body?.approve === true }, ok: !r.error });
  res.status(r.code ?? 200).json(r);
});
app.get("/healthz", (req, res) => res.send("ok"));
app.get("/api/version", (req, res) =>
  res.json({ commit: (process.env.RENDER_GIT_COMMIT || "local").slice(0, 7), chat: chatEnabled(), mcpSessions: sessions.size })
);

// ---------------- MCP endpoint (stateful sessions → enables elicitation) ----------------
const sessions = new Map(); // sessionId -> { transport, role, lastSeen }
const SESSION_IDLE_MS = 30 * 60 * 1000;
setInterval(() => {
  for (const [id, s] of sessions) if (Date.now() - s.lastSeen > SESSION_IDLE_MS) { sessions.delete(id); s.transport.close().catch(() => {}); }
}, 60_000).unref();

// Browsers always send Origin: only known sites may reach /mcp (DNS-rebinding protection asked by the MCP spec).
app.use("/mcp", (req, res, next) => {
  const o = req.headers.origin;
  if (!o || o === SITE_URL || ALLOWED_ORIGINS.has(o) || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o)) return next();
  res.status(403).json({ jsonrpc: "2.0", error: { code: -32003, message: "Origin not allowed" }, id: null });
});

app.post("/mcp", rateLimit(), requireApiKey, async (req, res) => {
  try {
    const sid = req.headers["mcp-session-id"];
    let s = sid ? sessions.get(sid) : undefined;

    if (s && s.role !== req.role) return res.status(403).json({ jsonrpc: "2.0", error: { code: -32003, message: "Session/key mismatch" }, id: null });

    if (!s) {
      // 404 tells the client to open a new session (e.g. after a server restart).
      if (sid) return res.status(404).json({ jsonrpc: "2.0", error: { code: -32001, message: "Session not found" }, id: null });
      if (!isInitializeRequest(req.body)) {
        return res.status(400).json({ jsonrpc: "2.0", error: { code: -32000, message: "Envoyez d'abord initialize" }, id: null });
      }
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: () => randomUUID(),
        onsessioninitialized: (id) => sessions.set(id, { transport, role: req.role, lastSeen: Date.now() }),
      });
      transport.onclose = () => transport.sessionId && sessions.delete(transport.sessionId);
      await buildMcpServer({ role: req.role }).connect(transport);
      s = { transport, role: req.role };
    }
    s.lastSeen = Date.now();
    await s.transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error(err);
    if (!res.headersSent) res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal error" }, id: null });
  }
});

const sessionRequest = async (req, res) => {
  const s = sessions.get(req.headers["mcp-session-id"]);
  if (!s || s.role !== req.role) return res.status(404).send("Session not found");
  await s.transport.handleRequest(req, res);
};
app.get("/mcp", requireApiKey, sessionRequest);
app.delete("/mcp", requireApiKey, sessionRequest);

// ---------------- Static front-end ----------------
app.use(express.static("public"));

app.listen(PORT, () => console.log(`Musée: http://localhost:${PORT}  |  MCP: http://localhost:${PORT}/mcp`));
