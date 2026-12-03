// Shared data layer. The CONTENT comes from the team's national-subject site
// (humanity-museum-2046, imported by scripts/sync-museum.mjs into museum/content.json),
// so the MCP tools serve exactly the rooms and exhibits visitors see on that site.
// Dynamic state (memories, testimonies, tours, bookings, proposals, audit) lives in data/db.json.
import { randomUUID, createHash } from "node:crypto";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { looksLikeInjection } from "./security.js";

const DB_FILE = process.env.DB_FILE || "data/db.json";
const content = JSON.parse(readFileSync(new URL("../museum/content.json", import.meta.url), "utf8"));
export const MUSEUM_SITE = (process.env.MUSEUM_SITE_URL || content.site).replace(/\/$/, "");

// ---------------- Catalogue built from the national-subject site ----------------
const FUTURE_ROOM = {
  id: "galerie-futur",
  name: "Galerie du Futur",
  nameEn: "Future Gallery",
  description: "Concepts imaginés pour 2044-2046 : hologrammes, transports, villes vivantes, robots empathiques.",
};
const ROOMS = [
  ...content.rooms.map((r) => ({
    id: r.id,
    name: cap(r.title.fr),
    nameEn: cap(r.title.en),
    description: r.description.fr,
    curatorNote: r.curatorNote?.fr,
  })),
  FUTURE_ROOM,
];
function cap(s) {
  return s.charAt(0) + s.slice(1).toLowerCase();
}
const firstYear = (y) => Number(String(y).match(/\d{4}/)?.[0] ?? 2026);
const isFuture = (era) => era === "future";

const CATALOGUE = [
  ...content.rooms.flatMap((r) =>
    r.exhibits.map((e) => ({
      id: e.id,
      kind: "exposition",
      room: r.id,
      year: firstYear(e.year),
      yearLabel: e.year,
      type: isFuture(e.era) ? "futur" : "passe",
      title: e.title.fr,
      titleEn: e.title.en,
      summary: e.tagline.fr,
      summaryEn: e.tagline.en,
      details: `${e.description.fr} ${e.breakthrough?.fr ?? ""}`.trim(),
      detailsEn: `${e.description.en} ${e.breakthrough?.en ?? ""}`.trim(),
      facts: e.specs?.map((s) => `${s.label.fr} : ${s.value}`) ?? [],
      section: "rooms",
    }))
  ),
  ...content.timeline.map((t) => ({
    id: t.id,
    kind: "frise",
    room: t.category,
    year: t.year,
    yearLabel: String(t.year),
    type: isFuture(t.era) ? "futur" : "passe",
    title: t.title.fr,
    titleEn: t.title.en,
    summary: t.summary.fr,
    summaryEn: t.summary.en,
    details: t.details?.fr ?? "",
    detailsEn: t.details?.en ?? "",
    facts: [t.impactMetric?.fr, t.origin?.fr && `Origine : ${t.origin.fr}`].filter(Boolean),
    section: "timeline",
  })),
  ...content.future.map((f) => ({
    id: f.id,
    kind: "concept",
    room: FUTURE_ROOM.id,
    year: firstYear(f.year),
    yearLabel: f.year,
    type: "futur",
    title: f.title.fr,
    titleEn: f.title.en,
    summary: f.subtitle.fr,
    summaryEn: f.subtitle.en,
    details: `${f.description.fr} ${f.howItWorks?.fr ?? ""}`.trim(),
    detailsEn: `${f.description.en} ${f.howItWorks?.en ?? ""}`.trim(),
    facts: [f.specBadge?.fr, `Score d'impact : ${f.impactScore}/100`].filter(Boolean),
    section: "future-gallery",
  })),
];
for (const e of CATALOGUE) e.tags = [e.room, e.kind, e.type];

// ---------------- Text matching (accents ignored, whole-word starts, everyday words -> room) ----------------
const fold = (t) => String(t ?? "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
const ROOM_WORDS = {
  ai: ["ia", "ai", "intelligence artificielle", "artificial intelligence"],
  robotics: ["robot", "robots", "robotique", "robotics"],
  space: ["espace", "spatial", "space", "astronomie", "planetes"],
  medicine: ["sante", "medecine", "medical", "health", "medicine"],
  energy: ["energie", "ecologie", "environnement", "climat", "energy", "climate"],
  "galerie-futur": ["futur", "future"],
};
function matches(e, term) {
  const t = fold(term).trim();
  if (!t) return true;
  if (ROOM_WORDS[e.room]?.includes(t)) return true;
  const hay = ` ${fold([e.id, e.title, e.titleEn, e.summary, e.summaryEn, e.details, e.detailsEn, ...e.tags].join(" ")).replace(/[^a-z0-9]+/g, " ")} `;
  return t.replace(/[^a-z0-9]+/g, " ").split(" ").filter(Boolean).every((w) => hay.includes(w.length < 4 ? ` ${w} ` : ` ${w.replace(/s$/, "")}`));
}

// Future items start with different memory levels (stable per id) so some are already fading.
const seedMemory = (id) => 15 + (createHash("sha1").update(id).digest()[0] % 76);

// ---------------- Persistence of dynamic state ----------------
function freshDb() {
  return { memory: {}, testimonies: {}, archived: [], extraExhibits: [], tours: [], bookings: [], proposals: [], auditLog: [] };
}
let db;
function load() {
  try {
    db = { ...freshDb(), ...JSON.parse(readFileSync(DB_FILE, "utf8")) };
    if (!db.memory) throw new Error("old format");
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

const allExhibits = () => [...CATALOGUE, ...db.extraExhibits].filter((e) => !db.archived.includes(e.id));
const findExhibit = (id) => allExhibits().find((e) => e.id === id);

// ---------------- Memory fading (subject twist: "vos souvenirs du futur s'effacent") ----------------
const FADE_EVERY_MS = 5 * 60 * 1000; // -1 point every 5 minutes
function memState(e) {
  if (e.type !== "futur") return null;
  return (db.memory[e.id] ??= { value: seedMemory(e.id), at: new Date().toISOString() });
}
function currentMemory(e) {
  const m = memState(e);
  if (!m) return null;
  return Math.max(0, m.value - Math.floor((Date.now() - new Date(m.at).getTime()) / FADE_EVERY_MS));
}
function blur(text, memory) {
  const keep = memory / 30;
  return text
    .split(" ")
    .map((w, i) => (((i * 7919) % 100) / 100 < keep ? w : "…"))
    .join(" ");
}
const museumLink = (e) => (e.section ? `${MUSEUM_SITE}/#exhibit=${e.id}` : null);
function view(e, lang = "fr") {
  const memory = currentMemory(e);
  const en = lang === "en";
  const out = {
    id: e.id,
    kind: e.kind,
    title: en ? e.titleEn ?? e.title : e.title,
    year: e.year,
    yearLabel: e.yearLabel,
    type: e.type,
    room: e.room,
    roomName: (en ? ROOMS.find((r) => r.id === e.room)?.nameEn : ROOMS.find((r) => r.id === e.room)?.name) ?? e.room,
    summary: en ? e.summaryEn ?? e.summary : e.summary,
    details: en ? e.detailsEn ?? e.details : e.details,
    facts: e.facts,
    memory,
    testimonies: db.testimonies[e.id] ?? [],
    museumUrl: museumLink(e),
    proposedBy: e.proposedBy,
    status: "expose",
  };
  if (memory != null && memory < 30) {
    out.summary = blur(out.summary, memory);
    out.details = blur(out.details, memory);
  }
  return out;
}

// ---------------- Read ----------------
export function listRooms() {
  return ROOMS.map((r) => ({ ...r, exhibitCount: allExhibits().filter((e) => e.room === r.id).length }));
}

export function searchExhibits({ query = "", room, type, fromYear, toYear, limit = 10 } = {}) {
  return allExhibits()
    .filter((e) => !room || e.room === room)
    .filter((e) => !type || e.type === type)
    .filter((e) => !fromYear || e.year >= fromYear)
    .filter((e) => !toYear || e.year <= toYear)
    .filter((e) => matches(e, query))
    .sort((a, b) => a.year - b.year)
    .slice(0, limit)
    .map((e) => ({ id: e.id, title: e.title, year: e.year, yearLabel: e.yearLabel, room: e.room, type: e.type, memory: currentMemory(e) }));
}

export function getExhibit(id, lang = "fr") {
  const e = findExhibit(id);
  return e ? view(e, lang) : null;
}

export function getTour(id) {
  return db.tours.find((t) => t.id === id) ?? null;
}

export function listProposals(status = "en_attente") {
  return db.proposals.filter((p) => p.status === status);
}

// Public audit view: personal data masked (RGPD), only what's needed to show the AI's actions.
const PERSONAL = new Set(["name", "author", "testimony", "title", "summary", "code", "comment"]);
const mask = (v) => (typeof v === "string" && v.length > 1 ? v[0] + "•".repeat(Math.min(6, v.length - 1)) : v);
export function getAuditLog(limit = 50) {
  return db.auditLog
    .slice(-limit)
    .reverse()
    .map((e) => ({ ...e, args: Object.fromEntries(Object.entries(e.args || {}).map(([k, v]) => [k, PERSONAL.has(k) ? mask(v) : v])) }));
}

export function stats() {
  const list = allExhibits();
  return {
    exhibits: list.length,
    tours: db.tours.length,
    bookings: db.bookings.length,
    pendingProposals: db.proposals.filter((p) => p.status === "en_attente").length,
    fadingMemories: list.filter((e) => (currentMemory(e) ?? 100) < 50).length,
    testimonies: Object.values(db.testimonies).reduce((s, t) => s + t.length, 0),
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
  const scored = allExhibits().map((e) => ({
    e,
    hits: interests.filter((t) => t && matches(e, t)).length,
    bonus: (e.kind === "exposition" ? 0.5 : 0) + Math.random() * 0.4,
  }));
  // Stay on topic when the museum has enough to show about it.
  const onTopic = scored.filter((x) => x.hits);
  const stops = (onTopic.length >= 2 ? onTopic : scored)
    .sort((a, b) => b.hits + b.bonus - a.hits - a.bonus)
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
    stops: stops.map((e, i) => ({ order: i + 1, exhibitId: e.id, title: e.title, year: e.yearLabel, room: e.room, minutes: p.perStop, museumUrl: museumLink(e) })),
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
  const booking = { id: `resa-${randomUUID().slice(0, 6)}`, name, date, slot, people, tourId: tourId ?? null, accessibility, createdAt: new Date().toISOString() };
  db.bookings.push(booking);
  save();
  return booking;
}

export function proposeExhibit({ title, year, room, summary, author }) {
  const proposal = { id: `prop-${randomUUID().slice(0, 6)}`, title, year, room, summary, author, status: "en_attente", createdAt: new Date().toISOString() };
  db.proposals.push(proposal);
  save();
  return proposal;
}

export function restoreMemory({ exhibitId, testimony, author }) {
  const e = findExhibit(exhibitId);
  if (!e) return { error: "Exposition introuvable." };
  if (e.type !== "futur") return { error: "Cette exposition parle du passé : sa mémoire ne s'efface pas." };
  // Testimonies are public and read by AIs: suspicious ones are refused.
  if (looksLikeInjection(`${testimony} ${author}`)) return { error: "Témoignage refusé : il ressemble à une instruction pour une IA, pas à un souvenir." };
  const before = currentMemory(e);
  const gain = Math.min(40, 10 + Math.floor(testimony.length / 10));
  const after = Math.min(100, before + gain);
  db.memory[e.id] = { value: after, at: new Date().toISOString() };
  (db.testimonies[e.id] ??= []).push({ author, testimony, at: new Date().toISOString() });
  save();
  return { exhibitId, title: e.title, before, after };
}

// Curator-only (sensitive) actions, executed after human confirmation.
export function approveProposal(id) {
  const p = db.proposals.find((x) => x.id === id && x.status === "en_attente");
  if (!p) return null;
  p.status = "acceptee";
  const ex = {
    id: `visiteur-${p.id.slice(5)}`,
    kind: "proposition",
    room: p.room,
    year: p.year,
    yearLabel: String(p.year),
    type: p.year > 2026 ? "futur" : "passe",
    title: p.title,
    summary: p.summary,
    details: p.summary,
    facts: [],
    tags: [p.room, "proposition-visiteur"],
    proposedBy: p.author,
  };
  db.extraExhibits.push(ex);
  save();
  return view(ex);
}

export function archiveExhibit(id) {
  const e = findExhibit(id);
  if (!e) return null;
  db.archived.push(id);
  save();
  return e;
}

export function audit(entry) {
  db.auditLog.push({ at: new Date().toISOString(), ...entry });
  if (db.auditLog.length > 1000) db.auditLog.shift();
  save();
}

export const ROOM_IDS = ROOMS.map((r) => r.id);
