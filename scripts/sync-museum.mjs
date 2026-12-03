// Imports the content of the national-subject site (humanity-museum-2046) so the MCP
// tools serve exactly the same rooms, exhibits, timeline and future concepts.
// Usage: node scripts/sync-museum.mjs ../humanity-museum-2046
import { writeFileSync, readFileSync, mkdtempSync } from "node:fs";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

const repo = resolve(process.argv[2] || "../humanity-museum-2046");
// The data files only use type annotations: strip them so plain Node can import them.
const tmp = mkdtempSync(join(tmpdir(), "museum-"));
const load = async (f, name) => {
  const js = readFileSync(`${repo}/src/data/${f}`, "utf8")
    .replace(/^import type .*$/gm, "")
    .replace(/export const (\w+): [\w<>\[\], ]+ =/g, "export const $1 =");
  const file = join(tmp, f.replace(/\.ts$/, ".mjs"));
  writeFileSync(file, js);
  return (await import(pathToFileURL(file).href))[name];
};
const out = {
  source: "https://github.com/majdoubmohamedrayen-maker/humanity-museum-2046",
  site: "https://humanity-museum-2046.onrender.com",
  rooms: await load("roomsData.ts", "MUSEUM_ROOMS"),
  timeline: await load("timelineData.ts", "TIMELINE_MILESTONES"),
  future: await load("futureGalleryData.ts", "FUTURE_CONCEPTS"),
};
writeFileSync("museum/content.json", JSON.stringify(out, null, 1));
console.log(`rooms ${out.rooms.length}, exhibits ${out.rooms.reduce((s, r) => s + r.exhibits.length, 0)}, timeline ${out.timeline.length}, future ${out.future.length}`);
