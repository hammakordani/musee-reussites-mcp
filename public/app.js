// Front-end of the museum. Vanilla JS, hash router, every user-provided string escaped.
const $ = (s, el = document) => el.querySelector(s);
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const api = async (path, opts) => {
  const r = await fetch(path, opts && { ...opts, headers: { "Content-Type": "application/json" } });
  if (!r.ok) throw Object.assign(new Error((await r.json().catch(() => ({}))).error || r.statusText), { status: r.status });
  return r.json();
};
const main = $("#main");
let config = { chat: false, mcpUrl: location.origin + "/mcp" };
let refreshTimer;

// ---------------- Accessibility toggles (remembered per visitor) ----------------
for (const [id, cls] of [["btn-text", "big"], ["btn-dys", "dys"]]) {
  const btn = $("#" + id);
  const apply = (on) => { document.documentElement.classList.toggle(cls, on); btn.setAttribute("aria-pressed", on); };
  try { apply(localStorage.getItem(cls) === "1"); } catch {}
  btn.onclick = () => { const on = btn.getAttribute("aria-pressed") !== "true"; apply(on); try { localStorage.setItem(cls, on ? "1" : "0"); } catch {} };
}

// ---------------- Components ----------------
const typeTag = (t) => `<span class="tag ${t}">${t === "futur" ? "Souvenir du futur" : "Réussite réelle"}</span>`;
const memoryBar = (m) =>
  m == null ? "" : `<div class="memory"><span class="meta">Mémoire : ${m}%${m < 50 ? " — en train de s'effacer…" : ""}</span>
  <div class="memory-bar" role="progressbar" aria-label="Mémoire du souvenir" aria-valuenow="${m}" aria-valuemin="0" aria-valuemax="100"><span style="width:${m}%"></span></div></div>`;
const card = (e) => `<li class="card">
  <a class="stretch" href="#/expo/${esc(e.id)}"><h3>${esc(e.title)}</h3></a>
  <div>${typeTag(e.type)} <span class="meta">${esc(e.yearLabel ?? e.year)}</span></div>
  ${memoryBar(e.memory)}
</li>`;

// ---------------- Pages ----------------
const pages = {
  async "/"() {
    const [stats, fading] = await Promise.all([api("/api/stats"), api("/api/exhibits?type=futur")]);
    fading.sort((a, b) => a.memory - b.memory);
    return `<section class="hero">
      <p class="meta">Nuit de l'Info 2026 · 20ᵉ édition</p>
      <h1>Le musée des réussites de l'Humanité</h1>
      <p class="lead">Vous revenez de 2046. Vous avez vu ce que l'Humanité a réussi entre 2006 et 2046 : inventions, découvertes, aventures collectives.
      Ce musée les expose avant que vos <strong>souvenirs du futur</strong> ne s'effacent. Il se visite à pied… ou avec une IA.</p>
      <p><a class="btn primary" href="#/salles">Entrer dans le musée</a> <button class="btn" type="button" data-open-chat>💬 Visite guidée avec Nova</button></p>
      <div class="stats">
        <div class="stat"><b>${stats.exhibits}</b>expositions</div>
        <div class="stat"><b>${stats.tours}</b>visites créées</div>
        <div class="stat"><b>${stats.bookings}</b>réservations</div>
        <div class="stat"><b>${stats.fadingMemories}</b>souvenirs qui s'effacent</div>
      </div>
    </section>
    <h2>Souvenirs du futur à sauver</h2>
    <ul class="grid">${fading.slice(0, 6).map(card).join("")}</ul>`;
  },

  async "/salles"() {
    const rooms = await api("/api/rooms");
    return `<h1>Les salles</h1><ul class="grid">${rooms
      .map((r) => `<li class="card"><a class="stretch" href="#/salle/${esc(r.id)}"><h3>${esc(r.name)}</h3></a><p>${esc(r.description)}</p><span class="meta">${r.exhibitCount} expositions</span></li>`)
      .join("")}</ul>`;
  },

  async "/salle/:id"(id) {
    const [rooms, list] = await Promise.all([api("/api/rooms"), api(`/api/exhibits?room=${encodeURIComponent(id)}`)]);
    const room = rooms.find((r) => r.id === id);
    if (!room) return notFound();
    return `<p><a href="#/salles">← Toutes les salles</a></p><h1>${esc(room.name)}</h1><p class="lead">${esc(room.description)}</p><ul class="grid">${list.map(card).join("")}</ul>`;
  },

  async "/frise"() {
    const list = await api("/api/exhibits");
    let nowShown = false;
    const items = list.map((e) => {
      let marker = "";
      if (!nowShown && e.year > 2026) { nowShown = true; marker = `<li class="now">2026 — vous êtes ici (et vous revenez du futur)</li>`; }
      return `${marker}<li class="${e.type}"><strong>${esc(e.year)}</strong> — <a href="#/expo/${esc(e.id)}">${esc(e.title)}</a></li>`;
    });
    return `<h1>Frise 2006 → 2046</h1><ol class="timeline">${items.join("")}</ol>`;
  },

  async "/expo/:id"(id) {
    let e;
    try { e = await api(`/api/exhibits/${encodeURIComponent(id)}`); } catch { return notFound(); }
    const fading = e.memory != null && e.memory < 30;
    return `<p><a href="#/salle/${esc(e.room)}">← ${esc(e.roomName)}</a></p>
      <article class="panel">
        <h1>${esc(e.title)}</h1>
        <p>${typeTag(e.type)} <span class="meta">${esc(e.yearLabel ?? e.year)} · ${esc(e.roomName)}${e.proposedBy ? ` · proposé par ${esc(e.proposedBy)}` : ""}</span></p>
        ${memoryBar(e.memory)}
        <p class="${fading ? "fading" : ""}" style="font-size:1.15rem"><strong>${esc(e.summary)}</strong></p>
        <p class="${fading ? "fading" : ""}">${esc(e.details)}</p>
        ${e.facts?.length ? `<ul>${e.facts.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : ""}
        ${e.museumUrl ? `<p><a class="btn primary" href="${esc(e.museumUrl)}">Voir dans le musée ↗</a></p>` : ""}
        ${e.testimonies?.length ? `<h2>Témoignages de voyageurs</h2><ul>${e.testimonies.map((t) => `<li>« ${esc(t.testimony)} » — <em>${esc(t.author)}</em></li>`).join("")}</ul>` : ""}
      </article>
      ${e.memory != null ? `<section class="panel"><h2>Restaurer ce souvenir</h2>
        <form class="inline" id="mem-form">
          <label for="mem-t">Que vous rappelez-vous de cette réussite ?</label>
          <textarea id="mem-t" required minlength="10" maxlength="300" rows="3"></textarea>
          <label for="mem-a">Votre prénom</label>
          <input id="mem-a" required minlength="2" maxlength="40">
          <button class="btn primary" type="submit">Raconter mon souvenir</button>
          <p id="mem-msg" role="status"></p>
        </form></section>` : ""}`;
  },

  async "/visite/:id"(id) {
    let t;
    try { t = await api(`/api/tours/${encodeURIComponent(id)}`); } catch { return notFound(); }
    return `<h1>Votre visite guidée</h1>
      <p class="lead">Parcours ${esc(t.profile)} · ${esc(t.durationMinutes)} min${t.accessibility.length ? " · adapté : " + t.accessibility.map(esc).join(", ") : ""}. Lien à partager : <code>${esc(location.href)}</code></p>
      <ol class="timeline">${t.stops.map((s) => `<li><strong>${esc(s.year)}</strong> — <a href="#/expo/${esc(s.exhibitId)}">${esc(s.title)}</a> <span class="meta">(${esc(s.minutes)} min)</span></li>`).join("")}</ol>`;
  },

  async "/ia"() {
    const url = config.mcpUrl;
    return `<h1>Visiter le musée avec une IA</h1>
      <p class="lead">Ce musée expose un <strong>serveur MCP</strong> (Model Context Protocol). N'importe quel assistant compatible — Claude, ChatGPT, Copilot, Cursor, un modèle local — peut chercher dans les collections, créer une visite, réserver ou restaurer un souvenir, en langage naturel.</p>
      <div class="panel"><h2>Adresse du serveur</h2><pre>${esc(url)}</pre>
      <p>Transport : <strong>Streamable HTTP</strong> · Authentification : en-tête <code>Authorization: Bearer &lt;clé&gt;</code>. Clé visiteur de démonstration : voir le README du dépôt.</p></div>
      <div class="panel"><h2>Brancher Claude Desktop / Cursor / VS Code</h2>
      <pre>{
  "mcpServers": {
    "musee": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "${esc(url)}",
               "--header", "Authorization:Bearer CLE_VISITEUR"]
    }
  }
}</pre>
      <p>Ou testez sans IA avec l'inspecteur officiel : <code>npx @modelcontextprotocol/inspector</code> → Streamable HTTP → <code>${esc(url)}</code>.</p></div>
      <div class="panel"><h2>Les outils</h2><table>
        <thead><tr><th>Outil</th><th>Ce qu'il fait</th><th>Type</th></tr></thead><tbody>
        <tr><td><code>list_rooms</code></td><td>Liste les salles thématiques</td><td>Lecture</td></tr>
        <tr><td><code>search_exhibits</code></td><td>Cherche par mot-clé, salle, période, passé/futur</td><td>Lecture</td></tr>
        <tr><td><code>get_exhibit</code></td><td>Fiche complète, témoignages, niveau de mémoire</td><td>Lecture</td></tr>
        <tr><td><code>create_guided_tour</code></td><td>Crée une visite personnalisée (famille, expert, FALC, accessibilité)</td><td>Action</td></tr>
        <tr><td><code>book_visit</code></td><td>Réserve un créneau (30 places max)</td><td>Action</td></tr>
        <tr><td><code>propose_exhibit</code></td><td>Propose une réussite (file de modération)</td><td>Action</td></tr>
        <tr><td><code>restore_memory</code></td><td>Restaure un souvenir du futur grâce à un témoignage</td><td>Action</td></tr>
        <tr><td><code>approve_proposal</code>, <code>archive_exhibit</code></td><td>Conservateurs uniquement, confirmation humaine obligatoire</td><td>Sensible</td></tr>
      </tbody></table></div>
      <div class="panel"><h2>Sécurité</h2><ul>
        <li><strong>Authentification + moindre privilège</strong> : clé visiteur ≠ clé conservateur ; les outils sensibles n'existent même pas pour un visiteur.</li>
        <li><strong>Validation des entrées</strong> : chaque paramètre est typé et borné (zod).</li>
        <li><strong>Confirmation humaine</strong> : fenêtre native du client (élicitation MCP) ou code à usage unique que l'humain doit recopier.</li>
        <li><strong>Anti-injection de prompt</strong> : les textes des visiteurs sont balisés comme données non fiables et les tentatives sont signalées.</li>
        <li><strong>Limitation de débit</strong> et <strong>journal d'audit</strong> public : <a href="#/coulisses">voir les coulisses</a>.</li>
      </ul></div>`;
  },

  async "/coulisses"() {
    const [stats, log] = await Promise.all([api("/api/stats"), api("/api/audit")]);
    clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => location.hash === "#/coulisses" && render(true), 3000);
    return `<h1>Coulisses : ce que font les IA en direct</h1>
      <p class="lead">Chaque appel d'outil MCP est journalisé. Cette page se met à jour toutes les 3 secondes.</p>
      <div class="stats"><div class="stat"><b>${stats.exhibits}</b>expositions</div><div class="stat"><b>${stats.tours}</b>visites</div><div class="stat"><b>${stats.bookings}</b>réservations</div><div class="stat"><b>${stats.pendingProposals}</b>propositions à modérer</div></div>
      <div class="panel" style="overflow-x:auto"><table><thead><tr><th>Heure</th><th>Rôle</th><th>Outil</th><th>Paramètres</th><th>Résultat</th></tr></thead><tbody>
      ${log.map((l) => `<tr><td>${esc(new Date(l.at).toLocaleTimeString("fr-FR"))}</td><td>${esc(l.role)}</td><td><code>${esc(l.tool)}</code></td><td><code>${esc(JSON.stringify(l.args).slice(0, 160))}</code></td><td class="${l.ok ? "ok" : "ko"}">${l.ok ? "✔ ok" : "✖ refusé"}</td></tr>`).join("") || `<tr><td colspan="5">Aucun appel pour l'instant. Demandez quelque chose à Nova !</td></tr>`}
      </tbody></table></div>`;
  },
};

const notFound = () => `<h1>Salle introuvable</h1><p>Ce souvenir s'est peut-être déjà effacé… <a href="#/">Retour à l'accueil</a></p>`;

async function render(silent = false) {
  const path = location.hash.slice(1) || "/";
  let html;
  for (const [pattern, fn] of Object.entries(pages)) {
    const re = new RegExp("^" + pattern.replace(/:\w+/g, "([^/]+)") + "$");
    const m = path.match(re);
    if (m) { try { html = await fn(...m.slice(1).map(decodeURIComponent)); } catch (e) { html = `<h1>Oups</h1><p>${esc(e.message)}</p>`; } break; }
  }
  main.innerHTML = html ?? notFound();
  document.querySelectorAll(".top nav a").forEach((a) => (path.startsWith(a.getAttribute("href").slice(1)) ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  const title = $("h1", main)?.textContent;
  document.title = title ? `${title} — Musée des réussites` : "Musée des réussites de l'Humanité";
  if (!silent) main.focus();
  bindPage();
}

function bindPage() {
  main.querySelectorAll("[data-open-chat]").forEach((b) => (b.onclick = openChat));
  const f = $("#mem-form");
  if (f) f.onsubmit = async (ev) => {
    ev.preventDefault();
    const id = location.hash.split("/").pop();
    try {
      const r = await api(`/api/exhibits/${encodeURIComponent(id)}/memory`, { method: "POST", body: JSON.stringify({ testimony: $("#mem-t").value, author: $("#mem-a").value }) });
      $("#mem-msg").textContent = `Merci ! Mémoire : ${r.before}% → ${r.after}%`;
      setTimeout(() => render(true), 1200);
    } catch (e) { $("#mem-msg").textContent = e.message; }
  };
}

// ---------------- Chat with Nova (Claude + our MCP server) ----------------
const chat = $("#chat"), fab = $("#chat-open"), log = $("#chat-log");
const history = [];
function openChat() { chat.hidden = false; fab.hidden = true; fab.setAttribute("aria-expanded", "true"); $("#chat-input").focus(); }
fab.onclick = openChat;
$("#chat-close").onclick = () => { chat.hidden = true; fab.hidden = false; fab.setAttribute("aria-expanded", "false"); fab.focus(); };
document.addEventListener("keydown", (e) => e.key === "Escape" && !chat.hidden && $("#chat-close").click());

function addMsg(role, textContent, tools = []) {
  const div = document.createElement("div");
  div.className = `msg ${role}`;
  if (tools.length) div.innerHTML = `<div class="tools" aria-label="Outils utilisés">${tools.map((t) => `<span>🔧 ${esc(t.name)}</span>`).join("")}</div>`;
  const p = document.createElement("div");
  // Turn museum links into real links, everything else stays plain text.
  p.innerHTML = esc(textContent)
    .replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>") // minimal Markdown, applied AFTER escaping
    .replace(/`(exp-\d{3})`/g, '<a href="#/expo/$1"><code>$1</code></a>')
    .replace(/`([^`\n]+)`/g, "<code>$1</code>")
    .replace(/(^|\s)\((exp-\d{3})\)/g, '$1(<a href="#/expo/$2">$2</a>)')
    .replace(/(https?:\/\/[^\s<)]+?)([.,;!?]?)(?=\s|$|<)/g, (m, u, punct) => `<a href="${u}">${u}</a>${punct}`);
  div.appendChild(p);
  log.appendChild(div);
  log.scrollTop = log.scrollHeight;
  return div;
}

async function send(text) {
  if (!text.trim()) return;
  $("#chat-suggest").hidden = true;
  addMsg("user", text);
  history.push({ role: "user", content: text });
  const wait = addMsg("bot", "Nova consulte les archives du futur…");
  try {
    const r = await api("/api/chat", { method: "POST", body: JSON.stringify({ messages: history }) });
    wait.remove();
    addMsg("bot", r.reply, r.tools);
    history.push({ role: "assistant", content: r.reply });
    if (r.tools.some((t) => !["list_rooms", "search_exhibits", "get_exhibit"].includes(t.name))) render(true); // site reflects AI actions live
  } catch (e) {
    wait.remove();
    history.pop();
    addMsg("bot", e.status === 503 ? "Nova n'est pas branchée sur ce serveur. Vous pouvez la remplacer par votre propre IA : voir « Visiter avec une IA »." : e.message);
  }
}
$("#chat-form").onsubmit = (e) => { e.preventDefault(); const i = $("#chat-input"); send(i.value); i.value = ""; };
$("#chat-suggest").querySelectorAll("button").forEach((b) => (b.onclick = () => send(b.textContent)));

// ---------------- Boot ----------------
api("/api/config").then((c) => { config = c; if (c.repo) $("#repo-link").href = c.repo; }).catch(() => {}).finally(() => { window.addEventListener("hashchange", () => render()); render(true); });
