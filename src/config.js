// Shared settings. In production a missing secret is replaced by a random one (never a public default).
import { randomBytes } from "node:crypto";

export const PORT = process.env.PORT || 3456;
export const PUBLIC_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/$/, "");
export const SITE_URL = PUBLIC_URL || `http://localhost:${PORT}`;

const production = Boolean(process.env.RENDER) || process.env.NODE_ENV === "production";
const secret = (name, devValue) => process.env[name] || (production ? randomBytes(16).toString("hex") : devValue);

export const VISITOR_KEY = secret("MCP_VISITOR_KEY", "visiteur-dev-key");
export const CURATOR_KEY = secret("MCP_CURATOR_KEY", "conservateur-dev-key");
// Typed by a HUMAN on the website to validate sensitive actions. Never sent to any AI.
export const CURATOR_PIN = secret("CURATOR_PIN", "2046");
