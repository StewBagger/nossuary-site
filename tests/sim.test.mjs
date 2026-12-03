// "Sim your character" (js/sim.js) in plain node: node --test tests/
//
// What a regression here would quietly break: /sim/<name> not recognised (any case, trailing slash),
// a non-ASCII name corrupting the #zug= payload, the Worker's routing keys (page, spec) leaking into
// what Null Sims imports, or an answer without a page sending the browser somewhere broken.
// The fixture is a live /sim/character answer (Stewgar, 2026-12-03) in the Worker's current shape.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { simName, simScenario, base64url, simTarget } from "../js/sim.js";

const doc = JSON.parse(readFileSync(new URL("./fixtures/sim-stewgar.json", import.meta.url), "utf8"));
const decode = (s) => JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(s.replaceAll("-", "+").replaceAll("_", "/")), (c) => c.charCodeAt(0))));

test("simName: /sim/<name> in any case, optional slash; anything else is null", () => {
  assert.equal(simName("/sim/Stewgar"), "Stewgar");
  assert.equal(simName("/SIM/stewgar-nullfang/"), "stewgar-nullfang");
  assert.equal(simName("/sim/J%C3%B6rmund"), "Jörmund");
  assert.equal(simName("/sim/Stewgar/dungeon/"), "Stewgar");
  for (const p of ["/sim/", "/sim", "/sims/warrior/dps/", "/sim/a/b", "/sim/%E0", "/sim/a%20b", "/forums/x"]) assert.equal(simName(p), null, p);
});

test("simTarget: the Worker's page, #zug= carrying exactly the character", () => {
  const url = simTarget(doc);
  assert.match(url, /^\/sims\/warrior\/protection\/#zug=[A-Za-z0-9_-]+$/);
  const payload = decode(url.split("#zug=")[1]);
  assert.deepEqual(Object.keys(payload).sort(), ["class", "gear", "level", "professions", "race", "scenario", "talentDefs"]);
  assert.equal(payload.scenario, "solo");
  assert.equal(decode(simTarget(doc, "raid").split("#zug=")[1]).scenario, "raid");
  assert.equal(payload.class, "Warrior");
  assert.ok(payload.gear.items.every((i) => !("slot" in i) && i.enchant !== null));
  assert.equal(simTarget({ sim: { ...doc.sim, page: null } }), null);
  assert.equal(simTarget({ sim: { ...doc.sim, page: "../evil" } }), null);
  assert.equal(simTarget(null), null);
});

test("base64url is UTF-8 safe and unpadded", () => {
  const s = JSON.stringify({ race: "Jörmund ✓" });
  const b = base64url(s);
  assert.doesNotMatch(b, /[=+/]/);
  assert.deepEqual(decode(b), { race: "Jörmund ✓" });
});

test("simScenario: ?mode= or a /<mode> segment, solo otherwise", () => {
  assert.equal(simScenario("/sim/stewgar", "?mode=dungeon"), "dungeon");
  assert.equal(simScenario("/sim/stewgar", "?mode=RAID"), "raid");
  assert.equal(simScenario("/sim/stewgar/dungeon", ""), "dungeon");
  assert.equal(simScenario("/sim/stewgar", ""), "solo");
  assert.equal(simScenario("/sim/stewgar", "?mode=arena"), "solo");
});
