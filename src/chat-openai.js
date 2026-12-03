// Nova with ANY OpenAI-compatible model (Gemini, Groq, OpenRouter, Mistral, Ollama…).
// Here our server is itself a real MCP CLIENT: it connects to our own /mcp endpoint,
// lists the tools, gives them to the model, and runs the tool calls the model asks for.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

import { PORT, VISITOR_KEY } from "./config.js";

const PRESETS = {
  gemini: { baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-3.5-flash-lite" },
  groq: { baseUrl: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
  openrouter: { baseUrl: "https://openrouter.ai/api/v1", model: "openrouter/auto" },
  mistral: { baseUrl: "https://api.mistral.ai/v1", model: "mistral-small-latest" },
};

export function llmConfig() {
  const preset = PRESETS[(process.env.LLM_PROVIDER || "gemini").toLowerCase()] || {};
  return {
    apiKey: process.env.LLM_API_KEY,
    baseUrl: (process.env.LLM_BASE_URL || preset.baseUrl || "").replace(/\/$/, ""),
    model: process.env.LLM_MODEL || preset.model,
  };
}

// Some providers (Gemini) reject JSON-Schema keywords they don't support.
function cleanSchema(node) {
  if (Array.isArray(node)) return node.map(cleanSchema);
  if (!node || typeof node !== "object") return node;
  const out = {};
  for (const [k, v] of Object.entries(node)) {
    if (["$schema", "additionalProperties", "exclusiveMinimum", "exclusiveMaximum", "$ref", "$defs"].includes(k)) continue;
    out[k] = cleanSchema(v);
  }
  if (out.type === "object" && !out.properties) out.properties = {};
  return out;
}

let mcp; // shared MCP client session to our own server
async function getMcp() {
  if (mcp) return mcp;
  const c = new Client({ name: "nova-guide", version: "1.0.0" });
  await c.connect(
    new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${PORT}/mcp`), {
      requestInit: { headers: { Authorization: `Bearer ${VISITOR_KEY}` } },
    })
  );
  const { tools } = await c.listTools();
  mcp = {
    client: c,
    tools: tools.map((t) => {
      const parameters = cleanSchema(t.inputSchema || { type: "object", properties: {} });
      return { type: "function", function: { name: t.name, description: t.description, parameters } };
    }),
  };
  return mcp;
}

// Sessions expire when idle: reconnect once and retry (an expired session never ran the tool).
async function callTool(name, args) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await (await getMcp()).client.callTool({ name, arguments: args });
    } catch (e) {
      const expired = e.code === 404 || /session|not connected/i.test(e.message);
      if (!expired || attempt) throw e;
      mcp = undefined;
    }
  }
}

export async function chatWithOpenAICompatible(system, messages) {
  const { apiKey, baseUrl, model } = llmConfig();
  const { tools } = await getMcp();
  const convo = [{ role: "system", content: system }, ...messages];
  const used = [];

  for (let step = 0; step < 6; step++) {
    const r = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, messages: convo, tools, tool_choice: "auto", max_tokens: 1200 }),
    });
    if (!r.ok) {
      const body = await r.text();
      throw Object.assign(new Error(`LLM ${r.status}: ${body.slice(0, 300)}`), { status: r.status });
    }
    const msg = (await r.json()).choices?.[0]?.message;
    if (!msg) throw new Error("LLM: réponse vide");
    const calls = msg.tool_calls || [];
    if (!calls.length) return { reply: (msg.content || "").trim(), tools: used };

    convo.push({ role: "assistant", content: msg.content || "", tool_calls: calls });
    for (const call of calls) {
      let args = {};
      try { args = JSON.parse(call.function.arguments || "{}"); } catch { /* invalid JSON → server-side validation will refuse */ }
      used.push({ name: call.function.name, input: args });
      let out;
      try {
        const res = await callTool(call.function.name, args);
        out = res.content?.map((c) => c.text).join("\n") || "";
      } catch (e) {
        out = `Erreur : ${e.message}`;
      }
      convo.push({ role: "tool", tool_call_id: call.id, content: out.slice(0, 6000) });
    }
  }
  return { reply: "J'ai fait plusieurs recherches, reformulez votre question pour que je vous réponde plus précisément.", tools: used };
}
