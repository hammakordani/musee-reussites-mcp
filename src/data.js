// Shared data layer for "Le musée des réussites de l'Humanité" (NDI 2026).
// The website REST API AND the MCP tools both call these functions,
// so the MCP server is genuinely plugged into the site (défi requirement).
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";

const DB_FILE = process.env.DB_FILE || "data/db.json";

const ROOMS = [
  { id: "sante", name: "Salle de la Santé", description: "Médecine, biologie, vaccins et soins." },
  { id: "espace", name: "Salle de l'Espace", description: "Exploration spatiale et astronomie." },
  { id: "climat", name: "Salle du Climat & de l'Énergie", description: "Énergies propres et réparation de la planète." },
  { id: "numerique", name: "Salle du Numérique", description: "Informatique, IA, communication." },
  { id: "societe", name: "Salle des Aventures Humaines", description: "Collectifs, solidarité, inclusion." },
];

const SEED_EXHIBITS = [
  { title: "Le smartphone tactile", year: 2007, room: "numerique", type: "passe", summary: "Un ordinateur de poche avec écran tactile qui a changé notre rapport à l'information.", tags: ["communication", "objet"] },
  { title: "CRISPR-Cas9, les ciseaux génétiques", year: 2012, room: "sante", type: "passe", summary: "Une méthode pour modifier précisément l'ADN, prix Nobel 2020 (Charpentier et Doudna).", tags: ["biologie", "nobel"] },
  { title: "La découverte du boson de Higgs", year: 2012, room: "espace", type: "passe", summary: "Le CERN confirme la particule qui explique la masse des autres particules.", tags: ["physique", "cern"] },
  { title: "Philae se pose sur une comète", year: 2014, room: "espace", type: "passe", summary: "Premier atterrissage d'un robot sur une comète (mission Rosetta, ESA).", tags: ["robot", "europe"] },
  { title: "Les ondes gravitationnelles", year: 2015, room: "espace", type: "passe", summary: "LIGO détecte les vibrations de l'espace-temps prédites par Einstein 100 ans plus tôt.", tags: ["physique", "einstein"] },
  { title: "La première photo d'un trou noir", year: 2019, room: "espace", type: "passe", summary: "Un réseau de télescopes de toute la planète photographie le trou noir de M87.", tags: ["collectif", "astronomie"] },
  { title: "AlphaFold prédit les protéines", year: 2020, room: "numerique", type: "passe", summary: "Une IA prédit la forme 3D des protéines et accélère la recherche médicale.", tags: ["ia", "biologie"] },
  { title: "Les vaccins à ARN messager", year: 2020, room: "sante", type: "passe", summary: "Des vaccins conçus en quelques semaines grâce à des décennies de recherche (Karikó, Weissman).", tags: ["vaccin", "nobel"] },
  { title: "Ingenuity vole sur Mars", year: 2021, room: "espace", type: "passe", summary: "Premier vol motorisé sur une autre planète.", tags: ["robot", "mars"] },
  { title: "L'ignition de la fusion nucléaire", year: 2022, room: "climat", type: "passe", summary: "Le NIF produit plus d'énergie de fusion que celle reçue par la cible.", tags: ["energie", "physique"] },
  { title: "Le traducteur universel de poche", year: 2031, room: "numerique", type: "futur", startMemory: 72, summary: "Des écouteurs qui traduisent en temps réel toutes les langues, même les langues des signes.", tags: ["accessibilite", "ia"] },
  { title: "Les océans sans plastique", year: 2035, room: "climat", type: "futur", startMemory: 41, summary: "Des enzymes et des collectifs de bénévoles ont nettoyé les grands gyres de déchets.", tags: ["collectif", "ocean"] },
  { title: "La première centrale à fusion commerciale", year: 2039, room: "climat", type: "futur", startMemory: 24, summary: "Une énergie abondante et bas carbone alimente une région entière.", tags: ["energie"] },
  { title: "Le vaccin universel contre la grippe", year: 2041, room: "sante", type: "futur", startMemory: 58, summary: "Une seule injection protège contre toutes les souches connues.", tags: ["vaccin"] },
  { title: "La Bibliothèque commune de l'Humanité", year: 2044, room: "societe", type: "futur", startMemory: 15, summary: "Tous les savoirs, libres et accessibles à toutes et tous, même hors ligne.", tags: ["savoir", "accessibilite"] },
  { title: "La Nuit de l'Info, 40e édition", year: 2046, room: "societe", type: "futur", startMemory: 88, summary: "Des Nuitudiants du monde entier codent ensemble pour le bien commun.", tags: ["collectif", "nuit-de-l-info"] },
];

function freshDb() {
  return {
    exhibits: SEED_EXHIBITS.map((e, i) => ({
      id: `exp-${String(i + 1).padStart(3, "0")}`,
      ...e,
      status: "expose",
      // Future exhibits are "memories of the future" that fade over time (subject twist).
      memory: e.type === "futur" ? e.startMemory ?? 100 : null,
      memoryUpdatedAt: new Date().toISOString(),
      testimonies: [],
    })),
    tours: [],
    bookings: [],
    proposals: [],
    auditLog: [],
  };
}

let db;
function load() {
  try {
    db = JSON.parse(readFileSync(DB_FILE, "utf8"));
  } catch {
    db = freshDb();
    save();
  }
}
function save() {
  const dir = DB_FILE.split("/").slice(0, -1).join("/");
  if (dir && !existsSync(dir)) mkdirSync(dir, { recursive: true });
  writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
}
load();

// --- Memory fading: future exhibits slowly lose their memory ---
const FADE_EVERY_MS = 5 * 60 * 1000; // -1 point every 5 minutes
function currentMemory(ex) {
  if (ex.memory == null) return null;
  const elapsed = Date.now() - new Date(ex.memoryUpdatedAt).getTime();
  return Math.max(0, ex.memory - Math.floor(elapsed / FADE_EVERY_MS));
}
function view(ex) {
  const memory = currentMemory(ex);
  const out = { ...ex, memory, roomName: ROOMS.find((r) => r.id === ex.room)?.name };
  if (memory != null && memory < 30) out.summary = blur(ex.summary, memory);
  return out;
}
// Fading memory: the text gets partially erased when the memory is weak.
function blur(text, memory) {
  const keep = memory / 30;
  return text
    .split(" ")
    .map((w, i) => ((i * 7919) % 100) / 100 < keep ? w : "…")
    .join(" ");
}

// ---------------- Read ----------------
export function listRooms() {
  return ROOMS.map((r) => ({ ...r, exhibitCount: db.exhibits.filter((e) => e.room === r.id && e.status === "expose").length }));
}

export function searchExhibits({ query = "", room, type, fromYear, toYear, limit = 10 } = {}) {
  const q = query.toLowerCase();
  return db.exhibits
    .filter((e) => e.status === "expose")
    .filter((e) => !room || e.room === room)
    .filter((e) => !type || e.type === type)
    .filter((e) => !fromYear || e.year >= fromYear)
    .filter((e) => !toYear || e.year <= toYear)
    .filter((e) => !q || [e.title, e.summary, ...e.tags].join(" ").toLowerCase().includes(q))
    .sort((a, b) => a.year - b.year)
    .slice(0, limit)
    .map((e) => {
      const v = view(e);
      return { id: v.id, title: v.title, year: v.year, room: v.room, type: v.type, memory: v.memory };
    });
}

export function getExhibit(id) {
  const e = db.exhibits.find((x) => x.id === id);
  return e ? view(e) : null;
}

export function getTour(id) {
  return db.tours.find((t) => t.id === id) ?? null;
}

export function listProposals(status = "en_attente") {
  return db.proposals.filter((p) => p.status === status);
}

// Public audit view: personal data masked (RGPD), only what's needed to show the AI's actions.
const PERSONAL = new Set(["name", "author", "testimony", "summary"]);
const mask = (v) => (typeof v === "string" && v.length > 1 ? v[0] + "•".repeat(Math.min(6, v.length - 1)) : v);
export function getAuditLog(limit = 50) {
  return db.auditLog
    .slice(-limit)
    .reverse()
    .map((e) => ({ ...e, args: Object.fromEntries(Object.entries(e.args || {}).map(([k, v]) => [k, PERSONAL.has(k) ? mask(v) : v])) }));
}

export function stats() {
  return {
    exhibits: db.exhibits.filter((e) => e.status === "expose").length,
    tours: db.tours.length,
    bookings: db.bookings.length,
    pendingProposals: db.proposals.filter((p) => p.status === "en_attente").length,
    fadingMemories: db.exhibits.filter((e) => e.status === "expose" && currentMemory(e) != null && currentMemory(e) < 50).length,
  };
}

// ---------------- Write ----------------
const PROFILES = {
  famille: { perStop: 4, tone: "simple et ludique, pour les enfants" },
  standard: { perStop: 6, tone: "clair et vivant" },
  expert: { perStop: 9, tone: "détaillé et précis" },
  falc: { perStop: 5, tone: "Facile À Lire et à Comprendre : phrases courtes, mots simples" },
};

export function createTour({ interests = [], durationMinutes = 30, profile = "standard", accessibility = [] }) {
  const p = PROFILES[profile] ?? PROFILES.standard;
  const maxStops = Math.max(2, Math.min(12, Math.floor(durationMinutes / p.perStop)));
  const terms = interests.map((i) => i.toLowerCase());
  const scored = db.exhibits
    .filter((e) => e.status === "expose")
    .map((e) => {
      const hay = [e.title, e.summary, e.room, ...e.tags].join(" ").toLowerCase();
      return { e, score: terms.reduce((s, t) => s + (hay.includes(t) ? 1 : 0), 0) + Math.random() * 0.1 };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, maxStops)
    .map((x) => x.e)
    .sort((a, b) => a.year - b.year); // chronological walk from 2006 to 2046
  const tour = {
    id: `visite-${randomUUID().slice(0, 6)}`,
    createdAt: new Date().toISOString(),
    profile,
    tone: p.tone,
    accessibility,
    durationMinutes,
    stops: scored.map((e, i) => ({ order: i + 1, exhibitId: e.id, title: e.title, year: e.year, room: e.room, minutes: p.perStop })),
  };
  db.tours.push(tour);
  save();
  return tour;
}

export function bookVisit({ name, date, slot, people, tourId, accessibility = [] }) {
  const d = new Date(date + "T23:59:59Z");
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== date) return { error: `Date invalide : ${date}.` };
  if (d < new Date()) return { error: "Impossible de réserver dans le passé (même en revenant de 2046 😉)." };
  if (d > new Date(Date.now() + 365 * 864e5)) return { error: "Réservations ouvertes sur 12 mois maximum." };
  const sameSlot = db.bookings.filter((b) => b.date === date && b.slot === slot).reduce((s, b) => s + b.people, 0);
  const CAPACITY = 30;
  if (sameSlot + people > CAPACITY) return { error: `Créneau complet (${CAPACITY - sameSlot} places restantes).` };
  const booking = {
    id: `resa-${randomUUID().slice(0, 6)}`,
    name,
    date,
    slot,
    people,
    tourId: tourId ?? null,
    accessibility,
    createdAt: new Date().toISOString(),
  };
  db.bookings.push(booking);
  save();
  return booking;
}

export function proposeExhibit({ title, year, room, summary, author }) {
  const proposal = {
    id: `prop-${randomUUID().slice(0, 6)}`,
    title,
    year,
    room,
    summary,
    author,
    status: "en_attente",
    createdAt: new Date().toISOString(),
  };
  db.proposals.push(proposal);
  save();
  return proposal;
}

export function restoreMemory({ exhibitId, testimony, author }) {
  const e = db.exhibits.find((x) => x.id === exhibitId);
  if (!e) return { error: "Exposition introuvable." };
  if (e.memory == null) return { error: "Cette exposition parle du passé : sa mémoire ne s'efface pas." };
  const before = currentMemory(e);
  const gain = Math.min(40, 10 + Math.floor(testimony.length / 10));
  e.memory = Math.min(100, before + gain);
  e.memoryUpdatedAt = new Date().toISOString();
  e.testimonies.push({ author, testimony, at: e.memoryUpdatedAt });
  save();
  return { exhibitId, title: e.title, before, after: e.memory };
}

// Curator-only (sensitive) actions, executed after human confirmation.
export function approveProposal(id) {
  const p = db.proposals.find((x) => x.id === id && x.status === "en_attente");
  if (!p) return null;
  p.status = "acceptee";
  const ex = {
    id: `exp-${String(db.exhibits.length + 1).padStart(3, "0")}`,
    title: p.title,
    year: p.year,
    room: p.room,
    type: p.year > 2026 ? "futur" : "passe",
    summary: p.summary,
    tags: ["proposition-visiteur"],
    status: "expose",
    memory: p.year > 2026 ? 100 : null,
    memoryUpdatedAt: new Date().toISOString(),
    testimonies: [],
    proposedBy: p.author,
  };
  db.exhibits.push(ex);
  save();
  return ex;
}

export function archiveExhibit(id) {
  const e = db.exhibits.find((x) => x.id === id && x.status === "expose");
  if (!e) return null;
  e.status = "archive";
  save();
  return e;
}

export function audit(entry) {
  db.auditLog.push({ at: new Date().toISOString(), ...entry });
  if (db.auditLog.length > 1000) db.auditLog.shift();
  save();
}

export const ROOM_IDS = ROOMS.map((r) => r.id);
