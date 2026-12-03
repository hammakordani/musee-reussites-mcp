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
      badge: "🤖 Brancher ma propre IA (MCP)", screen: "Code écran", hint: "Donnez-le à votre IA : elle vous guidera ici, en direct.", off: "Écran hors ligne, reconnexion…", guide: "Votre guide IA", map: "Voir les IA dans le musée", hide: "Masquer", s: ["Prépare-moi une visite de 20 min sur l'espace pour ma famille", "Quels souvenirs du futur sont en train de s'effacer ?", "Réserve la nocturne de demain pour 3 personnes au nom de Sam"] },
    en: { open: "💬 Ask Nova", title: "Nova · AI guide from 2046", ph: "Ask your question…", send: "Send", wait: "Nova is searching the archives of the future…", close: "Close the guide",
      badge: "🤖 Connect my own AI (MCP)", screen: "Screen code", hint: "Give it to your AI and it will guide you here, live.", off: "Screen offline, reconnecting…", guide: "Your AI guide", map: "See the AIs in the museum", hide: "Hide", s: ["Plan a 20-minute space tour for my family", "Which memories of the future are fading?", "Book tomorrow's night visit for 3 people under the name Sam"] },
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
    .pair { padding: 8px 14px; font-size: 12px; color: #94a3b8; border-bottom: 1px solid #22d3ee33; }
    .pair a { color: #67e8f9; } .pair b { font: 700 15px ui-monospace, monospace; letter-spacing: .12em; color: #67e8f9; }
    .toast { position: fixed; left: 50%; bottom: 24px; transform: translateX(-50%); z-index: 2147483646; width: min(560px, calc(100vw - 24px)); display: flex; gap: 12px; align-items: flex-start; background: #070b1a; color: #e2e8f0; border: 1px solid #22d3ee; border-radius: 14px; padding: 14px 16px; font-size: 15px; line-height: 1.5; box-shadow: 0 10px 40px #000c; }
    .toast[hidden] { display: none; }
    .toast div { flex: 1; } .toast strong { display: block; font-size: 12px; color: #67e8f9; }
    .toast button { background: none; border: 0; color: #e2e8f0; font-size: 16px; cursor: pointer; }
    .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  </style>
  <button class="fab" type="button" aria-expanded="false" aria-controls="p">${T.open}</button>
  <section class="panel" id="p" hidden role="dialog" aria-labelledby="t">
    <header><h2 id="t">${T.title}</h2><button type="button" class="x" aria-label="${T.close}">✕</button></header>
    <div class="pair" hidden></div>
    <div class="log" aria-live="polite"></div>
    <div class="sug">${T.s.map((s) => `<button type="button">${s}</button>`).join("")}</div>
    <form><label class="sr" for="i">${T.ph}</label><input id="i" maxlength="500" autocomplete="off" placeholder="${T.ph}" required><button type="submit">${T.send}</button></form>
    <span class="badge"><a href="${API}/#/ia" target="_blank" rel="noopener">${T.badge}</a></span>
  </section>
  <div class="toast" role="status" hidden><div><strong>${T.guide}</strong><span></span></div><button type="button" aria-label="${T.hide}">✕</button></div>`;

  const $ = (s) => root.querySelector(s);
  const fab = $(".fab"), panel = $(".panel"), log = $(".log"), input = $("input");
  const turns = [];
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const open = () => { panel.hidden = false; fab.hidden = true; fab.setAttribute("aria-expanded", "true"); input.focus(); pair(); };
  const close = () => { panel.hidden = true; fab.hidden = false; fab.setAttribute("aria-expanded", "false"); fab.focus(); };
  fab.onclick = open;
  $(".x").onclick = close;
  root.addEventListener("keydown", (e) => e.key === "Escape" && close());

  // Pairing: the visitor's own AI (Claude, ChatGPT…) can open exhibits on this screen with the code.
  let screen, token = "", stream, retry = 3000;
  const toast = $(".toast");
  $(".toast button").onclick = () => (toast.hidden = true);
  function pair() {
    if (stream) return;
    stream = new EventSource(`${API}/api/screen?token=${token}`);
    const line = $(".pair");
    stream.addEventListener("code", (e) => {
      ({ code: screen, token } = JSON.parse(e.data));
      line.hidden = false;
      line.innerHTML = `${T.screen} <b>${esc(screen)}</b><br>${T.hint} <a href="${API}/#/plan" target="_blank" rel="noopener">${T.map}</a>`;
      retry = 3000;
    });
    stream.addEventListener("show", (e) => {
      const { exhibitId, comment } = JSON.parse(e.data);
      // Make room: close our panel and any exhibit the site still has open.
      if (!panel.hidden) close();
      document.querySelectorAll('#root [role="dialog"]').forEach((d) => d.click()); // a click on the backdrop closes it
      const hash = location.origin === API ? `#/expo/${exhibitId}` : `#exhibit=${exhibitId}`;
      if (location.hash === hash) history.replaceState(null, "", " "); // same exhibit again: let the site reopen it
      location.hash = hash;
      $(".toast span").textContent = comment;
      toast.hidden = false;
    });
    stream.onerror = () => {
      stream.close(); stream = null; screen = undefined;
      line.textContent = T.off;
      setTimeout(pair, retry);
      retry = Math.min(retry * 2, 60_000);
    };
  }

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
    turns.push({ role: "user", content: text });
    const w = add("b", T.wait);
    try {
      const r = await fetch(`${API}/api/chat`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ messages: turns.slice(-10), screen }) });
      const j = await r.json();
      w.remove();
      if (!r.ok) throw new Error(j.error || r.statusText);
      add("b", j.reply, j.tools);
      dispatchEvent(new Event("nova-reply")); // lets the host page refresh what the AI changed
      turns.push({ role: "assistant", content: j.reply });
    } catch (e) {
      w.remove();
      turns.pop();
      add("b", e.message);
    }
  }
  addEventListener("nova-open", open);
  $("form").onsubmit = (e) => { e.preventDefault(); send(input.value); input.value = ""; };
  root.querySelectorAll(".sug button").forEach((b) => (b.onclick = () => send(b.textContent)));
})();
