// "Sim your character": nossuary.com/sim/<name> loads a Forever character into Null Sims.
//
// GitHub Pages has no routes, so /sim/<name> lands on 404.html, which loads this module. It asks the
// status Worker for the character (GET /sim/character/<name>), then replaces the page with the
// Null Sims spec page the Worker named, carrying the character as `#zug=<base64url JSON>` -- the
// shape Null Sims' zug_link importer reads (class, race, level, professions, gear, talentDefs).
// The fight comes from ?mode=solo|dungeon|raid or a last path segment (/sim/<name>/dungeon), solo by default,
// and rides in the JSON as `scenario`, which Null Sims applies as Discord's /sim does.
// /sim/ (sim/index.html) is a one-field form that navigates to /sim/<name>.
// The pure functions are exported for tests/sim.test.mjs; the DOM half runs only in a browser.

export const SIM_API = "https://nossuary-status.stewbagger.workers.dev/sim/character/";

export const SIM_SCENARIOS = ["solo", "dungeon", "raid"];

/** The character name a path asks for (/sim/<name> or /sim/<name>/<mode>, any case, optional trailing slash), else null. */
export function simName(pathname) {
  const m = /^\/sim\/([^/]+)(?:\/(solo|dungeon|raid))?\/?$/i.exec(pathname || "");
  if (!m) return null;
  let name;
  try { name = decodeURIComponent(m[1]).trim(); } catch { return null; }
  return /^[\p{L}\p{N}]{1,32}(-[\p{L}\p{N}-]{1,48})?$/u.test(name) ? name : null;
}

/** The scenario a /sim URL asks for: ?mode= first, then a /<mode> path segment, else solo. */
export function simScenario(pathname, search) {
  const mode = new URLSearchParams(search || "").get("mode")?.toLowerCase();
  if (SIM_SCENARIOS.includes(mode)) return mode;
  const m = /^\/sim\/[^/]+\/(solo|dungeon|raid)\/?$/i.exec(pathname || "");
  return m ? m[1].toLowerCase() : "solo";
}

/** UTF-8 safe base64url, no padding. */
export function base64url(str) {
  const bytes = new TextEncoder().encode(str);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

/** Where a Worker answer sends the browser: the spec page with the character in the hash. Null without a page. */
export function simTarget(doc, scenario = "solo") {
  const sim = doc?.sim;
  if (!sim || typeof sim.page !== "string" || !/^[a-z]+\/[a-z]+$/.test(sim.page)) return null;
  const { page, spec, ...payload } = sim; // Null Sims gets exactly the character, not our routing keys
  return "/sims/" + page + "/#zug=" + base64url(JSON.stringify({ ...payload, scenario }));
}

function say(el, text, hint) {
  el.textContent = text;
  if (hint) { const p = document.createElement("p"); p.className = "muted"; p.textContent = hint; el.append(p); }
}

async function load(name, scenario, status) {
  say(status, `Loading ${name} into Null Sims…`);
  let res;
  try { res = await fetch(SIM_API + encodeURIComponent(name.toLowerCase())); } catch { res = null; }
  if (res && res.status === 404) {
    return say(status, `No Forever character named ${name} in Zug Null.`,
      "Outside the guild, or a name shared by two characters? Try the full name-surname, e.g. /sim/stewgar-nullfang.");
  }
  const target = res && res.ok ? simTarget(await res.json().catch(() => null), scenario) : null;
  if (!target) return say(status, `Could not load ${name} just now.`, "The armory may be busy. Reload this page to try again.");
  location.replace(target);
}

function main() {
  const status = document.getElementById("sim-status");
  const form = document.getElementById("sim-form");
  if (form) {
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const name = form.elements.character.value.trim();
      if (name) location.assign("/sim/" + encodeURIComponent(name));
    });
  }
  if (!status) return;
  const name = simName(location.pathname);
  if (name) {
    document.title = `Sim ${name} · Null Ossuary`;
    document.getElementById("nf-title").textContent = "Sim your character";
    document.getElementById("nf-body").hidden = true;
    status.hidden = false;
    load(name, simScenario(location.pathname, location.search), status);
  }
}

if (typeof document !== "undefined") main();
