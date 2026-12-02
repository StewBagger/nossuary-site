// /addons/ — the private addons the signed-in member may install (Web-Development DR-0016).
//
// Installing addons is the app's job, not the page's, so nothing here downloads a zip. The one file
// this page does fetch is the Windows app itself: GET /v1/app/installer needs the member's Bearer
// session, which a plain link cannot carry, so the button fetches it, checks its sha256 in the
// browser (api.downloadInstaller), and saves it from a Blob URL. Sign-in is the forum's, and a
// sign-in started here comes back here (js/forum/auth.js honours /addons/).
// Everything above main() is pure; every string reaches the page through textContent.
import { createApi as createForumApi, describeError as describeForumError } from "../forum/api.js?v=20261202-1";
import { beginSignIn } from "../forum/auth.js?v=20261202-1";
import {
  DEFAULT_API, TOKEN_KEY, createApi, describeError, formatBytes, formatDate, listOf, normAddon,
} from "./api.js?v=20261202-1";

const DEFAULT_FORUM_API = "https://nossuary-forum.stewbagger.workers.dev";

/** The line under the app button: "Version 0.1.0 · 68.4 MB", from GET /v1/app/installer/info. */
export function installerLine(info) {
  if (!info || typeof info.version !== "string" || !info.version) return "";
  return `Version ${info.version} · ${formatBytes(Number(info.size))}`;
}

/** The file name the app is saved as. Fixed: the Worker's Content-Disposition says the same. */
export const INSTALLER_NAME = "NossuaryAddons.exe";

function main() {
  const $ = (id) => document.getElementById(id);
  const cfg = window.OSSUARY || {};
  document.documentElement.classList.remove("no-js");

  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  };

  const appButton = $("addons-app-link");
  const appNote = $("addons-app-note");
  appButton.disabled = true;
  appNote.textContent = "Sign in to download it.";

  /** Offer the app once the Worker says this member may have it. */
  async function offerApp(api) {
    let info;
    try {
      info = await api.installerInfo();
    } catch (err) {
      appNote.textContent = describeError(err);
      return;
    }
    appNote.textContent = installerLine(info);
    appButton.disabled = false;
    appButton.addEventListener("click", async () => {
      appButton.disabled = true;
      appNote.textContent = "Downloading… (this is a large file)";
      try {
        const { blob } = await api.downloadInstaller();
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = INSTALLER_NAME;
        document.body.append(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        appNote.textContent = `${installerLine(info)} · saved as ${INSTALLER_NAME}`;
      } catch (err) {
        appNote.textContent = describeError(err);
      } finally {
        appButton.disabled = false;
      }
    });
  }

  let local = null;
  let session = null;
  try { local = window.localStorage; session = window.sessionStorage; } catch { /* handled below */ }

  const mainBox = $("addons-main");
  function gate(reason, withSignIn) {
    mainBox.replaceChildren();
    mainBox.removeAttribute("aria-busy");
    $("addons-gate").hidden = false;
    $("addons-gate-reason").textContent = reason;
    const slot = $("addons-gate-actions");
    slot.replaceChildren();
    if (!withSignIn || !local || !session) return;
    const forum = createForumApi({
      base: cfg.forumApiUrl === undefined ? DEFAULT_FORUM_API : cfg.forumApiUrl,
      fetch: (...a) => window.fetch(...a),
      storage: local,
    });
    const b = el("button", "btn btn-primary btn-sm", "Sign in with Discord");
    b.type = "button";
    b.addEventListener("click", async () => {
      b.disabled = true;
      const result = await beginSignIn({ api: forum, session, location: window.location, returnTo: "/addons/" });
      if (result.ok) return;
      b.disabled = false;
      $("addons-gate-reason").textContent = result.reason === "storage"
        ? "This browser is blocking sign-in. It needs this site's session storage for the trip to Discord and back."
        : result.error ? describeForumError(result.error) : "Sign-in isn't available right now. Try again in a minute.";
    });
    slot.append(b);
  }

  (async () => {
    if (!local) {
      gate("This browser is blocking storage, so this page can't keep you signed in.", false);
      return;
    }
    const token = local.getItem(TOKEN_KEY);
    if (!token) {
      gate("Sign in with Discord to see the addons you've been given. It's the same sign-in as the forums.", true);
      return;
    }
    const api = createApi({
      base: cfg.addonsApiUrl === undefined ? DEFAULT_API : cfg.addonsApiUrl,
      token,
      onSignedOut: () => { try { local.removeItem(TOKEN_KEY); } catch { /* nothing stored anyway */ } },
    });
    if (!api.configured) {
      gate("The addons service isn't set up on this site yet.", false);
      return;
    }
    offerApp(api);
    let data;
    try {
      data = await api.mine();
    } catch (err) {
      if (err.status === 401) { gate(describeError(err), true); return; }
      gate(describeError(err), false);
      return;
    }
    if (data && data.user && data.user.name) $("addons-who").textContent = data.user.name;
    const addons = listOf(data, "addons").map(normAddon);
    mainBox.replaceChildren();
    mainBox.removeAttribute("aria-busy");
    if (!addons.length) {
      mainBox.append(el("p", "admin-empty", "You haven't been given any addons yet. Ask the owner for access."));
      return;
    }
    for (const a of addons) {
      const card = el("section", "admin-card");
      const head = el("header", "admin-card-head");
      head.append(el("h2", null, a.name));
      head.append(el("span", "admin-level", a.latest ? `v${a.latest.version}` : "no release yet"));
      card.append(head);
      if (a.description) card.append(el("p", "addons-desc", a.description));
      if (a.latest) {
        card.append(el("p", "admin-substate",
          `Published ${formatDate(a.latest.publishedAt)} · ${formatBytes(a.latest.size)}`));
        if (a.latest.changelog) {
          const notes = el("details", "addons-changelog");
          notes.append(el("summary", null, "What's new"));
          notes.append(el("p", "addons-changelog-text", a.latest.changelog));
          card.append(notes);
        }
      }
      mainBox.append(card);
    }
  })();
}

if (typeof document !== "undefined" && document.getElementById("addons-main")) main();
