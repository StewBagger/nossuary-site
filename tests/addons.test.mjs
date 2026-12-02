// The private addons pages (Web-Development DR-0016) in plain node — no browser, no dependencies.
//
//   node --test tests/
//
// What a regression here would quietly break: an app token followed to somewhere other than the
// app's own loopback callback (the one thing these pages must never do), a token sent to an origin
// that is not the addons Worker's, a CSP or build stamp that disagrees with config.js so the real
// page cannot reach the Worker, or a private page that ends up indexed.

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, "..");
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), "utf8");
const api = await import(pathToFileURL(path.join(ROOT, "js", "addons", "api.js")).href);
const connect = await import(pathToFileURL(path.join(ROOT, "js", "addons", "page-connect.js")).href);
const mine = await import(pathToFileURL(path.join(ROOT, "js", "addons", "page-mine.js")).href);
const { safeReturnPath } = await import(pathToFileURL(path.join(ROOT, "js", "forum", "auth.js")).href);

const BASE = "https://addons.example";

function fakeFetch(steps) {
  const calls = [];
  const queue = [...steps];
  const impl = async (url, init = {}) => {
    calls.push({ url, method: init.method, headers: init.headers || {}, body: init.body });
    const next = queue.shift() || { status: 200, body: {} };
    return {
      ok: next.status >= 200 && next.status < 300,
      status: next.status,
      text: async () => (next.body === undefined ? "" : JSON.stringify(next.body)),
    };
  };
  impl.calls = calls;
  return impl;
}

// --- The redirect: the one thing that must never go wrong ----------------------------------------

const ASK = { port: 49152, state: "s-123" };
// What the app sends and the Worker accepts: 16-128 of [A-Za-z0-9_-]. (checkRedirect only compares.)
const STATE = "s-123_abcdefghijkl";
const GOOD = "http://127.0.0.1:49152/callback?token=abc&state=s-123";

test("checkRedirect: the app's own loopback callback, same port, same state", () => {
  assert.equal(api.checkRedirect(GOOD, ASK), GOOD);
});

test("checkRedirect: anything else is refused", () => {
  const bad = [
    null, undefined, "", 42, "not a url",
    "https://127.0.0.1:49152/callback?token=abc&state=s-123",          // not http
    "http://localhost:49152/callback?token=abc&state=s-123",           // not the literal loopback
    "http://127.0.0.2:49152/callback?token=abc&state=s-123",
    "http://evil.example:49152/callback?token=abc&state=s-123",
    "http://127.0.0.1.evil.example:49152/callback?token=abc&state=s-123",
    "http://127.0.0.1:49153/callback?token=abc&state=s-123",           // another port
    "http://127.0.0.1/callback?token=abc&state=s-123",                 // default port
    "http://u:p@127.0.0.1:49152/callback?token=abc&state=s-123",
    "http://127.0.0.1:49152/callbackx?token=abc&state=s-123",
    "http://127.0.0.1:49152/other?token=abc&state=s-123",
    "http://127.0.0.1:49152/callback?token=abc&state=other",          // someone else's state
    "http://127.0.0.1:49152/callback?state=s-123",                     // no token
    "javascript:alert(1)",
    "//127.0.0.1:49152/callback?token=abc&state=s-123",
  ];
  for (const r of bad) assert.equal(api.checkRedirect(r, ASK), null, String(r));
});

test("parseConnectQuery: a real app request, and what the app could not have sent", () => {
  assert.deepEqual(api.parseConnectQuery(`?port=49152&state=${STATE}&device=GAMING-PC`),
    { ok: true, port: 49152, state: STATE, device: "GAMING-PC" });
  assert.equal(api.parseConnectQuery(`?port=49152&state=${STATE}`).device, "", "a missing device name is not an error");
  const x = STATE;
  for (const q of ["", `?state=${x}`, `?port=80&state=${x}`, `?port=70000&state=${x}`, `?port=4915a&state=${x}`,
    `?port=+49152&state=${x}`, "?port=49152", "?port=49152&state=", `?port=49152&state=${"a".repeat(8)}%20${"b".repeat(8)}`,
    `?port=49152&state=${"a".repeat(15)}`, `?port=49152&state=${"a".repeat(129)}`, `?port=49152&state=${"a".repeat(15)}.`]) {
    assert.equal(api.parseConnectQuery(q).ok, false, q);
  }
});

test("device names are shown as text, cleaned and clamped", () => {
  assert.equal(api.cleanDeviceName("  GAMING\u0000-PC\n\t2 "), "GAMING -PC 2");
  assert.equal(api.cleanDeviceName("a‮b"), "a b");
  assert.equal([...api.cleanDeviceName("x".repeat(200))].length, api.DEVICE_MAX);
  assert.equal(api.cleanDeviceName(null), "");
});

test("the sign-in comes back to the connect page with the app's query intact", () => {
  const back = `/addons/connect/?port=49152&state=${STATE}&device=GAMING-PC`;
  assert.equal(safeReturnPath(back, "https://nossuary.com"), back);
});

test("connect: nothing is minted on page load — the authorize call sits behind the Connect button", () => {
  const src = read("js", "addons", "page-connect.js");
  const calls = [...src.matchAll(/api\.authorize\(/g)];
  assert.equal(calls.length, 1);
  const connectFn = /async function connect\([\s\S]*?\n {2}}\n/.exec(src)[0];
  assert.ok(connectFn.includes("api.authorize("), "authorize is only called from connect()");
  assert.ok(connectFn.includes("checkRedirect("), "and its answer is checked before it is followed");
  assert.match(src, /button\("Connect"[^\n]*connect\(token/);
  // The only navigation off-site is to the checked target.
  assert.equal((src.match(/location\.(replace|assign|href\s*=)/g) || []).length, 1);
  assert.match(src, /location\.replace\(target\)/);
});

test("connect: each refusal gets words that say what to do", () => {
  assert.equal(connect.describeAuthorizeFailure({ status: 401, code: "unauthorized" }).signIn, true);
  const nm = connect.describeAuthorizeFailure({ status: 403, code: "not_member" });
  assert.equal(nm.invite, true);
  assert.match(nm.line, /member/i);
  assert.match(connect.describeAuthorizeFailure({ status: 403, code: "screening" }).line, /screening/i);
  assert.match(connect.describeAuthorizeFailure({ status: 403, code: "timeout" }).line, /timed out/i);
  // No grants is not a refusal: authorize succeeds and /v1/addons/me answers an empty list.
  assert.doesNotMatch(read("js", "addons", "page-connect.js"), /no_access|no_grants|not_granted/);
  assert.match(read("js", "addons", "page-mine.js"), /Ask the owner for access/);
  assert.match(connect.describeAuthorizeFailure({ status: 0, code: "network" }).line, /couldn't reach/i);
  assert.equal(connect.connectQuestion("PC-1"), "Connect “PC-1” to your Nossuary account?");
  assert.equal(connect.connectQuestion(""), "Connect this PC to your Nossuary account?");
});

// --- The client -------------------------------------------------------------------------------

test("the token goes to the addons origin as a Bearer header, and never into a URL", async () => {
  const impl = fakeFetch([{ status: 200, body: { redirect: GOOD } }]);
  const client = api.createApi({ base: BASE, token: "secret-token", fetchImpl: impl });
  await client.authorize({ state: STATE, port: 49152, deviceName: "PC" });
  const [call] = impl.calls;
  assert.equal(call.url, `${BASE}/v1/app/authorize`);
  assert.equal(call.method, "POST");
  assert.equal(call.headers.authorization, "Bearer secret-token");
  assert.ok(!call.url.includes("secret-token"));
  assert.deepEqual(JSON.parse(call.body), { state: STATE, port: 49152, device_name: "PC" });
});

test("the owner's calls hit the documented routes", async () => {
  const impl = fakeFetch([]);
  const c = api.createApi({ base: BASE, token: "t", fetchImpl: impl });
  await c.adminAddons();
  await c.createAddon({ id: "zugmarket", name: "ZugMarket", description: "d" });
  await c.grant("zugmarket", "151000000000000042");
  await c.revoke("zugmarket", "151000000000000042");
  await c.members();
  await c.devices();
  await c.revokeDevice("dev/1");
  await c.mine();
  assert.deepEqual(impl.calls.map((x) => `${x.method} ${x.url.slice(BASE.length)}`), [
    "GET /v1/admin/addons", "POST /v1/admin/addons", "POST /v1/admin/grants", "DELETE /v1/admin/grants",
    "GET /v1/admin/members", "GET /v1/admin/devices", "DELETE /v1/admin/devices/dev%2F1", "GET /v1/addons/me",
  ]);
  assert.deepEqual(JSON.parse(impl.calls[2].body), { addon_id: "zugmarket", user_id: "151000000000000042" });
});

test("a 401 signs the page out; a 403 carries the Worker's reason", async () => {
  let out = 0;
  const c = api.createApi({ base: BASE, token: "t", fetchImpl: fakeFetch([{ status: 401, body: {} }]), onSignedOut: () => { out += 1; } });
  await assert.rejects(() => c.mine(), (e) => e.status === 401);
  assert.equal(out, 1);
  const d = api.createApi({ base: BASE, token: "t", fetchImpl: fakeFetch([{ status: 403, body: { error: "forbidden", detail: "x", reason: "not_member" } }]) });
  await assert.rejects(() => d.mine(), (e) => e.code === "not_member" && /members of the Null Ossuary Discord/i.test(e.message));
  const e = api.createApi({ base: BASE, token: "t", fetchImpl: fakeFetch([{ status: 409, body: { error: "conflict", detail: "x", reason: "addon_exists" } }]) });
  await assert.rejects(() => e.createAddon({ id: "a", name: "A" }), (err) => err.code === "addon_exists" && /already exists/.test(err.message));
});

test("an unconfigured client never sends anything, and a bad base is refused", async () => {
  const impl = fakeFetch([]);
  const c = api.createApi({ base: null, token: "t", fetchImpl: impl });
  await assert.rejects(() => c.mine(), (e) => e.code === "unconfigured");
  assert.equal(impl.calls.length, 0);
  for (const bad of ["http://addons.example", "https://u:p@addons.example", "https://addons.example?x=1"]) {
    assert.equal(api.normalizeBase(bad), null, bad);
  }
});

// --- Shapes and words -------------------------------------------------------------------------

test("normAddon: newest version first, latest from the list or from the Worker, grantees normalised", () => {
  const a = api.normAddon({
    id: "zugmarket", name: "ZugMarket",
    versions: [
      { version: "1.0.0", published_at: "2026-11-01T00:00:00Z", size: 1000 },
      { version: "1.1.0", published_at: 1795000000, size_bytes: 2048, changelog: "Faster." },
    ],
    grantees: [{ discord_id: "1", display_name: "Tisk" }],
  });
  assert.deepEqual(a.versions.map((v) => v.version), ["1.1.0", "1.0.0"]);
  assert.equal(a.latest.version, "1.1.0");
  assert.equal(a.latest.size, 2048);
  assert.deepEqual(a.grantees, [{ id: "1", name: "Tisk" }]);
  assert.equal(api.normAddon({ id: "x", latest: { version: "2.0" } }).latest.version, "2.0");
  assert.equal(api.normAddon({ id: "x" }).latest, null);
  assert.equal(api.normAddon({ id: "x" }).name, "x", "an unnamed addon shows its id");
});

test("words: sizes, dates and ages", () => {
  assert.equal(api.formatBytes(512), "512 B");
  assert.equal(api.formatBytes(2048), "2 KB");
  assert.equal(api.formatBytes(1.5 * 1024 * 1024), "1.5 MB");
  assert.equal(api.formatBytes(null), "—");
  assert.equal(api.formatDate(Date.UTC(2026, 11, 2)), "2 Dec 2026");
  assert.equal(api.formatDate(null), "—");
  const now = Date.UTC(2026, 11, 2, 12);
  assert.equal(api.formatAgo(now - 30 * 1000, now), "just now");
  assert.equal(api.formatAgo(now - 3 * 86400 * 1000, now), "3 days ago");
  assert.equal(api.formatAgo(null, now), "never");
});

test("member picker: name or id, not already granted, bounded", () => {
  const members = [{ id: "11", name: "Tisk" }, { id: "22", name: "Stewgar" }, { id: "33", name: "tiskette" }];
  assert.deepEqual(api.filterMembers(members, "tisk").map((m) => m.id), ["11", "33"]);
  assert.deepEqual(api.filterMembers(members, "tisk", ["11"]).map((m) => m.id), ["33"]);
  assert.deepEqual(api.filterMembers(members, "22").map((m) => m.id), ["22"]);
  assert.equal(api.filterMembers(members, "", [], 2).length, 2);
});

test("addon ids: the Worker's rule, [a-z0-9][a-z0-9_-]{0,63}", () => {
  for (const ok of ["zugmarket", "zug-market", "zug_market", "a", "a1", "zug-", "a".repeat(64)]) assert.ok(api.validAddonId(ok), ok);
  for (const bad of ["", "Zug", "-zug", "_zug", "zug.market", "../x", "a".repeat(65), null]) assert.ok(!api.validAddonId(bad), String(bad));
});

test("devices: read as the Worker sends them, user nested, only live ones kept by the page", () => {
  const d = api.normDevice({
    id: "0123456789abcdef", user: { id: "151000000000000001", name: "Tisk", avatar_url: null, is_staff: false },
    device_name: "GAMING-PC", created_at: "2026-12-01T00:00:00.000Z", last_seen_at: "2026-12-02T10:00:00.000Z",
    expires_at: "2027-03-01T00:00:00.000Z", revoked_at: null, active: true,
  });
  assert.deepEqual([d.id, d.userId, d.userName, d.deviceName, d.active], ["0123456789abcdef", "151000000000000001", "Tisk", "GAMING-PC", true]);
  assert.equal(d.lastSeen, Date.parse("2026-12-02T10:00:00.000Z"));
  assert.equal(api.normDevice({ id: "x", active: false }).active, false);
  assert.match(read("js", "addons", "page-admin.js"), /\.map\(normDevice\)\.filter\(\(d\) => d\.active\)/);
});

test("the app's line: version and size from /v1/app/installer/info", () => {
  assert.equal(mine.installerLine({ version: "0.1.0", size: 71720025, sha256: "x" }), "Version 0.1.0 · 68.4 MB");
  assert.equal(mine.installerLine(null), "");
  assert.equal(mine.installerLine({}), "");
  assert.equal(mine.INSTALLER_NAME, "NossuaryAddons.exe");
});

/** A fetch answering the installer with `bytes` and the hash it claims. */
function installerFetch(bytes, claimed, status = 200) {
  const calls = [];
  const impl = async (url, init = {}) => {
    calls.push({ url, init });
    if (status !== 200) {
      return { ok: false, status, headers: new Headers(), text: async () => JSON.stringify({ error: "forbidden", reason: "no_grants" }) };
    }
    return {
      ok: true, status, headers: new Headers({ "x-sha256": claimed, "x-app-version": "0.1.0" }),
      blob: async () => new Blob([bytes]),
    };
  };
  impl.calls = calls;
  return impl;
}

test("downloadInstaller: Bearer header, never the URL; the hash is checked before the file is handed back", async () => {
  const bytes = new TextEncoder().encode("MZ pretend exe");
  const good = await api.sha256Hex(new Blob([bytes]));
  const impl = installerFetch(bytes, good);
  const c = api.createApi({ base: BASE, token: "sess", fetchImpl: impl });
  const out = await c.downloadInstaller();
  assert.equal(out.sha256, good);
  assert.equal(out.version, "0.1.0");
  assert.equal(await out.blob.text(), "MZ pretend exe");
  assert.equal(impl.calls[0].url, `${BASE}/v1/app/installer`);
  assert.equal(impl.calls[0].init.headers.authorization, "Bearer sess");
  assert.ok(!impl.calls[0].url.includes("sess"));

  const bad = api.createApi({ base: BASE, token: "sess", fetchImpl: installerFetch(bytes, "0".repeat(64)) });
  await assert.rejects(() => bad.downloadInstaller(), (e) => e.code === "bad_hash" && /damaged/.test(e.message));
  const none = api.createApi({ base: BASE, token: "sess", fetchImpl: installerFetch(bytes, good, 403) });
  await assert.rejects(() => none.downloadInstaller(), (e) => e.code === "no_grants" && /ask the owner/i.test(e.message));
});

test("installerInfo hits the documented route", async () => {
  const impl = fakeFetch([{ status: 200, body: { version: "0.1.0", size: 1, sha256: "a".repeat(64) } }]);
  await api.createApi({ base: BASE, token: "t", fetchImpl: impl }).installerInfo();
  assert.equal(impl.calls[0].url, `${BASE}/v1/app/installer/info`);
});

// --- The pages --------------------------------------------------------------------------------

const PAGES = {
  "addons/index.html": "mine",
  "addons/connect/index.html": "connect",
  "admin/addons/index.html": "admin",
};

function configured() {
  const sandbox = { window: {} };
  vm.runInNewContext(read("js", "config.js"), sandbox);
  return sandbox.window.OSSUARY;
}

test("every addons page has a strict CSP naming exactly the origins it talks to", () => {
  const cfg = configured();
  assert.equal(api.DEFAULT_API, cfg.addonsApiUrl, "api.js's fallback disagrees with config.js");
  assert.ok(read("js", "addons", "page-connect.js").includes(`"${cfg.forumApiUrl}"`), "page-connect.js forum fallback matches config.js");
  assert.ok(read("js", "addons", "page-mine.js").includes(`"${cfg.forumApiUrl}"`), "page-mine.js forum fallback matches config.js");
  const addons = new URL(cfg.addonsApiUrl).origin;
  const forum = new URL(cfg.forumApiUrl).origin;
  for (const [rel, kind] of Object.entries(PAGES)) {
    const html = read(rel);
    const csp = /http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)?.[1];
    assert.ok(csp, `${rel} has a CSP`);
    const d = Object.fromEntries(csp.split(";").map((x) => x.trim().split(/\s+/)).map(([k, ...v]) => [k, v]));
    // The owner's page needs only the addons Worker. The member pages also start the forum's sign-in.
    assert.deepEqual(d["connect-src"], kind === "admin" ? [addons] : [forum, addons], rel);
    assert.deepEqual(d["default-src"], ["'self'"], rel);
    assert.deepEqual(d["script-src"], ["'self'"], rel);
    assert.deepEqual(d["object-src"], ["'none'"], rel);
    assert.deepEqual(d["base-uri"], ["'none'"], rel);
    assert.ok(!/unsafe-inline|unsafe-eval/.test(csp), rel);
    assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/, `${rel} has no inline script`);
    assert.doesNotMatch(html, /\son[a-z]+=/i, `${rel} has no inline handlers`);
  }
});

test("every addons page is noindex and absent from the sitemap", () => {
  const sitemap = read("sitemap.xml");
  for (const rel of Object.keys(PAGES)) {
    assert.match(read(rel), /<meta name="robots" content="noindex/, rel);
    assert.ok(!sitemap.includes(`/${rel.replace(/index\.html$/, "")}<`), `${rel} is not in sitemap.xml`);
  }
  assert.match(read("addons", "connect", "index.html"), /<meta name="referrer" content="no-referrer">/,
    "the connect page's address carries the app's state");
});

test("one ?v= build stamp across the addons pages and modules, equal to the forum bundle's", () => {
  const stamps = new Set();
  const files = [...Object.keys(PAGES).map((p) => read(p)),
    ...fs.readdirSync(path.join(ROOT, "js", "addons")).map((f) => read("js", "addons", f))];
  for (const text of files) for (const m of text.matchAll(/\?v=([\w.-]+)/g)) stamps.add(m[1]);
  assert.equal(stamps.size, 1, `stamps disagree: ${[...stamps].join(", ")}`);
  // These pages import js/forum modules, so a different stamp would load a second copy of them.
  const forum = new Set([...read("js", "forum", "boot.js").matchAll(/\?v=([\w.-]+)/g)].map((m) => m[1]));
  assert.deepEqual([...stamps], [...forum]);
  for (const f of fs.readdirSync(path.join(ROOT, "js", "addons"))) {
    for (const m of read("js", "addons", f).matchAll(/from\s+"(\.[^"]+)"/g)) assert.match(m[1], /\?v=/, `${f} imports ${m[1]}`);
  }
});

test("nothing on the addons surface is inserted as HTML", () => {
  for (const f of fs.readdirSync(path.join(ROOT, "js", "addons"))) {
    assert.doesNotMatch(read("js", "addons", f), /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/, f);
  }
});

test("the owner's page is in the admin nav; the app comes from the Worker, not a configured link", () => {
  assert.match(read("admin", "index.html"), /<a href="\/admin\/addons\/">Addons<\/a>/);
  assert.match(read("admin", "polls", "index.html"), /<a href="\/admin\/addons\/">Addons<\/a>/);
  assert.doesNotMatch(read("js", "config.js"), /addonsAppUrl|TODO\(DR-0016\)/);
  assert.doesNotMatch(read("addons", "index.html"), /TODO\(DR-0016\)/);
  assert.match(read("addons", "index.html"), /<button type="button"[^>]*id="addons-app-link"/);
  assert.match(read("js", "addons", "page-mine.js"), /api\.downloadInstaller\(\)/);
});

test("privacy page names the addons data", () => {
  const html = read("privacy", "index.html");
  assert.match(html, /Private addons/);
  assert.match(html, /90 days/);
  assert.doesNotMatch(html, /\bR2\b/);
});
