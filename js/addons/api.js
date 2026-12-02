// The private addons API client (nossuary-addons Worker, contract v1; Web-Development DR-0016).
// No DOM here, so it runs unchanged under node --test.
//
// The sign-in token is the FORUM'S: one Discord session, three Workers. It lives in localStorage
// under the same key and is only ever sent as a Bearer header to the one API base this client was
// built with — never in a URL, never to another origin.
//
// THE ONE THING THIS SURFACE HANDS OUT is an app token, and it is never seen by this page: the
// Worker mints it and puts it in a redirect to the Nossuary Addons app's loopback listener. So the
// page's only job with that redirect is to refuse to follow it anywhere else — checkRedirect()
// below — because a redirect to any other host would carry a long-lived credential off the machine.
//
// Response shapes are read through the norm*() helpers rather than used raw, so a renamed field is a
// missing value on the page, not a crash. The WORKER is the source of truth for every shape, code and
// rule here: Projects/Null_Ossuary/deploy/addons-worker/README.md "Routes" is the contract.

export const TOKEN_KEY = "nossuary.forum.token";

// Used when config.js is missing the key (a browser still holding a cached config.js from before
// the addons Worker). Keep in step with config.js and with connect-src in addons/**/index.html and
// admin/addons/index.html (tests/addons.test.mjs checks).
export const DEFAULT_API = "https://nossuary-addons.stewbagger.workers.dev";

/** The longest device name shown or sent. The app names itself; this only bounds it. */
export const DEVICE_MAX = 64;

export class AddonsError extends Error {
  constructor(status, code, detail = null) {
    super(describeError({ status, code, detail }));
    this.name = "AddonsError";
    this.status = status;     // 0 = never reached the API
    this.code = code;
    this.detail = detail;
  }
}

// The Worker's `reason` codes (its README's table), each in words that say what to DO about it.
// There is deliberately no "no access" refusal: a member with no grants still connects, and "ask the
// owner" comes from GET /v1/addons/me answering an empty list.
const CODE_MESSAGES = {
  not_member: "Addons are for members of the Null Ossuary Discord. Join it, then try again.",
  screening: "Finish the rules screening in the Null Ossuary Discord, then try again.",
  timeout: "You're timed out in the Null Ossuary Discord. Try again once it ends.",
  not_owner: "Only the owner can manage addons.",
  forbidden: "You aren't allowed to do that.",
  unknown_addon: "There's no addon with that id.",
  unknown_user: "That member isn't known to the forum yet. They need to sign in on the forums once.",
  unknown_device: "That device is no longer listed.",
  ambiguous_device: "That device id matches more than one sign-in. Reload the page and try again.",
  addon_exists: "An addon with that id already exists.",
  version_exists: "That version is already published.",
  no_grants: "The app is for members who have been given an addon. Ask the owner for access.",
  no_installer: "The app hasn't been published yet.",
  bad_hash: "The download arrived damaged (its checksum didn't match), so it wasn't saved. Try again.",
};

/** One friendly sentence for any failure. Plain text: callers set it with textContent. */
export function describeError({ status, code, detail } = {}) {
  if (status === 0 || code === "network") return "Couldn't reach the addons service. Check your connection and try again.";
  if (status === 401) return "Your sign-in has expired. Sign in again.";
  if (code && CODE_MESSAGES[code]) return CODE_MESSAGES[code];
  if (status === 503 || code === "unconfigured") return "The addons service isn't set up yet.";
  if (status === 429) return "Too many requests. Wait a minute and try again.";
  if (typeof detail === "string" && detail) return detail;
  return "Something went wrong. Try again.";
}

/** The API base with no trailing slash, or null. https only, except loopback for local testing. */
export function normalizeBase(value) {
  if (typeof value !== "string" || !value) return null;
  let url;
  try { url = new URL(value); } catch { return null; }
  const loopback = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) return null;
  if (url.username || url.password || url.search || url.hash) return null;
  return `${url.origin}${url.pathname.replace(/\/+$/, "")}`;
}

export function createApi({ base, token = null, fetchImpl = fetch, onSignedOut = () => {} } = {}) {
  const root = normalizeBase(base);
  let bearer = token;

  async function call(method, path, body) {
    if (!root) throw new AddonsError(0, "unconfigured");
    const headers = { accept: "application/json" };
    if (bearer) headers.authorization = `Bearer ${bearer}`;
    if (body !== undefined) headers["content-type"] = "application/json";
    let res;
    try {
      res = await fetchImpl(root + path, {
        method, headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: "no-store",
        credentials: "omit",
        referrerPolicy: "no-referrer",
      });
    } catch {
      throw new AddonsError(0, "network");
    }
    let data = null;
    try {
      const text = await res.text();
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    if (res.status === 401) {
      bearer = null;
      try { onSignedOut(); } catch { /* the page's problem, not the request's */ }
      throw new AddonsError(401, data?.error || "unauthorized", data?.detail || null);
    }
    if (!res.ok) throw new AddonsError(res.status, data?.reason || data?.error || "error", data?.detail || null);
    return data;
  }

  const enc = encodeURIComponent;
  return {
    get configured() { return Boolean(root); },
    setToken(v) { bearer = v; },

    /** Ask for an app token for the app waiting on `port`. Returns {redirect}: run it through
     *  checkRedirect() before following it. */
    authorize: ({ state, port, deviceName }) =>
      call("POST", "/v1/app/authorize", { state, port, device_name: deviceName }),
    /** The addons the signed-in member may install. */
    mine: () => call("GET", "/v1/addons/me"),

    // Owner only. The Worker answers 403 to anyone else; the page draws nothing until it has
    // a successful answer to adminAddons(), so a refusal is the "not authorised" gate.
    adminAddons: () => call("GET", "/v1/admin/addons"),
    createAddon: ({ id, name, description }) => call("POST", "/v1/admin/addons", { id, name, description }),
    grant: (addonId, userId) => call("POST", "/v1/admin/grants", { addon_id: addonId, user_id: userId }),
    revoke: (addonId, userId) => call("DELETE", "/v1/admin/grants", { addon_id: addonId, user_id: userId }),
    members: () => call("GET", "/v1/admin/members"),
    devices: () => call("GET", "/v1/admin/devices"),
    revokeDevice: (id) => call("DELETE", `/v1/admin/devices/${enc(id)}`),

    /** {version, size, sha256, created_at} of the Windows app members can download. */
    installerInfo: () => call("GET", "/v1/app/installer/info"),
    /**
     * The Windows app itself, fetched with the Bearer header (a plain link cannot carry one)
     * and checked against the Worker's X-Sha256 before it is handed back. Returns {blob,
     * sha256, version}; throws AddonsError "bad_hash" for a damaged or truncated download, so
     * a broken .exe never reaches the member's disk.
     */
    async downloadInstaller({ digest = sha256Hex } = {}) {
      if (!root) throw new AddonsError(0, "unconfigured");
      let res;
      try {
        res = await fetchImpl(`${root}/v1/app/installer`, {
          method: "GET",
          headers: bearer ? { authorization: `Bearer ${bearer}` } : {},
          cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
        });
      } catch {
        throw new AddonsError(0, "network");
      }
      if (!res.ok) {
        let data = null;
        try { data = JSON.parse(await res.text()); } catch { data = null; }
        if (res.status === 401) {
          bearer = null;
          try { onSignedOut(); } catch { /* the page's problem */ }
        }
        throw new AddonsError(res.status, data?.reason || data?.error || "error", data?.detail || null);
      }
      const expected = String(res.headers.get("x-sha256") || "").toLowerCase();
      const blob = await res.blob();
      const actual = await digest(blob);
      if (!/^[0-9a-f]{64}$/.test(expected) || actual !== expected) throw new AddonsError(res.status, "bad_hash");
      return { blob, sha256: actual, version: res.headers.get("x-app-version") || "" };
    },
  };
}

/** Hex SHA-256 of a Blob, with Web Crypto (the browser's, or node's under test). */
export async function sha256Hex(blob) {
  const digest = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// --- The connect hand-off ---------------------------------------------------------------------

/** The app's state as the Worker accepts it (addons-worker src/config.js APP_STATE). */
export const STATE_RULE = /^[A-Za-z0-9_-]{16,128}$/;

/**
 * What the app put in /addons/connect/?port=&state=&device=, checked. Returns
 * {ok:true, port, state, device} or {ok:false, reason} with reason "port" | "state".
 *
 * The port is a loopback listener the app opened, so 1024-65535: a privileged port is never one an
 * unprivileged app could have bound. The state is the app's own nonce, passed back untouched, in the
 * Worker's alphabet and length (16-128 of A-Z a-z 0-9 _ -); anything else the Worker would refuse. The device
 * name is the app's label for the PC, shown as text and clamped; a missing one is not an error.
 */
export function parseConnectQuery(search) {
  const q = search instanceof URLSearchParams ? search : new URLSearchParams(search || "");
  const portText = q.get("port") || "";
  if (!/^[0-9]{4,5}$/.test(portText)) return { ok: false, reason: "port" };
  const port = Number(portText);
  if (port < 1024 || port > 65535) return { ok: false, reason: "port" };
  const state = q.get("state") || "";
  if (!STATE_RULE.test(state)) return { ok: false, reason: "state" };
  return { ok: true, port, state, device: cleanDeviceName(q.get("device")) };
}

/** A device label fit to show and send: control characters gone, whitespace collapsed, clamped. */
export function cleanDeviceName(value) {
  const text = String(value ?? "")
    .replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return [...text].slice(0, DEVICE_MAX).join("");
}

/**
 * The redirect the Worker answered with, checked against what the app asked for. Returns the URL
 * string to navigate to, or null.
 *
 * Only http://127.0.0.1:<the same port>/callback, carrying the same state. The Worker builds this
 * URL and is trusted to build it right; this is the second lock, so that a bug or a compromise there
 * cannot turn this page into a way to post an app token to another host.
 */
export function checkRedirect(redirect, { port, state }) {
  if (typeof redirect !== "string" || !redirect || redirect.length > 4096) return null;
  let url;
  try { url = new URL(redirect); } catch { return null; }
  if (url.protocol !== "http:") return null;
  if (url.hostname !== "127.0.0.1") return null;
  if (url.port !== String(port)) return null;
  if (url.username || url.password) return null;
  if (url.pathname !== "/callback") return null;
  if (!url.searchParams.get("token")) return null;
  if (url.searchParams.get("state") !== state) return null;
  return url.href;
}

// --- Shapes -----------------------------------------------------------------------------------

const first = (obj, ...keys) => {
  for (const k of keys) if (obj && obj[k] !== undefined && obj[k] !== null) return obj[k];
  return null;
};
const str = (v) => (v === null || v === undefined ? "" : String(v));
const num = (v) => (Number.isFinite(Number(v)) && v !== "" && v !== null ? Number(v) : null);

/** A time the API sent (ISO string, or epoch seconds/milliseconds) as epoch ms, or null. */
export function toMillis(value) {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "number" || /^[0-9]+$/.test(String(value))) {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    return n < 1e12 ? n * 1000 : n;     // seconds or milliseconds
  }
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? ms : null;
}

export function normVersion(v) {
  return {
    version: str(first(v, "version", "name")),
    publishedAt: toMillis(first(v, "published_at", "created_at", "uploaded_at")),
    size: num(first(v, "size", "size_bytes", "bytes")),
    sha256: str(first(v, "sha256", "hash")),
    changelog: str(first(v, "changelog", "notes")),
  };
}

export function normMember(m) {
  return {
    id: str(first(m, "user_id", "discord_id", "id")),
    name: str(first(m, "name", "display_name", "username")),
  };
}

/** Newest first. A version with no date sorts last rather than first. */
export function sortVersions(versions) {
  return [...versions].sort((a, b) => (b.publishedAt ?? -Infinity) - (a.publishedAt ?? -Infinity));
}

export function normAddon(a) {
  const versions = sortVersions((Array.isArray(a?.versions) ? a.versions : []).map(normVersion));
  const latestRaw = first(a, "latest", "latest_version");
  let latest = versions[0] || null;
  if (latestRaw && typeof latestRaw === "object") latest = normVersion(latestRaw);
  else if (typeof latestRaw === "string" && latestRaw) {
    latest = versions.find((v) => v.version === latestRaw) || { ...normVersion({}), version: latestRaw };
  }
  const grantees = (Array.isArray(a?.grantees) ? a.grantees : Array.isArray(a?.grants) ? a.grants : []).map(normMember);
  return {
    id: str(first(a, "id", "addon_id")),
    name: str(first(a, "name")) || str(first(a, "id", "addon_id")),
    description: str(first(a, "description")),
    versions,
    latest,
    grantees,
  };
}

/** A device as GET /v1/admin/devices sends it: {id, user: {id, name, ...}, device_name, ..., active}. */
export function normDevice(d) {
  const user = d && typeof d.user === "object" && d.user ? d.user : {};
  return {
    id: str(first(d, "id")),
    userId: str(first(user, "id")),
    userName: str(first(user, "name")),
    deviceName: str(first(d, "device_name")),
    lastSeen: toMillis(first(d, "last_seen_at")),
    createdAt: toMillis(first(d, "created_at")),
    expiresAt: toMillis(first(d, "expires_at")),
    // Revoked and expired sign-ins stay listed until the Worker prunes them; only live ones are shown.
    active: d?.active === true,
  };
}

/** The list a response carries under `key`, or [] when it carries none. */
export function listOf(data, key) {
  if (Array.isArray(data)) return data;
  return data && Array.isArray(data[key]) ? data[key] : [];
}

// --- Words ------------------------------------------------------------------------------------

/** "1.4 MB", "820 KB", "512 B", or "—" when unknown. */
export function formatBytes(n) {
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

/** "2 Dec 2026", or "—" when unknown. Fixed English months, so it reads the same everywhere. */
export function formatDate(ms) {
  if (!Number.isFinite(ms)) return "—";
  const d = new Date(ms);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "just now", "5 minutes ago", "3 days ago", or "never". */
export function formatAgo(ms, now = Date.now()) {
  if (!Number.isFinite(ms)) return "never";
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? "" : "s"} ago`;
}

/** Addon ids exactly as the Worker accepts them (addons-worker src/config.js ADDON_ID). */
export const ADDON_ID_RULE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const ADDON_ID_MAX = 64;

export function validAddonId(id) {
  return typeof id === "string" && ADDON_ID_RULE.test(id);
}

/**
 * The member picker's filter: members whose name or id contains the query (case-insensitive),
 * minus those already granted, at most `limit` of them.
 */
export function filterMembers(members, query, exclude = [], limit = 20) {
  const q = String(query || "").trim().toLowerCase();
  const skip = new Set(exclude);
  const out = [];
  for (const m of members) {
    if (!m.id || skip.has(m.id)) continue;
    if (q && !m.name.toLowerCase().includes(q) && !m.id.includes(q)) continue;
    out.push(m);
    if (out.length >= limit) break;
  }
  return out;
}
