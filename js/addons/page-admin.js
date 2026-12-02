// /admin/addons/ — the owner's page for private addons (Web-Development DR-0016).
//
// Owner only, and the page does not decide that: it draws nothing until GET /v1/admin/addons has
// answered, and the Worker answers 403 to anyone but the owner. A refusal is the same gate the other
// admin pages show. Grants are explicit rows keyed by Discord id, never a role (the DR says why).
//
// What is NOT here: publishing. A version reaches the catalogue only through the release script and
// its publish token, so a stolen browser session cannot ship code to members' PCs.
//
// Every value from the API — addon names, changelogs, member and device names — is written with
// textContent. Nothing is inserted as HTML.
import {
  ADDON_ID_MAX, DEFAULT_API, TOKEN_KEY, createApi, describeError, filterMembers, formatAgo, formatBytes,
  formatDate, listOf, normAddon, normDevice, normMember, validAddonId,
} from "./api.js?v=20261202-1";

const $ = (id) => document.getElementById(id);

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function button(text, cls, onClick) {
  const b = el("button", cls, text);
  b.type = "button";
  if (onClick) b.addEventListener("click", () => onClick(b));
  return b;
}

function outcome(node, message, kind = "") {
  node.textContent = message || "";
  node.className = `admin-outcome${kind ? ` admin-outcome--${kind}` : ""}`;
}

function status(message, kind = "error") {
  const box = $("admin-status");
  if (!box) return;
  box.textContent = message || "";
  box.className = `forum-status admin-status${message ? ` admin-status--${kind}` : ""}`;
  box.hidden = !message;
}

function gate(reason) {
  const main = $("admin-main");
  if (main) {
    main.replaceChildren();
    main.removeAttribute("aria-busy");
  }
  $("admin-gate").hidden = false;
  $("admin-gate-reason").textContent = reason;
}

function table(headings, rows) {
  const t = el("table", "addons-table");
  const head = el("tr");
  for (const h of headings) {
    const th = el("th", null, h);
    th.scope = "col";
    head.append(th);
  }
  const thead = el("thead");
  thead.append(head);
  const tbody = el("tbody");
  for (const cells of rows) {
    const tr = el("tr");
    for (const c of cells) {
      const td = el("td");
      if (c instanceof Node) td.append(c); else td.textContent = String(c ?? "");
      tr.append(td);
    }
    tbody.append(tr);
  }
  t.append(thead, tbody);
  const wrap = el("div", "addons-table-wrap");
  wrap.append(t);
  return wrap;
}

const state = { api: null, addons: [], members: [], membersLoaded: false, membersError: null };

// --- Catalogue --------------------------------------------------------------------------------

function overview() {
  const box = el("section", "admin-access");
  box.append(el("h2", "admin-access-title", "Catalogue"));
  if (!state.addons.length) {
    box.append(el("p", "admin-empty", "No addons yet. Create one below, then publish a version with the release script."));
    return box;
  }
  box.append(table(["Addon", "Latest", "Published", "Size", "Members"], state.addons.map((a) => {
    const name = el("a", null, a.name);
    name.href = `#addon-${a.id}`;
    return [name, a.latest ? a.latest.version : "—", a.latest ? formatDate(a.latest.publishedAt) : "—",
      a.latest ? formatBytes(a.latest.size) : "—", String(a.grantees.length)];
  })));
  return box;
}

function createForm() {
  const box = el("section", "admin-access");
  box.append(el("h2", "admin-access-title", "New addon"));
  box.append(el("p", "admin-empty",
    "Creates the catalogue entry. It has no versions and nobody can see it until you grant access and publish."));
  const form = el("form", "admin-command");
  const field = (label, input) => {
    const l = el("label", "admin-field");
    l.append(el("span", "admin-field-label", label));
    input.className = "admin-input";
    l.append(input);
    form.append(l);
    return input;
  };
  const id = field("Id", Object.assign(document.createElement("input"),
    { type: "text", placeholder: "zugmarket", required: true, maxLength: ADDON_ID_MAX, autocomplete: "off", spellcheck: false }));
  const name = field("Name", Object.assign(document.createElement("input"),
    { type: "text", placeholder: "ZugMarket", required: true, maxLength: 80, autocomplete: "off" }));
  const desc = field("Description", Object.assign(document.createElement("input"),
    { type: "text", placeholder: "One line", maxLength: 300, autocomplete: "off" }));
  desc.classList.add("addons-input-wide");
  const go = el("button", "admin-action", "Create");
  go.type = "submit";
  form.append(go);
  const result = el("p", "admin-outcome");
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const v = { id: id.value.trim(), name: name.value.trim(), description: desc.value.trim() };
    if (!validAddonId(v.id)) {
      outcome(result, "The id is lower-case letters, digits, dashes and underscores (up to 64), starting with a letter or digit, e.g. zugmarket. The release script publishes under it and it can't be changed later.", "error");
      return;
    }
    if (!v.name) { outcome(result, "A name is needed.", "error"); return; }
    go.disabled = true;
    outcome(result, "Creating…", "pending");
    try {
      await state.api.createAddon(v);
      outcome(result, `Created ${v.name}.`, "ok");
      form.reset();
      await reload();
    } catch (err) {
      outcome(result, describeError(err), "error");
    } finally {
      go.disabled = false;
    }
  });
  box.append(form, result);
  return box;
}

// --- One addon: access and versions -----------------------------------------------------------

function addonCard(a) {
  const card = el("section", "admin-card");
  card.id = `addon-${a.id}`;
  const head = el("header", "admin-card-head");
  head.append(el("h2", null, a.name));
  head.append(el("span", "admin-level", a.id));
  card.append(head);
  if (a.description) card.append(el("p", "addons-desc", a.description));

  // Who has access.
  const access = el("div", "admin-commands");
  access.append(el("h3", "admin-commands-title", "Who has access"));
  const result = el("p", "admin-outcome");
  if (!a.grantees.length) {
    access.append(el("p", "admin-empty", "Nobody yet. You don't need a grant yourself to manage it."));
  } else {
    const list = el("ul", "addons-grantees");
    for (const g of a.grantees) {
      const li = el("li", "admin-grant");
      li.append(el("span", "admin-grant-who", g.name || g.id));
      if (g.name) li.append(el("span", "addons-id", g.id));
      li.append(button("Remove", "admin-action admin-action--danger addons-small", async (b) => {
        if (!window.confirm(`Remove ${g.name || g.id}'s access to ${a.name}?\n\nTheir app stops receiving updates for it; what is already installed stays on their PC.`)) return;
        b.disabled = true;
        outcome(result, "Removing…", "pending");
        try {
          await state.api.revoke(a.id, g.id);
          await reload(`Removed ${g.name || g.id} from ${a.name}.`);
        } catch (err) {
          b.disabled = false;
          outcome(result, describeError(err), "error");
        }
      }));
      list.append(li);
    }
    access.append(list);
  }
  access.append(memberPicker(a, result));
  access.append(result);
  card.append(access);

  // Versions.
  const versions = el("div", "admin-commands");
  versions.append(el("h3", "admin-commands-title", "Versions"));
  if (!a.versions.length) {
    versions.append(el("p", "admin-empty", "Nothing published yet. Members see it once the release script publishes a version."));
  } else {
    const list = el("ol", "addons-versions");
    for (const v of a.versions) {
      const li = el("li", "addons-version");
      const line = el("p", "addons-version-head");
      line.append(el("span", "addons-version-name", v.version || "?"));
      line.append(el("span", "admin-substate", ` ${formatDate(v.publishedAt)} · ${formatBytes(v.size)}`));
      li.append(line);
      if (v.changelog) li.append(el("p", "addons-changelog-text", v.changelog));
      if (v.sha256) li.append(el("p", "addons-id", `sha256 ${v.sha256}`));
      list.append(li);
    }
    versions.append(list);
  }
  card.append(versions);
  return card;
}

/** Search the forum's known members and grant one. Only members not already granted are offered. */
function memberPicker(a, result) {
  const wrap = el("div", "addons-picker");
  const label = el("label", "admin-field");
  const inputId = `pick-${a.id}`;
  label.htmlFor = inputId;
  label.append(el("span", "admin-field-label", "Add a member"));
  const input = document.createElement("input");
  input.type = "search";
  input.id = inputId;
  input.className = "admin-input addons-input-wide";
  input.placeholder = "Search by name or Discord id";
  input.autocomplete = "off";
  label.append(input);
  wrap.append(label);
  const options = el("ul", "addons-picker-results");
  options.setAttribute("aria-label", `Members who could be given ${a.name}`);
  wrap.append(options);

  const render = () => {
    options.replaceChildren();
    if (state.membersError) {
      options.append(el("li", "admin-empty", `Couldn't load members: ${state.membersError}`));
      return;
    }
    const q = input.value.trim();
    if (!q) return;
    if (!state.membersLoaded) {
      options.append(el("li", "admin-empty", "Still loading members…"));
      return;
    }
    const found = filterMembers(state.members, q, a.grantees.map((g) => g.id), 8);
    if (!found.length) {
      options.append(el("li", "admin-empty", "No member matches. Someone has to sign in on the forums once before they can be added."));
      return;
    }
    for (const m of found) {
      const li = el("li");
      const b = button("", "admin-action addons-pick", async () => {
        b.disabled = true;
        outcome(result, `Giving ${m.name || m.id} access…`, "pending");
        try {
          await state.api.grant(a.id, m.id);
          await reload(`${m.name || m.id} can now install ${a.name}.`);
        } catch (err) {
          b.disabled = false;
          outcome(result, describeError(err), "error");
        }
      });
      b.append(el("span", "admin-grant-who", m.name || m.id));
      if (m.name) b.append(el("span", "addons-id", m.id));
      li.append(b);
      options.append(li);
    }
  };
  input.addEventListener("input", render);
  return wrap;
}

// --- Devices ----------------------------------------------------------------------------------

async function devicesSection() {
  const box = el("section", "admin-access");
  box.id = "devices";
  box.append(el("h2", "admin-access-title", "Devices"));
  box.append(el("p", "admin-empty",
    "Every PC the Nossuary Addons app is signed in on. Revoking one signs that app out at its next check; a sign-in also expires by itself 90 days after it was made, however often it is used."));
  const result = el("p", "admin-outcome");
  let devices;
  try {
    devices = listOf(await state.api.devices(), "devices").map(normDevice).filter((d) => d.active);
  } catch (err) {
    box.append(el("p", "admin-outcome admin-outcome--error", describeError(err)));
    return box;
  }
  if (!devices.length) {
    box.append(el("p", "admin-empty", "No app is signed in."));
    return box;
  }
  devices.sort((x, y) => (y.lastSeen ?? -Infinity) - (x.lastSeen ?? -Infinity));
  box.append(table(["Member", "Device", "Last seen", ""], devices.map((d) => {
    const who = d.userName || d.userId || "—";
    const seen = el("span", null, formatAgo(d.lastSeen));
    if (Number.isFinite(d.lastSeen)) seen.title = new Date(d.lastSeen).toISOString();
    const revoke = button("Revoke", "admin-action admin-action--danger addons-small", async (b) => {
      if (!window.confirm(`Revoke ${who}'s app on "${d.deviceName || "this device"}"?\n\nIt stops receiving addons until they sign in again from the app.`)) return;
      b.disabled = true;
      outcome(result, "Revoking…", "pending");
      try {
        await state.api.revokeDevice(d.id);
        await reload(`Revoked ${who}'s ${d.deviceName || "device"}.`);
      } catch (err) {
        b.disabled = false;
        outcome(result, describeError(err), "error");
      }
    });
    return [who, d.deviceName || "—", seen, revoke];
  })));
  box.append(result);
  return box;
}

// --- Page -------------------------------------------------------------------------------------

async function reload(message = "") {
  const data = await state.api.adminAddons();
  state.addons = listOf(data, "addons").map(normAddon)
    .sort((x, y) => x.name.localeCompare(y.name));
  const main = $("admin-main");
  const parts = [overview()];
  for (const a of state.addons) parts.push(addonCard(a));
  parts.push(createForm());
  parts.push(await devicesSection());
  main.replaceChildren(...parts);
  main.removeAttribute("aria-busy");
  status(message, "ok");
}

async function loadMembers() {
  try {
    state.members = listOf(await state.api.members(), "members").map(normMember)
      .sort((x, y) => (x.name || x.id).localeCompare(y.name || y.id));
    state.membersError = null;
  } catch (err) {
    state.members = [];
    state.membersError = describeError(err);
  }
  state.membersLoaded = true;
}

async function boot() {
  document.documentElement.classList.remove("no-js");
  let token = null;
  try {
    token = window.localStorage.getItem(TOKEN_KEY);
  } catch {
    gate("This browser is blocking storage, so this page can't keep you signed in.");
    return;
  }
  if (!token) {
    gate("Sign in on the forums first — this page uses the same Discord session.");
    return;
  }
  const cfg = window.OSSUARY || {};
  state.api = createApi({
    base: cfg.addonsApiUrl === undefined ? DEFAULT_API : cfg.addonsApiUrl,
    token,
    onSignedOut: () => gate("Your sign-in has expired. Sign in again on the forums."),
  });
  if (!state.api.configured) {
    gate("The addons service isn't set up on this site yet.");
    return;
  }
  try {
    // Members load alongside, so the picker is ready; a failure there is shown in the picker and
    // does not stop the rest of the page.
    const members = loadMembers();
    await reload();
    await members;
  } catch (err) {
    if (err.status === 401) return;                          // onSignedOut already gated
    if (err.status === 403) { gate("Only the owner can manage addons."); return; }
    gate(describeError(err));
  }
}

if (typeof document !== "undefined" && document.getElementById("admin-main")) boot();
