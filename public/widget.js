// Nova widget: adds the AI guide (powered by our MCP server) to the national-subject site.
// Embed with: <script src="https://musee-reussites.onrender.com/widget.js" defer></script>
// Everything lives in a Shadow DOM so it never conflicts with the host site's styles.
(() => {
  if (window.__novaWidget) return;
  window.__novaWidget = true;
  const API = new URL(document.currentScript?.src || "https://musee-reussites.onrender.com/widget.js").origin;
  const lang = (() => { try { return localStorage.getItem("hm2046_lang") === "fr" ? "fr" : document.documentElement.lang?.startsWith("fr") ? "fr" : "en"; } catch { return "fr"; } })();
  const T = {
    fr: { open: "💬 Demander à Nova", title: "Nova · guide IA venue de 2046", ph: "Posez votre question…", send: "Envoyer", wait: "Nova consulte les archives du futur…", close: "Fermer le guide",
      badge: "🤖 Ce musée se visite aussi avec une IA (MCP)", s: ["Prépare-moi une visite de 20 min sur l'espace pour ma famille", "Quels souvenirs du futur sont en train de s'effacer ?", "Réserve la nocturne de demain pour 3 personnes au nom de Sam"] },
    en: { open: "💬 Ask Nova", title: "Nova · AI guide from 2046", ph: "Ask your question…", send: "Send", wait: "Nova is searching the archives of the future…", close: "Close the guide",
      badge: "🤖 This museum can also be visited by AI (MCP)", s: ["Plan a 20-minute space tour for my family", "Which memories of the future are fading?", "Book tomorrow's night visit for 3 people under the name Sam"] },
  }[lang];

  const host = document.createElement("div");
  host.id = "nova-widget";
  document.body.appendChild(host);
  const root = host.attachShadow({ mode: "open" });
  root.innerHTML = `<style>
    :host { all: initial; }
    * { box-sizing: border-box; font-family: Inter, system-ui, sans-serif; }
    .fab { position: fixed; left: 18px; bottom: 18px; z-index: 2147483000; border: 1px solid #22d3ee88; background: linear-gradient(135deg,#0891b2,#7c3aed); color: #fff; font-weight: 700; font-size: 15px; padding: 13px 18px; border-radius: 999px; cursor: pointer; box-shadow: 0 0 24px #22d3ee55; }
    .fab:focus-visible, button:focus-visible, input:focus-visible, a:focus-visible { outline: 3px solid #67e8f9; outline-offset: 2px; }
    .panel { position: fixed; left: 12px; bottom: 12px; z-index: 2147483645; width: min(410px, calc(100vw - 24px)); height: min(600px, calc(100vh - 24px)); display: flex; flex-direction: column; background: #070b1a; color: #e2e8f0; border: 1px solid #22d3ee55; border-radius: 18px; box-shadow: 0 10px 50px #000c, 0 0 30px #22d3ee33; }
    .panel[hidden], .fab[hidden], .sug[hidden] { display: none; }
    header { display: flex; justify-content: space-between; align-items: center; padding: 12px 14px; border-bottom: 1px solid #22d3ee33; }
    h2 { margin: 0; font-size: 14px; font-weight: 700; color: #67e8f9; letter-spacing: .02em; }
    header button { background: none; border: 0; color: #e2e8f0; font-size: 18px; cursor: pointer; }
    .log { flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; font-size: 14px; line-height: 1.5; }
    .m { padding: 9px 12px; border-radius: 12px; max-width: 92%; white-space: pre-wrap; word-wrap: break-word; }
    .u { align-self: flex-end; background: #0e7490; color: #fff; }
    .b { align-self: flex-start; background: #111833; border: 1px solid #22d3ee33; }
    .b a { color: #67e8f9; }
    .tools { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 6px; }
    .tools span { font: 11px ui-monospace, monospace; color: #c4b5fd; border: 1px dashed #a78bfa; border-radius: 6px; padding: 0 5px; }
    .sug { display: flex; flex-wrap: wrap; gap: 6px; padding: 0 14px 10px; }
    .sug button { font-size: 12px; text-align: left; background: #111833; color: #e2e8f0; border: 1px solid #22d3ee44; border-radius: 10px; padding: 6px 9px; cursor: pointer; }
    form { display: flex; gap: 8px; padding: 10px; border-top: 1px solid #22d3ee33; }
    input { flex: 1; min-width: 0; font-size: 14px; padding: 10px 12px; border-radius: 10px; border: 1px solid #22d3ee55; background: #0b1024; color: #fff; }
    form button { font-weight: 700; font-size: 14px; border: 0; border-radius: 10px; padding: 0 14px; background: #06b6d4; color: #04101c; cursor: pointer; }
    .badge { display: block; text-align: center; font-size: 11px; color: #94a3b8; padding: 0 0 8px; }
    .badge a { color: #94a3b8; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  </style>
  <button class="fab" type="button" aria-expanded="false" aria-controls="p">${T.open}</button>
  <section class="panel" id="p" hidden role="dialog" aria-labelledby="t">
    <header><h2 id="t">${T.title}</h2><button type="button" class="x" aria-label="${T.close}">✕</button></header>
    <div class="log" aria-live="polite"></div>
    <div class="sug">${T.s.map((s) => `<button type="button">${s}</button>`).join("")}</div>
    <form><label class="sr" for="i">${T.ph}</label><input id="i" maxlength="500" autocomplete="off" placeholder="${T.ph}" required><button type="submit">${T.send}</button></form>
    <span class="badge"><a href="${API}/#/ia" target="_blank" rel="noopener">${T.badge}</a></span>
  </section>`;

  const $ = (s) => root.querySelector(s);
  const fab = $(".fab"), panel = $(".panel"), log = $(".log"), input = $("input");
  const history = [];
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const open = () => { panel.hidden = false; fab.hidden = true; fab.setAttribute("aria-expanded", "true"); input.focus(); };
  const close = () => { panel.hidden = true; fab.hidden = false; fab.setAttribute("aria-expanded", "false"); fab.focus(); };
  fab.onclick = open;
  $(".x").onclick = close;
  root.addEventListener("keydown", (e) => e.key === "Escape" && close());

  function add(cls, text, tools = []) {
    const d = document.createElement("div");
    d.className = `m ${cls}`;
    const html = esc(text)
      .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>")
      .replace(/`([^`\n]+)`/g, "<code>$1</code>")
      // Markdown links [title](url) or bare URLs, in one pass so a URL is never linked twice.
      .replace(/\[([^\]\n]+)\]\((https?:\/\/[^\s<)]+)\)|(https?:\/\/[^\s<)]+?)(?=[.,;!?)]*(?:\s|$|<))/g, (m, title, u1, u2) => {
        const u = u1 || u2;
        const same = new URL(u, location.href).origin === location.origin;
        return `<a href="${u}"${same ? "" : ' target="_blank" rel="noopener"'}>${title || u.replace(/^https?:\/\//, "")}</a>`;
      });
    d.innerHTML = (tools.length ? `<div class="tools">${tools.map((t) => `<span>🔧 ${esc(t.name)}</span>`).join("")}</div>` : "") + html;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }

  async function send(text) {
    if (!text.trim()) return;
    $(".sug").hidden = true;
    add("u", text);
    history.push({ role: "user", content: text });
    const w = add("b", T.wait);
    try {
      const r = await fetch(`${API}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: history.slice(-10) }) });
      const j = await r.json();
      w.remove();
      if (!r.ok) throw new Error(j.error || r.statusText);
      add("b", j.reply, j.tools);
      history.push({ role: "assistant", content: j.reply });
    } catch (e) {
      w.remove();
      history.pop();
      add("b", e.message);
    }
  }
  $("form").onsubmit = (e) => { e.preventDefault(); send(input.value); input.value = ""; };
  root.querySelectorAll(".sug button").forEach((b) => (b.onclick = () => send(b.textContent)));
})();
