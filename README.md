# Nossuary Site

The public website for **Null Ossuary** at `nossuary.com`. Plain static HTML/CSS/JS — no build
step — served from GitHub Pages.

Intent, decisions and open threads live in the vault
(`Vaults/JeevesVault/Web-Development/`, DR-0001 and DR-0002). This tree owns the code.

## Layout

| Path | What |
|---|---|
| `index.html` | the page |
| `css/style.css` | all styling; palette from `Projects/Null_Ossuary/branding` |
| `js/config.js` | **the only file most changes need**: Discord invite, servers, status URL, contact endpoint, links |
| `js/main.js` | rendering, live status polling, contact form |
| `link/index.html` | Sign in with Steam, where the #welcome LINK button lands (`/link/`): asks the Worker's `/link/discord/start` and sends the member to Discord to confirm who they are. Ignores any query (a `?t=` is refused by design — see TAB BINDING in `js/link.js`). `noindex` |
| `link/discord/index.html` | Where Discord returns (`/link/discord/`, registered as the redirect URI of Chamberlain's Discord application): posts `code` + `state` to the Worker's `/link/discord/exchange`, then sends the browser to Steam with nossuary.com as realm. `noindex` |
| `link/done/index.html` | Where Steam returns (`/link/done/`): requires the `t` this tab was handed on `/link/discord/`, then posts Steam's answer to the Worker's `/link/steam/verify` and shows the result. `noindex` |
| `tests/` | `node --test tests/` — see Test |
| `js/link.js` | all three sign-in pages' logic; ties the Discord state and the link token to the browser tab in sessionStorage; strips the query from the address bar on load, never renders a URL value. Reads `linkWorkerUrl` and `siteOrigin` from `config.js`, falling back to built-in copies when a cached `config.js` lacks them — `siteOrigin` must match the Worker's `SITE_ORIGIN`. The three pages load `style.css`, `config.js` and `link.js` with a `?v=` build stamp: bump it in all three pages when any of those files changes |
| `forums/` | The native forum (`/forums/`, `board/?b=`, `thread/?t=&page=#p-`, `new/?b=`, `auth/`). Static shells: every board, thread and post comes from the forum Worker's API v1 (`forumApiUrl` in `config.js`; backend in `../Null_Ossuary/deploy/forum-worker`). Each page carries a CSP whose `connect-src` must name that API's origin. `new/` and `auth/` are `noindex`; `auth/` is where Discord returns and strips its query on load |
| `js/forum/` | ES modules for the forum: `api.js` (client; token in localStorage `nossuary.forum.token`, sent only to `forumApiUrl`; 401 clears it), `auth.js` (Sign in with Discord: state tied to the tab in sessionStorage, return path limited to `/forums/` and `/addons/`), `markdown.js` (post bodies: RAW text to DOM nodes, the XSS boundary), `render.js`, `composer.js`, `boot.js` (header session area) and one `page-*.js` per route. Every page `<script>` and every relative `import` carries the same `?v=` stamp as the link pages — bump them all together (a test fails if they disagree) |
| `tests/fixtures/fake-forum-api.mjs` | In-memory stand-in for the forum API with sample data, for local preview: `node tests/fixtures/fake-forum-api.mjs 8788`, then serve a *copy* of the site whose `config.js` and forum CSPs point at `http://127.0.0.1:8788` (never commit that change). Tokens `fake-staff`, `fake-member`, `fake-nonmember`, `fake-screening`, `fake-timeout` in localStorage sign in without Discord |
| `robots.txt` | allows everything and names the sitemap. Keep pages out of search with a `noindex` meta tag, never a `Disallow` (a blocked crawler cannot read the tag) |
| `admin/` | **Server controls** (`/admin/`), `noindex`. The game servers' control layer and the only way to reach it — there is no Discord command for any of it (Discord-Automation DR-0012). Signs in with the SAME token as the forum (one Discord session, two Workers) and talks to the portal Worker in `../Null_Ossuary/deploy/portal-worker` (`portalApiUrl` in `config.js`). **Nothing here touches a game server**: every action is queued, and Chamberlain re-checks the per-server grant before acting, so a button being drawn is never the thing that authorised it |
| `admin/polls/` | **Poll authoring** (`/admin/polls/`), `noindex`. Staff open a poll, save a reusable template, close or reschedule a running one. Same session and same Worker as `/admin/`. **Nothing here posts anything**: every write is queued, and Chamberlain re-checks whether the member may open a poll at all before it acts. The splash-art preview is a CSS likeness and says so — the real card is drawn by Pillow on Chamberlain and cannot be asked for from a browser |
| `js/admin/` | ES modules for the portal: `api.js` (client; no DOM, so `node --test` runs it), `page.js` and `page-polls.js`. Same `?v=` stamp rule as the forum, checked by `tests/admin.test.mjs`, which also checks the CSP's `connect-src` matches `portalApiUrl` and that the page inserts nothing as HTML |
| `addons/` | **Private WoW addons** (Web-Development DR-0016), `noindex` and not in the sitemap. `addons/` is *My addons* (what the signed-in member may install, plus the Nossuary Addons app download — `addonsAppUrl` in `config.js`, null until the download location is decided). `addons/connect/` is where the Windows app sends the member with `?port=&state=&device=`: it signs in with the FORUM'S session (the forum's sign-in returns here, query intact), asks before connecting, then follows the Worker's redirect only if it is `http://127.0.0.1:<same port>/callback` with the same state (`checkRedirect` in `js/addons/api.js`). Backend: `../Null_Ossuary/deploy/addons-worker` (`addonsApiUrl` in `config.js`) |
| `admin/addons/` | **The owner's addons page** (`/admin/addons/`), `noindex`: catalogue, versions and changelogs, per-addon grants (member picker), and the app's signed-in devices with revoke. Owner only — the Worker answers 403 to anyone else. Publishing is NOT here: versions arrive only through the release script and its publish token |
| `js/addons/` | ES modules for the three addons pages: `api.js` (client and pure helpers; no DOM, so `node --test` runs it), `page-connect.js`, `page-mine.js`, `page-admin.js`. They import `js/forum/` modules, so their `?v=` stamp is the forum bundle's — bump them together. `tests/addons.test.mjs` checks the stamp, each page's CSP against `config.js`, `noindex`/sitemap absence, and the redirect check |
| `roster/` | **The WoW: Forever guild roster** (`/roster/`). Hand-written, not generated — `tools/build_guides.py` renders the class guides and nothing else. Reads one JSON document (`rosterUrl` in `config.js`, the same Worker as `statusUrl`) the way `main.js` reads live status: `no-store`, a failure is a degraded message and never an empty roster, and a document older than fifteen minutes says so. Its CSP's `connect-src` must name that API's origin |
| `js/roster.js` | The roster page: an ES module whose logic is DOM-free above `boot()` so `node --test` reaches it (the `js/forum/api.js` arrangement). Holds `DEFAULT_ROSTER` and the launch date as the page's own copies, for a browser with a stale cached `config.js` and for the document the Worker serves before anything is published (`generated` and `launch` null, no class list, bare `by_faction`). Nothing is inserted as HTML; a class accent from the feed is checked against a hex pattern and set through the CSSOM, never as a style attribute. Each character carries `char_name` and a member-written `note` — free text, so it is whitespace-collapsed and clamped to 140 characters and reaches the page as text like every other value from the feed. The note lives behind a **disclosure button** on the character's line in the **by-class view only** (no note, no button): press it and the note opens in a bubble in the same cell — `aria-expanded`, `aria-controls`, an accessible name naming that character, Escape to close and focus back, one open at a time, and a click anywhere else closes it. The bubble is in flow rather than an absolute popover, because the table scrolls horizontally and a popover would be clipped by it. The profession and role views list the same character once per profession and per role, where a note would repeat and bury the coverage answer |
| `css/roster.css` | roster styling only, loaded by that one page — the same per-section arrangement as `guides.css`, so `style.css` keeps its own `?v=` stamp |
| `crypt/` | **The Null Crypt opening cutscene** (`/crypt/`), `noindex` and not in the sitemap: a link to share, with `og:video` tags so Discord embeds the player. One `<video>`, no scripts. The video and poster are `assets/crypt/null-crypt-opening.mp4` and `-poster.jpg`; replace both files in place to publish a new cut |
| `sitemap.xml` | the indexable pages (`/`, `/forums/`, `/privacy/`). Add a page here when one is added; bump its `<lastmod>` when its content changes |
| `assets/` | web-sized derivatives of the Null Ossuary branding set |
| `assets/mods/<modid>/` | item and block renders the Null Vintage Story mods' ModDB descriptions link to (192 px WebP, drawn by `Null_Mods/tools/vsrender.py`). The ModDB pages hotlink these exact paths, so renaming or removing one breaks a live store page |
| `CNAME` | custom domain for GitHub Pages (`nossuary.com`) — removing it breaks the domain; the apex A records in No-IP point at GitHub |

## Preview locally

```
python3 -m http.server 8765 --bind 127.0.0.1
```

then open http://127.0.0.1:8765/.

## Test

```
node --test tests/
```

`tests/link.test.mjs` runs `js/link.js` in a VM with a stand-in page and sessionStorage: the tab
binding (link/done/ never posts a token this tab was not handed; link/ ignores `?t=`), plus one
end-to-end run against the real Worker handler from `../Null_Ossuary/deploy/status-worker` when that
checkout is present. `tests/roster.test.mjs` covers the roster's pure logic: staleness and the unpublished document (`generated` null is "not published yet", not a fault), the launch-date fallback, that an unnamed member is in every count and every view, that an untaken profession or role is a visible gap rather than an omitted row, that a colour from the feed is a hex triplet before it reaches a CSS property, that a member's free-text note is rendered as text and cannot inject markup and that its disclosure button behaves (the by-class view is rendered against a stand-in document, the way the forum's markdown is, and the button is really pressed), and that the page's CSP, cache-bust stamp, sitemap entry and nav agree with `config.js`, `sitemap.xml`, `index.html` and the generator. `tests/forum.test.mjs` covers the forum's markdown renderer (including XSS vectors), the sign-in callback's tab binding and return-path check, the API client's 401/429/network handling, and that every forum page's CSP and build stamp agree with `config.js`. No dependencies.

## Rules

- **Nothing secret goes in this repo.** It is public. A Discord webhook URL in `config.js` would be
  scraped and abused within hours — the contact form posts to a relay, never to Discord directly.
- **No port opens at home** for the site, the form, or live status (Web-Development DR-0002).
  Status is *pushed out* from home as JSON; the browser never queries a game server.
- **Deploying is owner-run.** Pushing to the Pages branch publishes to the world.
- **Unknown is not offline.** The status UI shows grey "unavailable" when it cannot read status,
  never red.

## Regenerating assets

From `Projects/Null_Ossuary/branding` with ImageMagick, e.g.
`magick splash_davinci_1920x1080.png -strip -resize 1920x -quality 72 assets/hero-1920.webp`.
The splash's left third is deliberately empty shadow — the hero copy sits there; do not recentre.
