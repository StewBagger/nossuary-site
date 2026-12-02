// /addons/connect/ — hands the Nossuary Addons app its token (Web-Development DR-0016).
//
// The app opens this page with ?port=&state=&device= and listens on 127.0.0.1:<port>. The page:
//   1. checks the query (parseConnectQuery) and refuses anything the app could not have sent;
//   2. needs the forum's Discord session — when there is none it offers the forum's own sign-in,
//      whose return path (js/forum/auth.js safeReturnPath) brings the member back HERE with the
//      query intact;
//   3. ASKS before connecting. Nothing is minted on page load: an app token is a long-lived
//      credential, and a link that minted one just by being opened would hand it to whatever was
//      listening on that port without the member having said yes;
//   4. on Connect, asks the Worker for the redirect and follows it only if checkRedirect() agrees it
//      is http://127.0.0.1:<the same port>/callback carrying the same state.
//
// Everything above main() is pure and document-free, so tests/addons.test.mjs imports this module
// under node --test. Every string reaches the page through textContent.
import { createApi as createForumApi, describeError as describeForumError } from "../forum/api.js?v=20261202-1";
import { beginSignIn } from "../forum/auth.js?v=20261202-1";
import {
  DEFAULT_API, TOKEN_KEY, checkRedirect, createApi, describeError, parseConnectQuery,
} from "./api.js?v=20261202-1";

// The forum Worker's base when config.js predates the key — js/forum/boot.js holds the same copy.
const DEFAULT_FORUM_API = "https://nossuary-forum.stewbagger.workers.dev";

// --- Pure -------------------------------------------------------------------------------------

/** What the panel says for a query the app could not have sent. */
export const BAD_QUERY = {
  title: "This link didn't come from the app",
  line: "Open the Nossuary Addons app on your PC and press Sign in there. It opens this page with what it needs.",
};

/** The question, with the device named as the app named it (or "this PC" when it did not). */
export function connectQuestion(device) {
  return device ? `Connect “${device}” to your Nossuary account?` : "Connect this PC to your Nossuary account?";
}

/**
 * A failed /v1/app/authorize as panel text: {title, line, signIn, invite}.
 * `signIn` means the right next step is signing in again; `invite` that it is joining the Discord.
 */
export function describeAuthorizeFailure(err) {
  const code = err && err.code;
  if (err && err.status === 401) {
    return { title: "Your sign-in has expired", line: "Sign in with Discord again and you'll come straight back here.", signIn: true, invite: false };
  }
  if (code === "not_member") {
    return { title: "Not a member", line: describeError(err), signIn: false, invite: true };
  }
  if (code === "screening") {
    return { title: "Rules screening first", line: describeError(err), signIn: false, invite: false };
  }
  if (code === "timeout") {
    return { title: "Timed out", line: describeError(err), signIn: false, invite: false };
  }
  // There is no "no access" case: a member with no addons yet still connects, and the app (and the
  // /addons/ page) then show an empty list with "ask the owner for access".
  return { title: "Couldn't connect the app", line: describeError(err || {}), signIn: false, invite: false };
}

// --- The page ---------------------------------------------------------------------------------

function main() {
  const $ = (id) => document.getElementById(id);
  const cfg = window.OSSUARY || {};
  document.documentElement.classList.remove("no-js");

  function show(state, title, line, eyebrow = "Nossuary Addons") {
    document.body.classList.remove("signin-pending", "signin-error", "signin-ok");
    document.body.classList.add(`signin-${state}`);
    $("connect-eyebrow").textContent = eyebrow;
    $("connect-title").textContent = title;
    $("connect-line").textContent = line;
    document.title = `${title} · Null Ossuary`;
  }

  function actions(...nodes) {
    $("connect-actions").replaceChildren(...nodes.filter(Boolean));
  }

  function button(text, cls, onClick) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = cls;
    b.textContent = text;
    b.addEventListener("click", () => onClick(b));
    return b;
  }

  function inviteLink() {
    const invite = typeof cfg.discordInvite === "string" && /^https:\/\/discord\.(gg|com)\//.test(cfg.discordInvite)
      ? cfg.discordInvite : null;
    if (!invite) return null;
    const a = document.createElement("a");
    a.className = "btn btn-ghost btn-sm";
    a.href = invite;
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Join the Discord";
    return a;
  }

  const query = parseConnectQuery(location.search);
  if (!query.ok) {
    show("error", BAD_QUERY.title, BAD_QUERY.line);
    return;
  }
  const { port, state, device } = query;

  let local = null;
  let session = null;
  try { local = window.localStorage; session = window.sessionStorage; } catch { /* handled below */ }
  if (!local || !session) {
    show("error", "This browser is blocking sign-in", "Connecting the app needs this site's storage. Allow it for nossuary.com, then press Sign in in the app again.");
    return;
  }

  const forum = createForumApi({
    base: cfg.forumApiUrl === undefined ? DEFAULT_FORUM_API : cfg.forumApiUrl,
    fetch: (...a) => window.fetch(...a),
    storage: local,
  });
  const addonsBase = cfg.addonsApiUrl === undefined ? DEFAULT_API : cfg.addonsApiUrl;

  function askToSignIn(title, line, kind = "error") {
    show(kind, title, line);
    actions(button("Sign in with Discord", "btn btn-primary btn-sm", async (b) => {
      b.disabled = true;
      const result = await beginSignIn({
        api: forum,
        session,
        location: window.location,
        // Back to this page, query and all: safeReturnPath honours /addons/.
        returnTo: `${location.pathname}${location.search}`,
      });
      if (result.ok) return;
      b.disabled = false;
      $("connect-line").textContent = result.reason === "storage"
        ? "This browser is blocking sign-in. It needs this site's session storage for the trip to Discord and back."
        : result.error ? describeForumError(result.error) : "Sign-in isn't available right now. Try again in a minute.";
    }));
  }

  function failed(err) {
    const f = describeAuthorizeFailure(err);
    if (f.signIn) {
      askToSignIn(f.title, f.line);
      return;
    }
    show("error", f.title, f.line);
    actions(f.invite ? inviteLink() : null);
  }

  async function connect(token, buttons) {
    for (const b of buttons) b.disabled = true;
    show("pending", "Connecting…", "Asking for the app's sign-in.");
    const api = createApi({
      base: addonsBase,
      token,
      onSignedOut: () => { try { local.removeItem(TOKEN_KEY); } catch { /* nothing stored anyway */ } },
    });
    if (!api.configured) {
      show("error", "Addons aren't available", "The addons service isn't set up on this site yet.");
      actions();
      return;
    }
    let answer;
    try {
      answer = await api.authorize({ state, port, deviceName: device });
    } catch (err) {
      failed(err);
      return;
    }
    const target = checkRedirect(answer && answer.redirect, { port, state });
    if (!target) {
      // Not followed, not shown: whatever came back is not the app's own callback.
      show("error", "Couldn't connect the app", "The answer didn't point back to the app on this PC, so it wasn't followed. Nothing was connected. Press Sign in in the app to try again.");
      actions();
      return;
    }
    show("ok", "Connected", "Handing over to the app. You can close this tab once it says you're signed in.");
    actions();
    location.replace(target);
  }

  function ask(token, user) {
    const who = user && user.name ? `You're signed in as ${user.name}. ` : "";
    show("ok", connectQuestion(device),
      `${who}The app will be able to download the addons you've been given access to and keep them up to date. `
      + "It stays signed in for 90 days, then asks you to sign in again. The owner can disconnect it at any time, "
      + "and it stops working if you leave the Null Ossuary Discord.");
    const yes = button("Connect", "btn btn-primary btn-sm", () => connect(token, [yes, no]));
    const no = button("Cancel", "btn btn-ghost btn-sm", () => {
      show("error", "Not connected", "Nothing was connected. You can close this tab.");
      actions();
    });
    actions(yes, no);
    yes.focus();
  }

  (async () => {
    if (!forum.token.get()) {
      askToSignIn(connectQuestion(device), "Sign in with Discord first — the app uses your Null Ossuary forum sign-in. You'll come straight back here.", "ok");
      return;
    }
    let user = null;
    try {
      user = (await forum.me())?.user || null;
    } catch (err) {
      if (err && err.status === 401) {
        askToSignIn("Your sign-in has expired", "Sign in with Discord again and you'll come straight back here.");
        return;
      }
      // Anything else: the forum is only being asked for a name. The addons Worker decides.
    }
    if (user && user.reason === "not_member") {
      failed({ status: 403, code: "not_member" });
      return;
    }
    const token = forum.token.get();
    if (!token) {
      askToSignIn("Your sign-in has expired", "Sign in with Discord again and you'll come straight back here.");
      return;
    }
    ask(token, user);
  })();
}

if (typeof document !== "undefined" && document.getElementById("connect-title")) main();
