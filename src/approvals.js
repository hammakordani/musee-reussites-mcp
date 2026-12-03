// Human approval of sensitive actions.
// The AI can only REQUEST an action. It is executed when a human approves it:
//  - in the native dialog of the MCP client (elicitation), or
//  - on the website, by typing the curator PIN. The PIN never goes through the AI.
import { randomBytes } from "node:crypto";
import * as data from "./data.js";
import { CURATOR_PIN, SITE_URL } from "./config.js";
import { clean, looksLikeInjection, safeEqual } from "./security.js";

const ACTIONS = {
  approve_proposal: {
    label: "Publier une proposition de visiteur",
    target: (id) => data.listProposals().find((p) => p.id === id),
    run: (id) => data.approveProposal(id),
  },
  archive_exhibit: {
    label: "Retirer une exposition du musée",
    target: (id) => data.getExhibit(id),
    run: (id) => data.archiveExhibit(id),
  },
};

const TTL_MS = 10 * 60 * 1000;
const requests = new Map(); // id -> { action, targetId, status, expires }
let failures = [];

export const findTarget = (action, id) => ACTIONS[action].target(id);

const publicView = (id, r) => {
  const t = ACTIONS[r.action].target(r.targetId);
  return {
    id,
    action: r.action,
    label: ACTIONS[r.action].label,
    status: r.status,
    target: t ? { id: t.id, title: clean(t.title), year: t.year, summary: clean(t.summary), author: t.author } : { id: r.targetId },
    suspicious: t ? looksLikeInjection(`${t.title} ${t.summary}`) : false,
  };
};

export function getApproval(id) {
  const r = requests.get(id);
  if (!r) return null;
  if (r.status === "en_attente" && r.expires < Date.now()) r.status = "expiree";
  return publicView(id, r);
}

const execute = (r) => (r.status = ACTIONS[r.action].run(r.targetId) ? "approuvee" : "deja_traitee");

export async function requestApproval(server, extra, action, targetId) {
  const t = findTarget(action, targetId);
  const r = { action, targetId, status: "en_attente", expires: Date.now() + TTL_MS };

  if (server.server.getClientCapabilities()?.elicitation) {
    try {
      const answer = await server.server.elicitInput(
        {
          message: `⚠️ L'IA demande : ${ACTIONS[action].label.toLowerCase()} « ${clean(t.title)} » (${targetId}). Confirmez-vous ?`,
          requestedSchema: { type: "object", properties: { confirmer: { type: "boolean", title: "Je confirme cette action" } }, required: ["confirmer"] },
        },
        { relatedRequestId: extra.requestId, timeout: 120_000 }
      );
      if (answer.action === "accept" && answer.content?.confirmer === true) execute(r);
      else r.status = "refusee";
      return { status: r.status };
    } catch {
      /* dialog unavailable: approve on the website instead */
    }
  }
  for (const [id, old] of requests) if (old.expires < Date.now() - TTL_MS) requests.delete(id);
  const id = `valid-${randomBytes(12).toString("hex")}`;
  requests.set(id, r);
  return { status: r.status, id, url: `${SITE_URL}/#/validation/${id}` };
}

export function decide(id, pin, approve) {
  const r = requests.get(id);
  if (!r || getApproval(id).status !== "en_attente") return { code: 409, error: "Demande introuvable, expirée ou déjà traitée." };
  failures = failures.filter((t) => Date.now() - t < TTL_MS);
  if (failures.length >= 10) return { code: 429, error: "Trop de codes erronés. Validation bloquée pendant 10 minutes." };
  if (!safeEqual(pin, CURATOR_PIN)) {
    failures.push(Date.now());
    return { code: 403, error: "Code conservateur incorrect." };
  }
  if (approve) execute(r);
  else r.status = "refusee";
  return { status: r.status };
}
