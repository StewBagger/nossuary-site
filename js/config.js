// Site configuration. Everything a non-developer should need to change lives here.
// A value left null hides or disables the thing it drives rather than showing a broken link.
window.OSSUARY = {
  // Permanent invite to the Null Ossuary Discord, landing in #welcome. Created by Chamberlain
  // 2026-09-13 with max_age 0 (never expires, unlimited uses) — checked against the Discord API.
  discordInvite: "https://discord.gg/PtMaTp385b",

  // Server ID for the live Discord panel (public, not a secret). The panel reads Discord's widget
  // feed, which only answers while "Enable Server Widget" is on. null = no panel.
  discordGuildId: "1548053028240752670",

  // Projects shown under "In the niches". `status` is free text; `url` null = no link.
  // PUBLIC SITE: nothing employer/customer-related, no internal hostnames, IPs or security posture.
  projects: [
    {
      name: "AI engineering workbench",
      kind: "AI development",
      status: "In daily use",
      blurb: "The setup this site was built with: AI agents working through custom MCP tool servers, a git-backed knowledge vault they read and write, subagents for search and review, and hooks and health checks that enforce the rules instead of hoping they're remembered.",
      tags: ["MCP", "Agents", "Python", "Node"],
      url: null,
    },
    {
      name: "JeevesBot",
      kind: "Automation",
      status: "Open source",
      blurb: "A Discord bot that runs a Project Zomboid dedicated server: lifecycle control, scheduled restarts, mod update detection, chat relay, player tracking and event control. Windows and Linux; the public repo is the exact build running the live servers.",
      tags: ["Python", "Discord", "RCON"],
      url: "https://github.com/StewBagger/Jeeves",
    },
    {
      name: "Chamberlain",
      kind: "Automation",
      status: "In development",
      blurb: "A self-hosted Discord community bot: anti-raid onboarding, moderation, activity-based ranks, and plugins that bridge Discord to game servers in both directions.",
      tags: ["Discord", "Python", "Self-hosted"],
      url: null,
    },
    {
      name: "Jeeves Ecosystem",
      kind: "Code",
      status: "Live on Steam Workshop",
      blurb: "A family of Project Zomboid mods — claims, zones, hordes, airdrops, in-game computers and more — shipped through an experimental-to-stable pipeline with automated pre-release audits.",
      tags: ["Lua", "Modding", "CI gates"],
      url: "#mods",
    },
    {
      name: "Unattended routines",
      kind: "Automation",
      status: "Running nightly",
      blurb: "Scheduled agents that work overnight — sweeping player feedback against the actual code and triaging what's real — then report their own verdict in the morning.",
      tags: ["Scheduling", "Agents", "Triage"],
      url: null,
    },
    {
      name: "nossuary.com",
      kind: "Web",
      status: "You're looking at it",
      blurb: "A static site with no build step and no open ports at home, deployed from git. Live server status is pushed out through a Cloudflare Worker; a contact relay is next.",
      tags: ["HTML", "CSS", "GitHub Pages"],
      url: null,
    },
  ],

  // Game servers. Naming: "Null" + the kind of place the game is set in. `game` shows as a tag on the
  // card and in the hero's live strip. `ip` and `port` are shown as separate copy fields (Project
  // Zomboid's Add Server form takes them apart); `id` keys into the status document.
  // `password` is optional and only for a server that cannot be joined without one — a deliberately
  // public join password, never a staff credential, because this repo and this page are public.
  servers: [
    {
      id: "pz-stable",
      game: "Project Zomboid",
      name: "Null County",
      subtitle: "Build 42 · declared null and void",
      ip: "play.nossuary.com",
      port: "16261",
      tag: "Stable",
    },
    {
      id: "pz-experimental",
      game: "Project Zomboid",
      name: "Null County Proving Grounds",
      subtitle: "Experimental · new mod builds land here first",
      ip: "play.nossuary.com",
      port: "16263",
      tag: "Experimental",
    },
    {
      id: "en-null-shroud",
      game: "Enshrouded",
      name: "Null Shroud",
      subtitle: "1.0 from launch day · fresh world, 16 slots",
      ip: "play.nossuary.com",
      port: "15637",
      // Enshrouded will not let you join without one, so the address alone is useless here.
      // This is the Friend-tier password and nothing more: in Enshrouded the password IS the
      // role, so the staff password must never be put in this file — the repo is public.
      password: "nossuary",
      tag: "Stable",
    },
    {
      id: "vs-null-story",
      game: "Vintage Story",
      name: "Null Story",
      subtitle: "1.22.7 \u00b7 no map, no coordinates \u00b7 32 slots",
      ip: "play.nossuary.com",
      port: "42420",
      // No password: Null Story opened to the public on 2026-10-18 and is advertised in the
      // game's own server browser. The eight Null mods it runs are requiredOnClient and are
      // published on the Vintage Story ModDB, so the in-game Mod Manager finds them by name.
      tag: "Stable",
    },
  ],

  // Live status JSON: Chamberlain pushes it to a Cloudflare Worker (outbound only; see README).
  // null = show addresses without live status.
  statusUrl: "https://nossuary-status.stewbagger.workers.dev/v1/status",

  // WoW: Forever guild roster JSON (roster/, js/roster.js): the same Worker and the same
  // outbound-only arrangement as statusUrl — Chamberlain publishes the sign-up sheet, the
  // browser never asks anyone at home for it. Nobody is named here who did not ask to be.
  // null = the roster page says the feed is not wired up yet and still shows the launch date.
  // Changing it means changing connect-src in roster/index.html's CSP too
  // (tests/roster.test.mjs checks), and the DEFAULT_ROSTER copy in js/roster.js (used when a
  // cached config.js predates this key).
  rosterUrl: "https://nossuary-status.stewbagger.workers.dev/v1/roster",

  // Sign in with Steam and Link Battle.net (link/, link/discord/, link/done/ and link/battlenet/,
  // js/link.js). The pages call this Worker's /link/discord/start and /exchange (Discord says who
  // is signing in), then /link/steam/verify or /link/battlenet/start and /exchange. No secret is
  // involved on this side: link tokens are signed and checked by the Worker. null = sign-in pages
  // say linking is unavailable. js/link.js holds a copy of this value and siteOrigin as defaults,
  // for a browser with a stale cached config.js — change them there too.
  linkWorkerUrl: "https://nossuary-status.stewbagger.workers.dev",
  // Steam is told to return to <siteOrigin>/link/done/ with realm <siteOrigin>/ (Battle.net's return,
  // <siteOrigin>/link/battlenet/, is built by the Worker from the same value). MUST equal the
  // Worker's SITE_ORIGIN (deploy/status-worker/wrangler.toml), or every sign-in is refused.
  siteOrigin: "https://nossuary.com",

  // Forum API (forums/, js/forum/*): the forum Worker in Projects/Null_Ossuary/deploy/forum-worker.
  // Reading needs nothing; posting sends the member's sign-in token to this origin and no other.
  // null = the forum pages say the forum is unavailable. Changing it means changing connect-src in
  // the CSP of every forums/**/index.html too (tests/forum.test.mjs checks), and the DEFAULT_API copy
  // in js/forum/boot.js (used when a cached config.js predates this key).
  forumApiUrl: "https://nossuary-forum.stewbagger.workers.dev",

  // Admin portal API (admin/, js/admin/*): the portal Worker in
  // Projects/Null_Ossuary/deploy/portal-worker. It reads the SAME sign-in token as the forum
  // — one Discord session, two Workers — and every write it accepts is QUEUED for Chamberlain,
  // which re-checks the grant before touching a game server. Nothing here can reach one.
  // null = the admin page says the portal is unavailable. Changing it means changing connect-src
  // in admin/index.html's CSP too (tests/admin.test.mjs checks), and the DEFAULT_API copy in
  // js/admin/api.js (used when a cached config.js predates this key).
  portalApiUrl: "https://nossuary-portal.stewbagger.workers.dev",

  // Private addons API (addons/, addons/connect/, admin/addons/, js/addons/*): the addons Worker in
  // Projects/Null_Ossuary/deploy/addons-worker (Web-Development DR-0016). It reads the SAME sign-in
  // token as the forum — one Discord session, three Workers — and mints the Nossuary Addons app's
  // token only into a redirect to the app's own loopback listener (js/addons/api.js checkRedirect).
  // null = the addons pages say the service is unavailable. Changing it means changing connect-src
  // in the CSP of addons/index.html, addons/connect/index.html and admin/addons/index.html too
  // (tests/addons.test.mjs checks), and the DEFAULT_API copy in js/addons/api.js.
  addonsApiUrl: "https://nossuary-addons.stewbagger.workers.dev",
  // The Nossuary Addons Windows app is downloaded from the same Worker (GET /v1/app/installer,
  // members with a grant), so it needs no setting of its own here.

  // Endpoint of the contact-form relay (a serverless function that forwards to a
  // private Discord channel). null = the form points people to Discord instead.
  // NEVER put a Discord webhook URL here: this file is public.
  contactEndpoint: null,

  // Published mods, one entry per mod that a visitor can actually go and get.
  //
  // `store` picks where `id` points: "steam" is a Workshop item id (from each stable mod's
  // workshop.txt in Projects/Jeeves_Ecosystem) and "moddb" is a Vintage Story ModDB ASSET id.
  // The asset id, not the mod's url alias -- an alias can be changed by whoever owns the mod
  // page, and none of the Null mods has one set, so show/mod/<assetid> is their only address.
  //
  // Experimental builds are unlisted, and so is any mod without a store entry — a card with
  // nowhere to go is worse than no card. As of 2026-10-18 every Null mod is published, so all
  // eight are listed. `game` groups the list, one heading per game in first-seen order.
  //
  // Names and blurbs here MUST match the forum board for the same mod -- forum-worker's
  // test/seed.test.js asserts it across the two repos.
  mods: [
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Claims", id: "3674013419", blurb: "Property, vehicle and animal ownership with faction sharing and expiry — replaces vanilla safehouses." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Zones", id: "3739941052", blurb: "Paint regions onto the map and give each its own rules: loot, zombie population, PvP." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Hordes", id: "3672042113", blurb: "Unpredictable horde night events that keep every player on edge." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Drops", id: "3672451284", blurb: "Randomised airdrops and large supply events with loot worth fighting over." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Journals", id: "3674452315", blurb: "Write your progress into a journal and recover XP, recipes and map knowledge after death." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Personal Computer", id: "3693550188", blurb: "Working computers and a PDA: arcade games, training disks, printing, hacking." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Solar Arrays", id: "3737412008", blurb: "Solar panels, inverters and batteries to run your base off-grid." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Build", id: "3705530591", blurb: "Craft recipes for walls, frames, fences, stairs, floors and props from loaded tile packs." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's QoL", id: "3687487317", blurb: "Quality-of-life improvements for Build 42, all-in-one or as individual sub-mods." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Patches", id: "3684025083", blurb: "Compatibility patches and vanilla Build 42 bug fixes. No configuration needed." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Integration", id: "3660924327", blurb: "The shared framework the ecosystem builds on, plus the optional Discord bridge." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's NPC", id: "3805072153", blurb: "Living, talking survivors that hold a post, deal, and fight for their lives - the framework Traders and Events build on." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Traders", id: "3805072419", blurb: "Staffed, guarded trading posts with a finite currency you have to go out and find." },
    { game: "Project Zomboid", store: "steam", name: "Jeeve's Events", id: "3805071987", blurb: "World events planned out of sight and found rather than announced: convoys, holdouts, hordes, a wandering merchant." },
    { game: "Vintage Story", store: "moddb", name: "Null Compass", id: "69456", blurb: "Three compasses and the temporal beacon they point at. Bearings, never positions." },
    { game: "Vintage Story", store: "moddb", name: "Null Lockdown", id: "69462", blurb: "Hardcore navigation: no world map, no coordinate readouts, and the server-side leaks closed too." },
    { game: "Vintage Story", store: "moddb", name: "Null Claims", id: "69465", blurb: "Land claiming without commands: one hotkey opens a window that drives vanilla's own claim system." },
    { game: "Vintage Story", store: "moddb", name: "Null Cartography", id: "69534", blurb: "Survey with a sextant, record it in a field notebook, then ink your chart at the cartography table." },
    { game: "Vintage Story", store: "moddb", name: "Null Smithy", id: "74584", blurb: "Makes the smith load-bearing: metal tools are a smithed head, a seasoned haft and a rivet." },
    { game: "Vintage Story", store: "moddb", name: "Null Arts", id: "74585", blurb: "The breeding ladder for the four crops it never covered: fennel, cassava, pineapple, licorice." },
    { game: "Vintage Story", store: "moddb", name: "Null Skills", id: "74586", blurb: "A maintained fork of XLib and XSkills for 1.22: thirteen skill trees, 185 abilities." },
    { game: "Vintage Story", store: "moddb", name: "Null Classes", id: "74588", blurb: "Fourteen trades, freely chosen. Your class is what others need from you; any can be earned." },
  ],

  // Games with a Null server planned but nothing to join yet, shown under the servers as "Coming soon".
  // null or [] = no row.
  // Emptied 2026-10-18: Vintage Story was the only entry and Null Story went live that day, so
  // it moved into `servers` above. Leaving it here as well put a "coming soon" card beside the
  // live one.
  comingSoon: [],

  // Ko-fi page for the Support section and its nav link. null = no Support section.
  kofiUrl: "https://ko-fi.com/kronosmedia",

  // Outbound links. Entries with a null url are not shown.
  links: [
    { label: "GitHub", detail: "Open-source code, starting with JeevesBot", url: "https://github.com/StewBagger" },
    { label: "Steam group", detail: "Server invites and events", url: null },
  ],
};
