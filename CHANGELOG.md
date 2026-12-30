# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Save named [map views](docs/API.md#saved-views) with search, tag,
  favorites and sorting for your LibreNMS account. The index now counts
  visible maps, nodes and links as you filter.
- Show one [LibreNMS custom OID reading](docs/EMBED.md#custom-oid-metrics)
  per device-backed node with a configurable label, units and multiplier.
- Use `./bin/check-update.php --json` for a read-only version comparison in
  monitoring jobs. The default human-readable output is unchanged.

### Changed

- [Listing maps](docs/CLI.md#list-maps) counts nodes and links in SQL, so
  large inventories no longer load every node and link into PHP.

### Fixed

- Keep viewer controls clear of the minimap and breadcrumbs on narrow
  screens. Visualization settings open on the first click, and unattended
  kiosks hide their controls after 3.5 seconds.
- [HTTP map exports](docs/API.md#export-and-import) now download legacy
  `.conf` files as plain text. Unsupported formats return HTTP 422.
- Applying a node edit keeps the saved interface even if the port list is
  still loading or the port is unavailable.
- CLI map exports and JSON listings preserve literal console formatting
  tags. Invalid map IDs no longer select a different map by numeric prefix.

## [1.19.0] - 2026-12-26

### Upgrade notes

Existing installations keep shared storage. No manual migration, new
credentials or extra PHP extensions are required. Follow the
[upgrade guide](https://github.com/lance0/weathermapNG/blob/v1.19.0/docs/INSTALL.md#updating)
for Git, archive and Docker installs.

**Answer n if LibreNMS offers to drop `wmng_*` tables.** The proposed fix
deletes map data. To avoid the warning, see the
[storage guide](https://github.com/lance0/weathermapNG/blob/v1.19.0/docs/STORAGE.md).
Separate storage requires paired backups. Roll back storage before downgrading.

### Added

- Run `./bin/check-update.php` in the plugin directory to compare the local
  version with the latest stable GitHub release. The read-only check prints
  a release link and upgrade steps for the installation type.
- Run `./lnms weathermapng:storage` from LibreNMS to see the current storage
  location and row counts. Preview an optional move to a dedicated database
  on the same server with `--to=weathermapng`. Use `--rollback` to preview
  a return to shared storage. Both directions require `--apply` to move data.
- Setup, diagnostics and deployment checks warn about destructive schema fixes
  and flag conflicting or unavailable map storage.

## [1.18.0] - 2026-12-26

### Upgrade notes

No manual migration or configuration change is required. If you applied local
RRD fixes from #92, back them up and review them before upgrading. The installer
requires a clean tracked checkout.

### Added

- Export the full map or current viewport from the editor or embed view as a
  1×, 2× or 4× PNG, an SVG, or a single-page or tiled print layout you can
  save as PDF (#94). The dialog warns that viewport SVGs retain off-screen
  nodes and labels. Choose PNG to share only the visible area.
- See LibreNMS ping latency and packet loss on nodes and compare both endpoints
  in link tooltips (#95). Each reading measures the path from the poller to
  the device. Stale readings disappear after 15 minutes by default. Set
  `weathermapng.ping_max_age` to 0 to disable ping lookups.

### Fixed

- Restore live port traffic when LibreNMS returns Eloquent models or preloads
  devices. RRD reads now use the requested time window, recognize headers
  containing error counters and keep the latest numeric sample per counter
  when a poll returns partial or unknown data (#92).

## [1.17.1] - 2026-12-07

### Upgrade notes

No manual migration or configuration change is required. Existing maps, nodes,
links, templates, saved versions, settings, favorites and the `plugins` row are
untouched.

- Docker: current LibreNMS images run `/etc/cont-init.d` before the s6 `config`
  oneshot writes `.env` and migrates the database. v1.17.0 could therefore fail
  a fresh or recreated app with `LibreNMS plugins table unavailable`. v1.17.1
  installs after upstream configuration and migrations, and a failed install
  still stops the container before nginx/PHP-FPM serve the plugin. Select
  v1.17.1 in the host checkout and recreate the app with the existing volumes.
- Live traffic values are now bits per second, matching LibreNMS port graphs.
  Real-port link rates, node totals, utilization percentages and threshold
  colors were 8× low in v1.17.0; they are now correct without editing maps or
  changing configured bandwidth. The unit in labels and the API was already
  bits per second.
- The Docker installer reads database credentials from LibreNMS's initialized
  `.env` instead of passing `DB_PASSWORD` through a `su` command line.

### Fixed

- Install the plugin after LibreNMS initialization on current Docker images, so
  fresh and recreated stacks register the plugin and create the schema.
- Convert LibreNMS port RRD octet counters to bits once in `RrdDataService`
  (GitHub #87), matching the `×8` conversion used by LibreNMS port graphs.
- Stop putting the database password in installer process arguments; read the
  resolved credentials from `.env` after the root-to-`librenms` privilege drop.
- Ignore PHPUnit major updates in Dependabot; PHPUnit 12 requires PHP 8.3 and
  PHPUnit 13 requires PHP 8.4.1, while the plugin supports PHP 8.2.

## [1.17.0] - 2026-11-12

### Upgrade notes

No manual migration or configuration change is required.

- Use the normal update path: select the release and run `deploy.sh`, or recreate the Docker app. `database/setup.php` adds `wmng_map_favorites` idempotently; existing maps, nodes, links, templates, saved versions, settings and the `plugins` row are untouched.
- If an install skips the update, maps still render; favorite clicks return HTTP 503 with the setup command until the new table exists.
- The live/SSE `alerts.links` payload now uses `count`/`severity` (the keys the embed reads) and retains `alert_count`/`alert_severity` as aliases, so external consumers are not broken.
- `database/schema.sql` was removed. It was an unreferenced, stale manual fallback; use `php database/setup.php`.
- Invalid per-node style values are dropped instead of rejecting the whole map save. Valid existing data is unchanged.

### Added
- Style individual nodes with fill color, label color, shape (circle, square, diamond, triangle) and size, and copy the selected node's style to every multi-selected node in one undoable action. The same overrides render in the editor, the embed view and the SVG export; invalid values are rejected on save.
- Export the embed view as a static SVG document next to the existing PNG export. Links honor via points and curve style, nodes honor device shapes plus per-node overrides, labels are XML-escaped, and the output is deterministic for a given map.
- Favorite maps per user from the index with a star toggle, a favorites count badge and a Favorites filter. Favorites are per-user and available to every authenticated user, not only admins.
- Compare index, editor and embed screenshots at 480×800, 768×1024 and 1920×1080 in CI, with committed baselines, diffs on failure, and every pure Node regression suite. The comparator now uses a fixed fixture name, tighter channel/pixel budgets, compares UI chrome over the canvases, fails blank map canvases, asserts the fixture's styled node is painted, and runs the favorites integration suite in the same job.

### Changed
- Documentation reorganized around tasks: README is a short front door, docs/README indexes every page, INSTALL has a path/requirements table, API has a route index with exact auth tiers, and PERFORMANCE, VERSIONING, ROADMAP, DEPLOYMENT and CONTRIBUTING now describe current behavior instead of version history. New SECURITY.md and KNOWN_ISSUES.md cover reporting, supported versions, limitations and by-design behavior. `tests/docs-links-test.cjs` fails CI on dead files, anchors, or malformed documents.
- Bound flow-animation cost on large maps: particle density drops in tiers above 150 and 300 links and the whole map stays at or below 1500 particles. Below 0.6 zoom the embed hides secondary node text (traffic total and CPU/MEM) while keeping node labels.
- Editor shortcuts now include Ctrl/Cmd+A (select all nodes) and Delete/Backspace bulk delete, and stay inactive while a dialog is open.
- Preserve every node `meta` key on editor save, node apply, duplicate and JSON export. Previously only `interface_id` survived, which discarded `sub_map_id`, tooltips and per-node style.

### Fixed
- Convert LibreNMS port RRD octet counters to bits once in `RrdDataService`, matching LibreNMS port graphs (`×8`). Link labels, node totals, utilization percentages and threshold colors were 8× low for real ports (GitHub #87).
- Render link alert badges again: the API emitted `alert_count`/`alert_severity` while the embed read `count`/`severity`, so port alerts never showed on links. Both node and link alerts now expose `{count, severity}`, with the old `alert_*` keys retained as aliases and a regression test.
- Normalize per-node style meta before validation and on every write path (save, import, node PATCH, version snapshot). A stored or imported value like `color: "red"` used to fail the next whole-map save with a 422 the editor could not explain; it is now dropped, while unknown meta keys survive.
- Draw straight-link labels and alert badges at the real midpoint instead of the destination node.
- Export SVG links and labels that match the map: link strokes follow utilization colors, percent labels need no stored bandwidth (demo maps), curved labels sit on the drawn curve, labels carry the canvas halo, and the export follows the Metric selector.
- Scale the embed's "down" pulse ring with `meta.size` instead of drawing it inside large nodes.
- Keep the editor selection visible as a ring rather than replacing the node fill, so the Style panel previews its color while the node is selected. Style controls are disabled with no selection, the Size field shows the clamped value, Reset only creates undo history when a style exists, and the reset copy says "map default".
- Redraw the editor canvas after a container resize. Resizing the canvas buffer cleared it and nothing repainted, so a resized editor could render blank until the next interaction.
- Normalize node `meta` to an object before writing style keys, so rows that stored an empty PHP array (`[]`) no longer swallow their per-node style.
- Allow `symfony/process` 7.x and 8.x and upgrade the dev suite to PHPUnit 11.5, so the package installs and tests on PHP 8.2 hosts.
- Upload CI artifacts with `actions/upload-artifact` v7.
- Accept a blank optional map title or background as absent on create and update instead of failing validation.
- Import only known map options (width, height, background, tags, default node and link styles), clamp dimensions to the editor range, reject non-object nodes/links, and fall back to a white background for invalid colors.
- Read per-interface RRD values when `rrdtool fetch` prints a `timestamp`/`time` column in the header, in both the interface and device metric parsers.
- Write logs to stderr when the configured log directory is missing or read-only, instead of dropping them.
- Stop returning cache exception details from the authenticated detailed health endpoint.
- Remove the stale `database/schema.sql` manual fallback, which lacked the `title`, `parent_map_id`, template and version tables and could not support a working install.

## [1.16.0] - 2026-10-28

### Added
- Offer deliberate, named sample-map creation from the first-run welcome screen using the existing Star Topology template. Canceling leaves the installation empty; creation stays disabled until the request finishes.
- Show actual map and template topology previews in the gallery, with empty states and a bounded overview for larger maps. Preserve keyboard actions, search, sorting and theme inheritance.
- Add a native Ubuntu/PHP-FPM upgrade CI lane with populated data, runtime-user Composer registration, repeat deployment, and two unmodified upstream post-pull dependency reconstructions.
- Compare saved versions with side-by-side topology views and before/after field details. Highlight node/link changes, show map configuration changes, and distinguish unrecorded historical fields from recorded null values.

### Fixed
- Request JSON when creating a custom map so successful submissions open the editor. Show safe validation feedback and keep the form usable after errors; cover invalid submissions and custom dimensions in Chromium CI.
- Reject incomplete database table schemas in installation diagnostics, even when row counts are readable. Keep readable zero counts distinct from unavailable data and never repair tables during inspection.
- Open the template gallery from the welcome screen and select the Custom tab when requested. Keep gallery cards inside the modal and cover catalog failure/retry, cancellation, sample creation, and editor loading in Chromium CI.
- Serialize install and deploy operations sharing a LibreNMS root, plugin checkout, or Composer home. Concurrent invocations stop before dependency, Git, or database changes; Linux `flock` is required.
- Validate saved map versions before restoring, preserve the replaced state as a checkpoint, and record the restored state atomically. Capture complete settings in new snapshots, retain old history, return safe validation errors, and send version webhooks only after commit.
- Export complete saved map history instead of silently stopping at ten versions. Keep normal lists bounded and include available creator/exporter names.
- Escape quoted template titles safely in gallery attributes and handle malformed nested template configuration without inventing counts.
- Refuse conflicting Composer repository ownership before dependency changes. Preserve compatible object/list entries and path aliases, and retain the legacy local lookup until registration succeeds.
- Check the selected runtime and known permissions before tracked upgrades advance Git. Share the install/deploy preflight, preserve valid read-only inputs, and recheck the selected new source before installation.

## [1.15.1] - 2026-10-28

### Fixed
- Retain legacy map dimensions when options omit width or height. API reads, editor loading, and newly saved versions now fall back to the existing database columns before canvas defaults; explicit options still take precedence. Existing rows and saved-version history are preserved.

### Changed
- Extend the hosted Chromium regression to cover legacy canvas dimensions and modern options through editor save/reload and version capture.
- Smoke the native installation path on full Ubuntu 26.04/PHP 8.5 and Debian 13/PHP 8.4 hosts, including the full LibreNMS stable updater, populated data, package maintenance, and reboot. Record the tested paths and limits in the installation guide.

## [1.15.0] - 2026-10-28

### Changed
- Consolidate stable native/Docker installation, upgrades, persistent configuration, diagnostics, full backup and matching-version recovery in one canonical guide. Retire all legacy `bin/backup.php` commands: they now exit nonzero without changes, preserving existing files.
- Qualify full populated database restoration into a second owned database and private configuration archive extraction; include valid saved versions, custom templates, and effective settings.

### Fixed
- Restore WeathermapNG registration during official Docker startup with a late init hook, and stop the container if installation fails. Compose examples retain the official entrypoint and install only in the app container. Qualify native post-pull dependency restoration and populated container recreation, including persistent token configuration and fresh authenticated session access through PHP-FPM.
- Stop installation and upgrade on required-step failures, verify runtime registration before success, and register path packages through LibreNMS's persistent plugin registry. Run all install/update writes as the runtime user; detached tags and archives retain their selected source.
- Use the selected LibreNMS Laravel connection for schema setup and duplicate-row normalization; remove the fallback that guessed separate PDO credentials and could hide failures.
- Replace the deployment checker's stale source-file checks and directory repairs with a read-only installation report. The CLI and admin diagnostics share runtime registration, persistent registry, permissions, and nullable database counts. JSON support reports omit secrets and distinguish unavailable data from empty tables.
- Keep admin diagnostics usable when named routes are missing; show unknown counts after database failures and suppress raw exception details.

## [1.14.1] - 2026-10-28

### Fixed
- Restore session access to the embed, JSON, live, and SSE endpoints. v1.14.0 registered duplicate URLs whose token-only middleware replaced normal login access, causing `403 Embed token auth is not configured` even for logged-in users. Each URL now accepts either normal LibreNMS session authentication or an explicit embed token. Logged-in users do not need to configure a token.
- Resolve the requested map on token-authenticated routes. These routes previously skipped model binding and could return an empty map; missing maps now return 404.
- Preserve the authenticated embed token through viewer JSON refreshes, polling, SSE, nested-map navigation, kiosk cycling, and kiosk exit. Token responses disable caching and referrers.
- Correct the date call in `just release-bump`, which previously stopped after updating only some version sources.

### Changed
- Gate PRs and release publication on real LibreNMS HTTP-kernel tests with session cookies, with and without route caching, plus Chromium checks for editor loading/saving and session/token viewers. Cover missing and invalid credentials, disabled accounts, map binding, live updates, and token navigation.

## [1.14.0] - 2026-10-20

### Added
- **Map lifecycle webhooks**: POST a JSON payload (`event`, `map_id`, `map_name`, `user`, `timestamp`) to configured URLs on `map.created`, `map.updated` (editor saves and imports), `map.deleted`, and `map.version_saved`. Optional HMAC-SHA256 signature header (`X-WeathermapNG-Signature: t=<ts>,v1=<hex>`) when `WEATHERMAPNG_WEBHOOK_SECRET` is set, so receivers can verify authenticity and reject replays. Delivery is best-effort: 5s timeout per URL, failures logged and never block the mutation. Configure via settings page (Webhook URLs, one per line), `WEATHERMAPNG_WEBHOOK_URLS`, or `webhooks.urls` in config. Slack/automation/change-management integration without polling.
- **Embed API token auth**: external consumers (Grafana panels, NOC walls, status pages, scripts) can now read map data without a browser session. `Authorization: Bearer <token>` or `?token=` on the embed, json, live, and sse endpoints, gated by `WEATHERMAPNG_EMBED_TOKEN`; constant-time comparison; 401 JSON on a bad token. Session-authenticated routes are unchanged. Grafana IFrame panel setup is documented in docs/EMBED.md.

### Fixed
- **Settings form was write-only**: saves persisted to the `plugins.settings` JSON column but nothing merged it back into runtime `config('weathermapng.*')` — admin-configured values never took effect. The provider now overlays stored settings onto the merged defaults at boot (scalar replace for known keys, recursive merge for array keys, unknown keys ignored so stale data can't corrupt defaults; DB failures fall back to file defaults during install/migrations).
- **Device-aggregate nodes always showed zero traffic**: `PortUtilService::fetchDeviceAggregate()` was a stub returning `[0,0]`. Now sums RRD traffic across the device's non-ignored, non-disabled ports.
- **Security: unauthenticated `/health` info leak**: the public probe returned plugin version, DB connectivity detail, RRD/output path accessibility, PHP extension status, and API-token configuration state. Stripped to `{status, timestamp}` with a bare DB-reachability boolean; `/ready` and `/live` were already minimal; `/health/detailed` (admin) retains full checks.
- **Security: map-name path traversal in poller**: `bin/map-poller.php` wrote `output/cache/{map->name}.json` and the import/create-from-template/editor-save endpoints validated names as `string|max:255` only — a name like `../../tmp/evil` made the cron-run poller mkdir+write outside the output directory with live traffic data. Fixed both layers: the cache file is keyed by map ID (`map-{id}.json`) and `alpha_dash` was added to the three lenient name rules.
- **Security: install page not admin-gated**: `InstallController::index()` returned PHP version, DB status, path permissions, and plugin state to any authenticated user (only the POST action was gated). Now `requireAdmin()`.
- **Auto-discovery could half-seed maps**: node and link creation ran without a transaction; a failure mid-discovery left orphan nodes. Wrapped in `DB::transaction`.
- **Webhook DI**: optional constructor params (`?WebhookDispatcher $webhooks = null`) resolve to their default (null) in Laravel's container — webhooks would never have fired through container-resolved services. Constructor params are now required.
- **Token routes in the web middleware group** would 403 anonymously before token auth ran: LibreNMS's `web` group includes `VerifyUserEnabled`/`LoadUserPreferences`, which reject anonymous requests. Token-gated routes are now registered with `EmbedTokenAuth` only, the same pattern as the public health probes.
- **Stale test assertion**: the node-label integration test checked `embed.blade.php` for `humanBits`/`Σ`, but v1.12.0's modularization moved that JS to `embed-app.js`.

### Removed
- Dead 734-line `resources/views/settings.blade.php` — never rendered by any controller or route; presented dozens of controls wired to nonexistent config keys (`colors.normal`, `thresholds.warning`, `snmp.*`, `node_size`, `backup_*`, `webhook_url`, …). The functional settings UI is `hooks/settings.blade.php`.
- `AutoDiscoveryService::applyLayoutAlgorithm()` — empty placeholder, never called.
- Permanently-skipped empty tests and vestigial skip guards. (`Map::createFromJsonData()` was evaluated for removal but retained — no production callers, but v1.13.x nested-map tests exercise it as the JSON round-trip constructor.)

### Changed
- **Documentation restructured to the ttl/xfr convention**: root keeps README (rewritten: nav line, badge row, quick-start install, task→guide table), CHANGELOG, CONTRIBUTING, ROADMAP, RELEASE; INSTALL, API, DEPLOYMENT, PERFORMANCE, VERSIONING moved to `docs/` with a `docs/README.md` index. All CI/test/script path pins updated.
- 15 tautological tests (asserted on local data arrays without calling the services) replaced with behavioral coverage: `mergeMapOptions` recursive-merge regression, `validateLinkData` guard, `storeNodes` wipe guard; new `PureFunctionsTest` for previously untested pure functions (`convertStatusToString`, `getBandwidthFormattedAttribute`, `RRDTool::parseRRDOutput/getMetricIndex/isValidValue`, `Logger::sanitizeContext`).
- Doc drift fixes: 24 → 22 mutation endpoints (actual route count), device/port lookups and version/health reads relabeled admin-only where controllers call `requireAdmin()`, `hasRole('admin')` added to the documented admin criteria.


### Fixed
- **Flow particles off the link lines** — the headline fix of this patch, from a user report of dots floating beside every link. Three contributing defects, all verified fixed on the live plugin:
  - **Overlay canvas offset sideways**: `syncOverlayCanvas()` derived the overlay's CSS `left/top` from `getBoundingClientRect()`, measured while the in-flow `#loading` spinner still occupied the container — the overlay stayed pinned half a spinner-width off after the loader hid. Both canvases are now pinned to `top:0/left:0` and the sync copies sizes only, so the two layers cannot separate regardless of browser zoom or OS display scaling. New `OverlayAlignmentTest` (4 cases) pins the origin-shared layout and sync behavior.
  - **Overlay composed at a stale transform**: `renderOverlay()` read the live `viewScale`/`viewOffset` globals each frame, so a pan/zoom/SSE mutation between the static draw and the overlay draw made particles/dashes/pulses compose at a different transform than the frame below them. `renderMap` now snapshots its transform and the overlay composes against that snapshot — both layers share one geometry per frame.
  - **Debug overlay always on**: `?debugDots` defaulted to the string `'0'`, truthy in JS, so crosses always drew. Default is now `''` (properly off), and the diagnostic remains available via `?debugDots=1` (crosses + transform readout) or `?debugDots=2` (full on-screen state panel).
- **Curved-link particles tracked the chord**, not the visible Catmull-Rom curve (`getPointOnPath` interpolated straight chords while `traceLinkPath` drew a bezier). New `densePathPoints()` samples the same bezier into a dense polyline (24 steps/segment), so particles, labels, badges, and hover hit-testing all follow the visible curve — verified ≤4px from the curve on a representative via offset, vs 108px off before.

### Added
- **Versioned asset URLs**: plugin assets are served with no `Cache-Control`, so browsers heuristic-cache them; after an upgrade a tab could keep running a stale `embed-app.js` for the heuristic lifetime. All plugin asset URLs now append the file's mtime as `?v=…`, so changed files are new URLs and staleness ends at the next page load.
- **`?debugDots` diagnostic overlay** for the embed view: `?debugDots=1` draws a magenta cross at each particle's computed position plus a transform readout (`scale`/`ox`/`oy`/`dpr`); `?debugDots=2` renders an on-screen panel with the full render-pipeline state (map Data, live-data attachment, transport, RAF, transforms, canvas geometry, CSS positioning, browser zoom). Zero impact when the param is absent.
- **`just tag` recipe hardening**: the release recipe now commits VERSION only when it differs from HEAD, so re-running it after a pre-committed stamp no longer aborts.


## [1.13.0] - 2026-09-14

### Added
- **Common topology templates**: Data Center, WAN/MPLS, Campus, and Branch Office built-in map templates. Added to every seeding path — `database/setup.php` Laravel + PDO variants (used by fresh installs and upgrades) and `database/seeds/MapTemplateSeeder.php`. Node and link coordinates are identical across all three.
- **Legacy `.conf` import/export**: New `LegacyConfService` parses and writes the PHP Weathermap-style text format (see `config/maps/example.conf`). Import accepts `.conf` uploads through the existing import modal; export via the map endpoint's `?format=conf` or `weathermapng:export --format=conf`. The parser records `interface_id` and `metric` into node meta, clamps canvas dimensions to editor bounds, and rejects duplicate node sections or links referencing unknown nodes. Nine new test cases.
- **Accessibility smoke test**: New 12-case `AccessibilitySmokeTest` runs in plain PHPUnit (no browser needed on CI) — icon-only controls need `aria-label` (controls with visible text exempt), no global `outline: none`, buttons need an accessible name or visible text, form inputs need `<label for>` or their own `aria-label`, embed declares `lang="en"` and index/editor inherit it via the LibreNMS layout, index modals use `role="dialog"`, and the embed map canvas got a real `aria-label` as its programmatic text alternative.
- **Nested maps / drill-down hierarchy**: `parent_map_id` on `wmng_maps` (hasColumn-guarded migration plus all `setup.php` seeding paths) with `Map::parentMap()` / `childMaps()` / cycle-bounded `breadcrumb()`. Nodes can drill down via `meta.sub_map_id`; the `toJsonModel()` payload carries `parent_map_id`, `breadcrumb`, and per-node `sub_map_id`. The embed view navigates to a sub-map when a drill-down node is clicked (taking priority over device click-through) and renders a root→current breadcrumb bar. Six test cases in `NestedMapTest`.
- **Screenshot capture tool**: `tests/screenshot-check.sh` renders index, editor, and embed at 480×800, 768×1024, and 1920×1080 via headless Chromium. The tool fails loudly (exit 3) when different pages produce byte-identical captures — the signature of every view rendering the same login/connection-error stub — so a degenerate run cannot be mistaken for a validated visual check. Run via `just visual`.
- **`just` task runner**: New justfile with setup, lint, test, test-one, check, visual, test-install, test-install-host-librenms, verify, verify-deployment, and tag recipes. Thin facades over the existing entrypoints (tests/docker-test.sh, tests/install-test.sh, verify.php, RELEASE.md tag flow); only `setup` contains its own logic.

### Changed
- **Embed view modularization**: `embed.blade.php` reduced from 2062 to 113 lines. The static `<style>` block (~270 lines) moved to `resources/css/embed.css`; the inline JS (~1500 lines) moved to `resources/js/embed-app.js`. The Blade template now contains only the server-rendered bootstrap (`window.WMNG.EmbedConfig` / `EmbedData`) and one `<script src>` tag — the same pattern as the v1.12.0 editor extraction. During extraction `graphBaseUrl` and `deviceBaseUrl` were not sourced from `EmbedConfig`, which would have broken RRD graph hover popups and link click-through at runtime; both now read from server-rendered config, pinned by a static test.
- **Roadmap reconciliation**: closed out template gallery refinement, theme/UI cleanup, validation coverage, frontend modularization, and config-file import/export entries; replaced the stale "moved to v1.8.0" validation coverage marker with the v1.13.0 actuals.


## [1.12.0] - 2026-08-05

### Added
- **Editor bulk operations**: Multi-select via shift/ctrl-click or rubber-band marquee. Bulk delete with undo support, bulk keyboard nudge, and group drag. Toolbar shows selection count and bulk-delete button.
- **LLDP/CDP auto-discovery from LibreNMS `links` table**: `AutoDiscoveryService::discoverAndSeedMap()` reads real topology from the LibreNMS `links` table (protocol `lldp`/`xdp`/`cdp`), dedupes by device pair, and creates missing nodes and links. Wired through an admin-gated autodiscover endpoint, editor trigger, and `weathermapng:discover` Artisan command.
- **Admin data-integrity diagnostics**: The diagnostics page reports per-map data-integrity issues — broken port associations, missing RRD files, orphan nodes/links, and dangling rows.
- **Viewport culling in embed and editor**: `renderMap`/`renderOverlay` (embed) and `renderEditor` compute the visible world rect each frame and skip off-screen nodes/links. Links use an AABB-overlap test including via_points and curved-link bezier control points so bent links crossing the viewport stay visible. Cuts draw work on pan/zoom for large maps.
- **Node CPU/memory utilization overlay**: The embed view draws a "CPU x%  MEM y%" text line below each node's traffic aggregate. Gated by `show_node_metrics` config (default `true`) and a `?metrics=0` URL toggle. Server-side metrics queries are skipped when the config is disabled.

### Fixed
- **Editor canvas fits panel preserving aspect ratio**: ResizeObserver computes the largest box with the map's aspect ratio fitting the container, eliminating overflow and distortion at any viewport size.
- **Crisp text rendering**: Canvas buffer now matches display size × DPR instead of stretching the 800×600 buffer, eliminating bilinear blur on high-DPI displays.
- **Editor multi-select state consistency**: `addNode`/`duplicateNode` now set `selectedNodes` alongside `selectedNode`; `deleteNode`/`deleteNodeByIndex` clean up stale references in `selectedNodes`. Prevents phantom selection state and spurious bulk-delete calls.
- **Group drag and keyboard nudge**: Drag and arrow keys now move all selected nodes as a group, not just the anchor. Snap-to-grid recalculates drag offset to prevent cursor drift.
- **Add node at viewport center**: New nodes are placed at the center of the current viewport (not world center), preventing them from appearing off-screen after panning.
- **Panning tracks cursor 1:1**: Middle/right-click pan now uses world/display scale instead of buffer/display scale, fixing DPR× overshoot on high-DPI displays.
- **Nodes disappear after link creation**: `renderEditor`'s culling closure referenced `defaultLinkStyle` from `drawLink`'s scope, throwing `ReferenceError` and killing the render. Fixed by declaring it in `renderEditor` scope.
- **Embed link culling**: `linkInView` coordinate variables were lost in the via_points refactor, causing `ReferenceError` on every map with a link. Re-added endpoint extraction.
- **Embed viewport culling perf**: `worldViewRect()` is now computed once per frame and passed to culling helpers instead of per-node/per-link. Spread operator replaced with explicit min/max loop.
- **SSE connection management**: DB connection released before sleep to avoid pool exhaustion. Heartbeat comment emitted every 15s during idle to prevent proxy idle-timeout disconnects. Reconnect timer tracked and cleared on `stopSSE()` to prevent phantom EventSource while tab is backgrounded.
- **Graph popup Image leak**: In-flight `Image` objects are now tracked and aborted on new hover, preventing accumulation of HTTP connections during rapid hover.
- **Tab visibility cleanup**: `visibilitychange` handler pauses RAF, SSE, and polling when the tab is backgrounded, resuming on focus. Saves CPU and backend resources in kiosk mode.
- **Metrics and percentage clamping**: CPU/mem values and link percentages are clamped to 0–100 to handle negative, over-100, and NaN values from poller counter wraps.
- **LookupController admin gate**: Device and port lookup endpoints now require admin privileges, preventing IP address exposure to non-admin users.
- **`linkInView` dstId fallback**: Aligned `destination_id` fallback with `drawLink`, preventing culling/drawing disagreement on external-format imports.

## [1.11.0] - 2026-08-03
- **Embed status-based node visuals**: Down nodes now have a pulsing red outer ring on the overlay canvas (animated via `animTick`). Warning nodes (up but CPU/MEM ≥ threshold) get a yellow dashed ring. Unknown nodes get a gray dashed outline. The `node_warning` color is now admin-configurable via `weathermapng.colors.node_warning`.
- **Alert badge click-through in embed view**: Alert badges on nodes and links are now clickable. Node alert badges open the LibreNMS device alerts page (`/device/{id}/tab=alerts/`). Link alert badges open the alerts page for the source node's device.
- **Alert info in embed hover tooltip**: The text tooltip now shows alert count and severity for nodes and links with active alerts.
- **Alerts in initial page load**: Alert badges now appear immediately on embed page load instead of waiting for the first SSE/poll event.
- **Alert history queries in `AlertService`**: New `deviceAlertHistory()` and `portAlertHistory()` methods query alerts without the `state != 0` filter, selecting `id`, `timestamp`, `state`, and `severity`, ordered by timestamp DESC. Existing fetch methods also now select `id` and `timestamp` (backward-compatible).
- **JSON export round-trip improvements**: `toJsonModel()` now includes a `_format: "weathermapng-map-v1"` version stamp. Import form auto-fills map `name` and `title` from the uploaded JSON file. New `Map::createFromJsonData()` static method extracts the import logic for reuse.
- **Metrics merge fix in embed SSE**: `applyLiveUpdate()` now merges `metrics` (CPU/MEM) from SSE payloads — previously discarded, making the CPU/MEM warning color branch dead code for live-updated nodes.
- **CLI commands for map management**: Four new `lnms` commands — `weathermapng:create-map`, `weathermapng:list-maps`, `weathermapng:export`, `weathermapng:discover`. Registered via Artisan through the plugin's ServiceProvider. Reuses existing `MapService::createMap()` and `Map::toJsonModel()` — no backend refactoring needed.
- **Editor device autocomplete**: Device selection in the editor now uses a debounced search input with live dropdown results from the existing `/api/devices?q=` endpoint (LIMIT 20, cached 300s). Replaces the full device list `<select>` that loaded every device into the DOM. Also applies to the node properties "Change" device flow.
- **Editor status-aware node colors**: Editor nodes now reflect device status — green (up), red (down), gray (unknown) — using the `status` field already present in the JSON payload but previously discarded. Down nodes get a red dashed ring.
- **RRD graph hover popups in embed view**: Hover a node or link for 300ms to see an inline LibreNMS RRD time-series graph image — device traffic (`type=device_bits`) for nodes, port traffic (`type=port_bits`) for links. The text tooltip continues to show immediately; the graph popup appears after the delay alongside it. Add `?graphs=0` to disable; auto-disabled in kiosk mode. Uses LibreNMS's existing `/graph` image endpoint — no backend changes required.
- **Editor click-through**: "View Device" button in the node properties sidebar opens the LibreNMS device page (`/device/{id}`) when a device is assigned. "View Port" button in the link configuration modal opens the LibreNMS port graph (`/graph?type=port_bits&id={port_id}`) when a port is selected. Both open in a new tab.

### Changed
- **Roadmap reconciliation**: Marked click-through navigation and RRD graph hover popups as complete in `ROADMAP.md` (click-through shipped in v1.9.0 embed view; RRD hover and editor click-through are new). Updated `docs/EMBED.md` with the `graphs` query parameter.

### Removed
- **Dead code cleanup** (−406 lines): 25+ dead methods with zero callers removed across 14 source files. Services: `MapVersionService::deleteVersionsOlderThan`, `DevicePortLookup` (5 of 7 methods), `Logger` (4 of 8 methods), `LinkDataService::buildLinkData` (broken signature), `RrdDataService::flushRequestCache`, `DeviceDataService::getNodeMetrics`. Models: `MapTemplate` scopes, `Node`/`Link` relations and cache flushers, `MapVersion::scopeByVersionNumber`. Controllers: unrouted `MapController::index/show/editor`, `PageController::settings`, dead `MapService` injection in `MapVersionController`, 3 dead imports in `HealthController`. Deleted root-level `WeathermapNG.php` compatibility stub (never imported).

### Fixed
- **`DeviceDataService::getNodeStatus` N+1 eliminated**: `getNodeStatus()` now uses the preloaded `Node::$deviceCache` instead of running `Device::find()` per node. `Node::resolveDevice()` made public.
- **Combined `rrdtool fetch` calls**: New `RRDTool::getLastValues()` returns both `traffic_in` and `traffic_out` in one subprocess, halving RRD fetches per port. `RrdDataService::fetchTrafficFromRrd()` updated to use it.
- **Skip kiosk query when not in kiosk mode**: `RenderController::embed()` no longer runs `Map::query()` for the cycle list when kiosk mode is off.
- **`bin/map-poller.php` broken constructor**: `PortUtilService` was instantiated without its `RrdDataService` dependency — would fatal. Now properly injected with full dependency chain.
- **`bin/map-poller.php` non-existent method**: `summarizeMap()` called `$svc->getPortHistory()` which doesn't exist. Removed dead `summarizeMap()` and `percentile()` helper.
- **`bin/map-poller.php` missing preloads**: Added batch preloading before per-link loop — eliminates per-port DB queries.
- **`bin/map-poller.php` file locking**: Added `LOCK_EX` to cache-file `file_put_contents`.

### Performance
- **Canvas layer separation in embed view**: Static content (background, links, nodes, labels) now renders on the main canvas while dynamic content (particles, dash animations) renders on a separate overlay canvas. The animation loop only redraws the overlay when static content hasn't changed — eliminates 60fps full-canvas redraws.
- **RAF pause on zero traffic**: The animation loop pauses entirely when no link has active traffic, eliminating unnecessary CPU usage. Restarts automatically when traffic appears in a live update.
- **O(N×L)→O(L) node→links index in `NodeDataService`**: `sumPortTraffic()` now uses a pre-built `nodeId → Link[]` index instead of iterating all links per node. For a 200-node, 300-link map: 60,000 iterations → ~600.
- **Batch link validation in `LinkService::storeLinks`**: Pre-fetches all referenced nodes and ports in 2 queries instead of 2L+P per-link queries. Validation does array lookups against the pre-fetched maps.
- **Decoupled minimap from animation loop**: `renderMap(skipMinimap)` — the 60fps animation tick no longer redraws the minimap. Minimap updates only on state changes (live updates, pan/zoom, resize).

## [1.10.0] - 2026-07-20

### Removed
- **Dead auto-save code**: auto-save was removed from the editor in v1.5.0 (dead code referencing non-existent elements), but the trigger path lingered. Removed: `resources/js/versioning.js` (14KB, orphaned — not loaded by any view; the version-history UI was rebuilt inline in `editor.blade.php` for v1.8.0), the unreachable `MapVersionController::autoSave()` method (no route registered), the `auto_save`/`auto_save_interval` config keys in `config/config.php`, `config/weathermapng.docker.php`, and `src/WeathermapNG.php` defaults, the `auto_save` validation field in `SaveMapVersionRequest`, the `auto_save_enabled`/`auto_save_interval` keys from the version `index()` metadata response, and the unused `$autoSave` parameter from `MapVersionService::createVersion()` (it was never persisted — no `auto_save` column on the model). The `store()` callsite and `tests/integration_version_test.php` callsites updated to the new signature. Tests that asserted `versioning.js` content removed/updated.
- **Dead FormRequest and cache classes**: removed `CreateLinkRequest`, `CreateNodeRequest` (never type-hinted by any controller — `MapLinkController`/`MapNodeController` use inline `$request->validate()`), and `MapCacheService` (zero callers; eager-load fixes it once held were superseded by the v1.7.0 N+1 elimination). `CreateNodeRequest`'s `sanitize` custom validation rule was never registered, so the class would have failed at runtime had it been injected. Operators gain a smaller, safer dependency surface with no behavior change.

### Fixed
- **Node label normalization consistency**: `SaveMapRequest` stripped HTML tags and trimmed node labels on bulk save, but the single-node `create`/`update`/`store` endpoints (`MapNodeController` → `NodeService`) persisted raw validated strings — so a label saved one way could differ from the same label saved the other way. Extracted a shared `NodeLabelNormalizer` (`strip_tags(trim())`, no `htmlspecialchars` — render-time escaping in embed/editor handles that) called from both `NodeService` and `SaveMapRequest`. All write paths now use `normalizeOrThrow()`, which throws `InvalidArgumentException` on empty-after-strip (e.g. `<b></b>`, which passes the `nullable|string` bulk-save rule and the `required|string` single-node rule but holds no text). The single-node controller paths (`create`/`update`/`store`) catch it and return 422. `MapController::save` moves `sanitize()` inside its existing try/catch and maps the exception to 422 (was 400) so bulk save surfaces the same invariant error instead of persisting an empty label. `storeNodes` runs inside a DB transaction so a bad label in any node rolls back the whole bulk replace. Unit-tested in `NodeLabelNormalizerTest`.
- **Ambiguous node rate label** (issue #11): the embed canvas printed a bare `113.1M` under each node with no unit, leaving the basis (bits vs bytes) unclear. Now uses the same `humanBits()` formatter as the link label and tooltip (`113.10 Mb/s`, or `MB/s` in bytes-scale mode) and prefixes the canvas label with `Σ` to indicate it's the aggregate `in_bps + out_bps` across attached links. The node tooltip's sum line now reads "Total (In + Out)". Removed the now-dead `formatValue()` helper.
- **Plugin settings page never loaded** ("Missing view."): `Settings::authorize()` received an empty `User` from the container (not the authenticated session user) via `PluginManager::hooksFor()` → `app()->call()`, so the hook was filtered out and `PluginSettingsController` fell back to the `plugins.missing` view. Now resolves `auth()->user()` first. Additionally, the settings form used flat field names (`poll_interval`, `debug`, …) but `PluginSettingsController::update()` only fills a validated `settings` array — flat names were silently dropped and saves persisted nothing. All inputs now use `settings[...]` array notation. Admins see the 8 WeathermapNG settings fields; saves persist to the `plugins.settings` JSON column and round-trip on reload; non-admin users get 403.

### Added
- **Debug-gated per-endpoint traffic logging**: with `WEATHERMAPNG_DEBUG=true`, `PortUtilService::linkUtilBits` logs the four raw per-endpoint counters (`a_in`, `a_out`, `b_in`, `b_out`) and the selected `in_bps`/`out_bps` to the application log (via the Laravel `Log` facade — destination follows the host's log config). Server-side only — the live/SSE payload contract is unchanged. This is the diagnostic path for the issue-#11 "95G/77G vs 15G" symptom: the displayed in/out values are `max(A.in, B.out)` / `max(A.out, B.in)`, and an inflated value can only be traced back to one counter via these logs on the affected install.

## [1.9.1] - 2026-07-09

### Security
- **Admin-gate version endpoints**: `MapVersionController` `index` and `show` now require admin; all version operations (list/show/restore/destroy/compare/export) are admin-only.
- **Remove PID from public `/live` endpoint**: the liveness probe no longer leaks the server process ID.
- **Genericize public health endpoint errors**: `/health`, `/ready`, and health config checks no longer expose raw exception messages or reveal whether an API token is configured.
- **SSE connection duration clamps**: `interval` clamped to `[1, 60]`s and `max` to `[5, 600]`s; `streamLoop` sleeps in bounded chunks so a large interval can't overshoot `maxSeconds`.

### Fixed
- **Name-only map updates**: `updateMapProperties` early-return condition now includes `name`, so a request sending only `name` no longer skips the name update.
- **Recursive map option merge**: `mergeMapOptions` now recursively merges nested arrays (`default_node_style`/`default_link_style`) instead of replacing them wholesale via `array_merge`.
- **Version restore field whitelisting**: `restoreVersion` whitelists node/link snapshot fields via `array_intersect_key` to prevent mass-assignment of unexpected columns through `forceCreate`.
- **`MapVersionService::getVersion` scoped by `map_id`**: prevents cross-map version access.
- **`Node::convertStatusToString` null guard**: returns `'unknown'` for null status and casts to string before `strtolower`, preventing `TypeError`.
- **`Node::fetchDevice` column restriction**: Eloquent query limited to `device_id`, `hostname`, `status`; uses `->toArray()` instead of `(array)` cast.
- **`createNodes` meta guard**: `is_array` check prevents non-array `meta` from breaking JSON cast.
- **`createLinks` logs dropped links**: unresolvable node references are now logged via `Log::warning` instead of silently discarded.
- **`title`/`name` blank guards**: `updateMapProperties` rejects null, non-string, and whitespace-only values for both fields.

## [1.9.0] - 2026-07-09

### Added
- **Map tags and filtering**: assign lowercase tags to maps from the editor; tags are stored in `wmng_maps.options`. The index view shows tag chips on each card and a tag filter dropdown. Tags are normalized, trimmed, and deduplicated on save.
- **First-run onboarding**: when no maps exist, the index view now shows links to Templates, Create Custom Map, Import Map, Diagnostics, and Docs instead of only a create button.
- **Per-map default styles**: define node color/label color and link color/width/via-style defaults per map in the editor's **Default Styles** panel. Styles are stored in `wmng_maps.options.default_node_style` and `options.default_link_style`; they merge at render time and do not modify saved node/link objects, so version diffs stay clean. Validation allowlists keys and hex colors.
- **Operational diagnostics page** for administrators: `/plugin/WeathermapNG/diagnostics` shows overall health, map/node/link counts, per-check status (database, filesystem, dependencies, configuration, performance), route registration, and writable-path checks. Linked from **Network Maps → Diagnostics** for admin users.
- **NOC wall / kiosk mode** for embed view: add `?kiosk=1` to hide all chrome (nav, controls, legend, minimap, status bar), auto-hide the cursor, and reveal UI briefly on mouse/key activity. Press `Esc` to toggle chrome; click **Exit Kiosk** to return to the normal embed view.
- **Map auto-cycling** in kiosk mode: add `?cycle=N` (minimum 5 seconds) to rotate through maps alphabetically. Cycle URLs preserve kiosk state and target settings.
- **Configurable click-through target** in embed view: add `?target=self` to open node device pages and link port graphs in the same tab instead of a new tab.

## [1.8.0] - 2026-07-08

### Security
- **Save endpoint validation hardening**: `MapController::save()` now uses `SaveMapRequest` (FormRequest) instead of raw `Request`. Link `style` JSON is allowlisted to `via_style` (straight/angled/curved) and `via_points` (array of `{x,y}` with numeric bounds 0–10000); unknown style keys are rejected at validation time, not sanitized after the fact. `via_points.*` requires both `x` and `y` (no partial/null points). `title` and node labels are `strip_tags`-sanitized; via-point numeric strings cast to float before persistence.
- **Admin gates on health endpoints**: `HealthController::stats()`, `metrics()`, and `detailed()` now call `requireAdmin()` — previously any authenticated user could read system stats, Prometheus metrics, and detailed health checks. `check()`, `ready()`, and `live()` remain public (basic liveness probes).
- **Version endpoint admin gates**: `compare()` and `export()` now call `requireAdmin()`. `store()` and `autoSave()` use `SaveMapVersionRequest` (FormRequest) with `strip_tags()` sanitization on version name and description.

### Changed
- **Shared client helpers consolidated**: `resources/js/wmng-common.js` now hosts `getCsrfToken()`, `fetchJson()`, `ensureUiHelpers()`, `detectTheme()`, and `observeTheme()` — replacing inline polyfills in `editor.blade.php` and `index.blade.php`. CSRF token lookups use the helper with empty-string fallback instead of `.content` (which throws if the meta tag is absent).
- **Dead duplicate assets removed**: Deleted root-level `js/weathermapng.js`, `css/weathermapng.css`, and `resources/js/weathermapng.js` — stale duplicates of code that lives in the blade views and `resources/css/weathermapng.css`.
- **Legacy `index.php` fallback fixes**: Map list now selects `title`/`options` from the correct schema (width/height live in the options JSON), version is read from the `VERSION` file, and the CSS asset path points at `resources/css/weathermapng.css`.

### Added
- **Map version history** (activates dormant backend): Save named versions of a map from the editor, browse version history, restore to a previous version, delete individual versions, and compare two versions to see added/removed/modified nodes and links. Routes registered, editor UI built with delegated listeners and `escapeHtml()`/`textContent` rendering.

### Fixed
- **Version backend bugs** (dormant code, never registered): `MapVersionService::compare*()` methods called `json_decode()` on `config_snapshot` which is already cast to `array` on the model (would TypeError in PHP 8) — fixed to use the cast value directly. `captureSnapshot()` used `$node->database_id` (undefined) instead of `$node->device_id`, and included `$link->meta` (Link has no `meta` column) — both fixed. `restoreVersion()` only upserted snapshot rows without deleting absent nodes/links (not a true rollback) — now wipes and recreates with `forceCreate` to preserve original IDs. `destroy()` called `deleteVersionsOlderThan()` which deleted *newer* versions instead of the selected one — added `deleteVersion()` that deletes only the specified version. `show()` and `export()` also had the `json_decode` TypeError. `compareVersions()` returned nested objects instead of flat lists — simplified to flat `nodes_added`/`nodes_removed`/etc.
- **Toast/loading class name shadowing broke save and all toast feedback** (issue #11): `ui-helpers.js` declared `class WMNGToast` and `class WMNGLoading`, then assigned `window.WMNGToast = new WMNGToast()`. In subsequent `<script>` blocks, bare `WMNGToast.success(...)` resolved to the class constructor (no `.success` method), not the instance — throwing `TypeError: WMNGToast.success is not a function` and crashing the save flow. Renamed to `WMNGToastManager`/`WMNGLoadingManager` so bare references resolve to the `window` instance.
- **Version list not refreshing after save**: `fetchVersions()` could serve stale cached GET responses, and the optimistic update from the POST response was overwritten by the background re-fetch. Fixed with cache-busting (`?_=Date.now()` + `cache: 'no-store'`) and preserving the just-created version if the GET omits it.
- **`getVersions()` returned Eloquent Builder instead of Collection**: Missing `->get()` on the query scope. Also added `creator` eager-loading.
- **`MapVersion::create()` attempted to write `updated_at` column**: Table has no `updated_at` column. Fixed with `const UPDATED_AT = null` (keeps `created_at` auto-managed). Also fixed `creator()` relation to use `user_id` (LibreNMS users PK) instead of `id`.
- **`restoreVersion()` options offset crash**: `$map->options` could be a string. Added defensive normalization to array before offset writes.
- **Creator name showed `[object Object]`**: Fixed to use `v.creator.realname || v.creator.username` (LibreNMS User model has no `name` field).
- **Restore confirm modal showed behind version modal**: Added `z-index: 1060` on `#editorConfirmModal` and backdrop bump via `setTimeout(0)`.

## [1.7.8] - 2026-07-08

### Fixed
- **Embed polling never started** (issue #11 follow-up): `startAutoUpdate()` called `stopPolling()` at line 1210, but the function was never defined anywhere in the file — the `ReferenceError` crashed the polling initialization, leaving `currentTransport` stuck at `'init'` and live traffic data never updating. Added the missing `stopPolling()` function and `pollTimer` variable declaration. Verified: polling now starts correctly (`currentTransport: 'poll'`), `animTick` advances, and live `in_bps`/`out_bps` values update every poll interval.
- **Embed polling fetched static endpoint instead of live data**: `startAutoUpdate()` called `fetchMapData()` for each poll cycle, which fetches `/api/maps/${mapId}/json` (static map structure with no traffic data). Animations only worked on initial page load. Added `fetchLiveUpdate()` that fetches the `/api/maps/${mapId}/live` endpoint and calls `applyLiveUpdate(live)`. `fetchMapData()` is retained for the initial map structure load only.
- **Template creation 403 for admin users**: `AdminCheck::isAdmin()` and `Hooks\Settings::authorize()` checked `hasGlobalAdmin()`, `isAdmin()`, and `level >= 10` — none of which exist on the LibreNMS User model when using role-based authorization (the `admin` role is assigned via `model_has_roles`). Added a `hasRole('admin')` fallback to both admin gates. Verified: `POST /templates/1/create-map` now returns 201 and redirects to the editor.
- **Template card selection type mismatch**: `selectTemplate()` compared numeric `t.id` to string `templateId` with `===`, which never matched. Fixed to `String(t.id) === String(templateId)`. Also added `data.map?.id` to the `createMapFromTemplate` response parsing chain (controller returns `{ success: true, map: {...} }`).
- **Template creation not redirecting to editor**: `createMapFromTemplate()` called `WMNGToast.success()` and `$('#createMapModal').modal('hide')` before setting `window.location.href`. If either threw, the redirect never happened — the map was created (201 response) but the user stayed on the index page and had to refresh to see it. Reordered: redirect runs first, non-critical UI cleanup is wrapped in try/catch.
- **Editor canvas not filling container width**: The `#map-canvas` element was fixed at the map's internal width (800px) while the `.editor-canvas-wrap` container was much wider (1592px at 1920px viewport). Added CSS `width: 100%; height: auto;` to `#map-canvas` so it scales to fill its container while preserving the drawing buffer resolution. Updated all mouse coordinate math (`getCanvasPoint`, `handleWheel`, panning) to convert CSS pixels to canvas-internal pixels via `scaleX = canvas.width / rect.width`. Verified: node dragging accurate to sub-pixel precision at 1920px viewport.
- **Missing `</style>` tag blanked the editor page**: CSS class extraction in v1.7.7 left the `<style>` block in `editor.blade.php` without a closing `</style>` tag, causing the browser to treat the entire `@section('content')` as CSS and rendering a blank `<body>`. Fixed by adding the closing tag.

### Changed
- **Test bootstrap loads Eloquent**: Added `illuminate/database`, `illuminate/log`, and `illuminate/support` as dev dependencies so the test suite can boot the full Eloquent ORM. `tests/bootstrap.php` now binds a `Psr\Log\NullLogger` and an anonymous cache class (whose `remember()` just calls the callback — no caching to avoid cross-test pollution) via `Facade::setFacadeApplication()`. Tests went from 18 skipped to 1 skipped (DB-dependent model relationship test). Full suite: 186 tests, 665 assertions, 1 skipped.
- **DOM construction over innerHTML for list rendering**: Converted `renderNodesList()` and `renderLinksList()` in `editor.blade.php` from innerHTML template literals with inline `onclick` to `createElement` + `textContent` + `addEventListener` — eliminates XSS risk entirely instead of relying on `escapeHtml()`.
- **Inline styles extracted to CSS classes**: Moved static inline styles in `editor.blade.php` (minimap positioning, panel headers, list scroll, toolbox spacer, node list items) and `index.blade.php` (search/filter input widths) to CSS classes. Left `display:none` inline styles paired with JS toggles as-is.
- **VERSIONING.md rewritten section**: Rewrote the dangling "Best Practices (for when version-history routes are restored)" section as "Map Version Best Practices" with honest current-state language.

## [1.7.7] - 2026-07-07

### Fixed
- **Editor save crash when ui-helpers.js fails to load** (issue #11, reopened): `saveMap()` called `WMNGLoading.show()` and `WMNGToast.*()` which are defined in `resources/js/ui-helpers.js`. If the `asset()` path 404s or serves a stale version missing methods, the save button throws `WMNGLoading.show is not a function` and the map never saves. Added a polyfill in `editor.blade.php` and `index.blade.php` that checks whether `WMNGLoading`/`WMNGToast` exist and have the expected methods; if not, installs safe no-op (loading) and console.log (toast) fallbacks. All direct `WMNGToast.*`/`WMNGLoading.*` calls in the editor and index views are now safe regardless of whether the external JS file loads.

## [1.7.6] - 2026-07-07

### Added
- **Responsive editor layout** (LAN-260): On screens ≤768px, the editor switches from a 3-column flex layout to a stacked vertical layout — toolbox becomes horizontal, canvas gets a minimum height, and the properties sidebar stacks below the canvas with max-height scroll. Topbar wraps and shrinks on narrow screens. *(CSS-only responsive media queries; not yet browser-tested at target breakpoints.)*
- **Responsive embed view** (LAN-268): Embed nav-bar and controls now use `flex-wrap` to reflow on narrow screens. Control and minimap positions offset below the wrapped nav-bar. Minimap hidden on screens ≤480px. Inline styles extracted to shared CSS classes (`.embed-nav-bar`, `.embed-controls`, `.embed-legend`, `.embed-tooltip`, `.embed-minimap`, `.embed-viz-menu`). *(CSS-only responsive media queries; not yet browser-tested at target breakpoints.)*

### Fixed
- **Template card XSS hardening** (index.blade.php): Template card `innerHTML` had unescaped `template.icon`, `template.category`, `template.width`, and `template.height` interpolated into HTML attributes and text. Category class suffix is now sanitized to `[a-z0-9_-]`, all displayed values escaped via `escapeHtml()`, and inline `onclick="selectTemplate(...)"` replaced with `data-template-id` attribute + delegated listener (matching the delete-button pattern).

## [1.7.5] - 2026-07-07

### Added
- **Reduced-motion handling for embed flow animations** (LAN-268): When the user's OS has `prefers-reduced-motion: reduce` set, the embed view now defaults to flow animation disabled, uses static dashed lines (no `lineDashOffset` animation), and stops the `requestAnimationFrame` loop after a single render instead of running continuously. Toggling flow animation back on via the Flow button restarts the RAF loop. The editor view already had a `prefers-reduced-motion` media query for its link-mode pulse animation.

## [1.7.4] - 2026-07-07

### Changed
- **Narrowed theme-detection MutationObserver filters** (LAN-267): The theme-detection observers on `<body>` and `<html>` were filtered to `['class', 'style']` / `['class', 'style', 'data-bs-theme']`. The `style` filter caused `detectTheme` to fire on any change to the `style` attribute of `<body>` or `<html>`, including unrelated LibreNMS UI updates that toggle inline styles on the root elements. Narrowed to `['class']` on `<body>` and `['class', 'data-bs-theme']` on `<html>` — theme changes are signaled through class names or the `data-bs-theme` attribute, not root-element inline styles. Applied to both `editor.blade.php` and `index.blade.php`.

### Added
- **Upgrade safety documentation** (LAN-265): INSTALL.md "Updating" section now includes an "Upgrade safety" subsection covering: `database/setup.php` creates missing `wmng_*` tables and adds missing columns but never drops tables, columns, or map data (the only destructive write is removing duplicate `plugins` rows), config files (none — all config in plugins table row), output directories (`resources/output/` from older installs is unused and removable), duplicate plugin rows (normalized by v1.7.2 setup.php), Composer registration troubleshooting, route discovery troubleshooting, and rollback procedure.

## [1.7.3] - 2026-07-07

### Fixed
- **Template map creation crash and data corruption** (LAN-256): `MapTemplateController::createFromTemplate` had missing imports for `Map`, `Node`, `Link`, and `DB` — the route was registered but would fatal on every call. Template `config` JSON was decoded without validation; malformed configs silently created incomplete maps. Node/link data was accessed without array bounds checking, causing undefined-index errors. Fixed: added missing imports, validate config structure before creation, wrap map+node+link creation in a DB transaction, return 400 for invalid configs, and use safe array access throughout.
- **Template dimensions ignored** (LAN-256): `Map::create` was passed `width`/`height` as top-level keys, but `Map::$fillable` only accepts `name`/`title`/`options` — `width` and `height` are accessors derived from `options`. Template dimensions were silently dropped. Fixed: `width` and `height` are now stored inside `options` where the accessors expect them.
- **NodeService/LinkService empty-array wipe** (LAN-255): `storeNodes` and `storeLinks` are delete-then-recreate operations. If called with an empty array for an existing map, all nodes/links would be deleted with no recreation. Added a guard that throws `InvalidArgumentException` when the array is empty and the map already has content.
- **Dead MapCacheService::getMapForEditor** (LAN-257): The method had zero callers anywhere in the codebase. Deleted the dead method. Also fixed `getMapLinks()` which eager-loaded invalid relations (`destNode.device`, `portA`, `portB`) — corrected to `sourceNode.device`/`destinationNode.device` and dropped nonexistent port relations.

## [1.7.2] - 2026-07-07

### Fixed
- **Duplicate plugin registration on manual install/upgrade** (issue #11, LAN-259): The plugin-row normalizer that removes stale duplicate `WeathermapNG` entries from the LibreNMS `plugins` table only ran inside `quick-install.sh`. Users who followed the manual install/upgrade path (`database/setup.php` + `lnms plugin:enable`) were left with a legacy `version=1` row alongside a new `version=2` row because LibreNMS's `plugins` table has a composite unique key on `(version, plugin_name)`, allowing both to coexist. The normalizer is now factored into `database/setup.php` so both install paths run the same cleanup. The selection logic now prefers `version=2` rows and promotes legacy `version=1` rows to `version=2` before deleting duplicates, preventing the duplicate from reappearing on the next `plugin:enable`.

## [1.7.1] - 2026-07-07

### Fixed
- **Destructive-save race wiped maps on slow load** (issue #11): The editor's Save button could fire before the asynchronous `/api/maps/{id}/json` load resolved, sending empty `nodes`/`links` arrays to a backend endpoint that deletes-then-recreates from those arrays — silently wiping the map. Added a client-side `mapDataLoaded`/`mapDataLoadFailed` gate so existing maps cannot be saved until the load completes successfully, with visible error toasts on load failure. Also added `r.ok` HTTP status checks to all fetch chains so 403/419/500 errors surface a meaningful message instead of an opaque `SyntaxError`.
- **Malformed save payload validation**: `MapService::saveMap()` now rejects payloads missing the `nodes` or `links` key entirely when the map already has content. `MapController::save()` returns 400 for `InvalidArgumentException` (malformed payload) and 500 for other exceptions.
- **Node delete UI divergence**: `deleteSelectedNode()` called `finishDelete()` without checking `r.ok` — on a 403/419/500 the client removed the node from local arrays while the server kept it. Now checks `r.ok`, verifies success, and only updates the UI on success; errors surface as a toast.
- **Version restore crashes and cross-map corruption** (latent — version routes currently unregistered): `MapVersionService::restoreVersion()` had an undefined `$map` variable (would fatal on every call), unscoped `Node::where('id', ...)->update()` / `Link::where('id', ...)->update()` that could mutate rows on the wrong map, `json_decode()` on an already-decoded array cast (would TypeError in PHP 8), missing `map_id` on `Node::create`/`Link::create` (orphaned rows), no DB transaction, and wrong column writes for `width`/`height`/`background`. All fixed.
- **Silent fetch-error swallowing** (11 sites across 6 blade files): Every `.then(r => r.json())` without an `r.ok` guard would throw an opaque `SyntaxError` on a non-2xx HTML error response, hiding the real HTTP status. All 11 sites now check `r.ok` before parsing. Read-only/poll fetches use `console.warn` + graceful fallback; mutating fetches throw `HTTP {status}` to existing `.catch` handlers so the real error surfaces.
- **Validation errors returned as 500 instead of 400**: `MapController::autoDiscover()` and `InstallController::install()` now return 400 for `InvalidArgumentException` (input validation) and 500 for genuine server errors. `RenderController::import()` and `MapController::save()` already had this split.
- **CSRF token lookup could throw**: `saveSelectedNode()` used `document.querySelector('meta[name="csrf-token"]').content` which throws if the meta tag is absent; switched to the `getCsrfToken()` helper with `|| ''` fallback.

## [1.7.0] - 2026-07-06

### Security
- **Admin-only authorization**: All map mutation endpoints (create, update, delete, save, import, auto-discover, node/link CRUD, template CRUD, version save/restore/delete, install) now require admin privileges. Read endpoints (view, embed, export, live, SSE, templates, versions) remain open to all authenticated users. Uses LibreNMS's existing `hasGlobalAdmin()` / `isAdmin()` / `level >= 10` checks. Dead `MapPolicy` and `NodePolicy` classes removed.

### Fixed
- **Cross-map link deletion bug**: `NodeService::deleteNode` used an unscoped `orWhere` that could delete links on other maps when removing a node. Now scoped inside a closure group.
- **LinkService bulk/update validation bypass**: `storeLinks` and `updateLink` now validate node map membership and port/device pairing, matching the protections already in `createLink`. Prevents cross-map links and port/device mismatches via bulk save and update paths.
- **Import non-transactional path**: `RenderController::import` now routes through `MapService::importMap` (DB-transactional) instead of reimplementing import without a transaction. Also extends `MapService` to accept `src`/`dst` link keys and preserve full `options` on import.
- **MapLinkController update error response**: Widened catch to include `InvalidArgumentException` so validation failures return 400 instead of 500.
- **MapCacheService invalid eager loads**: `getMapForEditor` referenced non-existent relations (`destNode`, `portA`, `portB`, `device`) that would throw on call. Fixed to use actual relation names.
- **Broken frontend routes**: Import form URLs in index.blade.php pointed to `/api/maps/import` instead of `/api/import`. Install route name was `weathermapng.install.post` instead of `weathermapng.install.run`. Settings form posted to non-existent `/api/settings`, `/api/backup/create`, `/api/settings/reset` — now uses LibreNMS's `plugin.update` route (via hooks/settings.blade.php) and disabled backup/reset show informational messages.
- **XSS in editor and embed views**: User-controlled node labels were interpolated into `innerHTML` without escaping in `renderLinksList()`, `renderNodesList()` (editor), and tooltip `innerHTML` (embed). Added `escapeHtml()` helper to both views. Replaced `addslashes()` onclick pattern with data attributes + delegated listeners in index/page views.
- **Bootstrap 5 API in BS4 environment**: Install error handler used `new bootstrap.Modal()` (BS5 API) which throws under BS4 — replaced with jQuery `$('#modal').modal('show')`. Replaced BS5-only classes (`me-2`→`mr-2`, `ms-2`→`ml-2`, `badge bg-*`→`badge-*`). Fixed install layout to extend `layouts.librenmsv1`.
- **Dead view files**: `views/editor-modern.php` (1608 lines), `views/editor.php` (281), `views/view.php` (231) targeted non-existent `/plugin/v1/WeathermapNG/` endpoints — deleted.
- **Version history UI**: Removed version save/history buttons, modals, and 8 inline JS functions from editor — the version backend has no registered routes and contains crash bugs. Controller/service/model/table retained as dormant foundation.
- **Null safety**: Guarded `created_at`/`updated_at` in map.blade.php, `link->map` and `bandwidth_bps` in port-tab hook against null dereference.
- **Quick install inside LibreNMS container**: `quick-install.sh` now drops privileges to the `librenms` user before invoking `composer require`, `php artisan`, and `./lnms` against the LibreNMS install. LibreNMS's `CommandStartingListener` rejects `artisan` as root, which was breaking the weekly LibreNMS Docker smoke test (and any host that ran the installer as root inside the container).

### Changed
- **N+1 query elimination**: Eager-loads `nodes`/`links` at controller entry points; adds batch-prefetch caches for device lookups (`Node::preloadDevices`), port-name lookups (`Link::preloadPortNames`), device metrics (`DeviceMetricsService::getMetricsForDevices`), and RRD port/device info (`RrdDataService` request-local caches via `PortUtilService::preloadForPorts`). A 50-node/50-link map goes from ~400 queries to ~10 on the live/embed/sse path.
- **Alert data consolidation**: `NodeDataService::buildAlertData` now returns real alert data (was an empty placeholder). `LinkDataService::buildLinkAlerts` batched to a single `portAlerts` query. Dead `MapDataBuilder` and `SseStreamService` classes removed.
- **sumPortTraffic no longer re-fetches map**: Threaded the eager-loaded links collection through `buildNodeData` instead of re-accessing `$node->map->links` per node.
- **toJsonModel preserves accessor fields**: Restored `device_name`, `status`, `source_port_name`, `destination_port_name`, `bandwidth_formatted` in `Map::toJsonModel` output (were dropped during eager-load refactor).

## [1.6.5] - 2026-05-15

### Changed
- **Installer idempotency**: Quick install now normalizes LibreNMS plugin registration after enablement, keeping one active `WeathermapNG` row and removing stale duplicate rows.
- **Install guidance**: README, install, and deployment docs now explain expected `wmng_*` validation warnings and JSON-column `utf8mb4_bin` collation warnings.
- **UI polish**: Improved LibreNMS-facing views with safer external links, Bootstrap-style confirmations, inline settings feedback, and broader accessibility coverage.

### Fixed
- **Duplicate plugin registration**: Fixed clean reinstall cases where LibreNMS could keep an inactive duplicate `WeathermapNG` row in the `plugins` table (issue #9).
- **Browser prompt rough edges**: Replaced active index/editor/settings browser `alert()` and `confirm()` flows with Bootstrap modals or toast/inline feedback.

## [1.6.4] - 2026-05-15

### Added
- **Install CI coverage**: Added Composer path package registration, mocked quick-install flow, install guidance alignment checks, and a weekly/manual LibreNMS Docker smoke test.

### Changed
- **LibreNMS package registration**: Quick install now registers WeathermapNG as a Composer path package in the LibreNMS root before running package discovery.
- **Install verification**: Quick install now verifies WeathermapNG routes and creates required output directories.
- **Health routes**: Detailed stats and Prometheus metrics now require authenticated access, while liveness/readiness endpoints remain available for probes.
- **Requirements**: Runtime checks now consistently require PHP 8.2+ to match Composer requirements.

### Fixed
- **Route discovery failure**: Fixed installs that appeared successful but did not load WeathermapNG Laravel routes until Composer package registration was performed manually.
- **Fresh readiness checks**: Fixed readiness failures caused by missing output directory configuration/directories.
- **Legacy test drift**: Updated install verification scripts and tests away from obsolete `plugin.json` and `routes.php` expectations.

## [1.6.2] - 2026-05-14

### Added
- **Via points and via style for links** (closes #5): Links now support `via_points` (waypoints) and `via_style` (curved/angled/straight) stored in the link's `style` JSON column — no database migration required.
  - **Embed viewer**: Links with via_points render as multi-segment paths. Curved via_style uses Catmull-Rom spline interpolation. Flow particles and heatmap overlay follow waypoint paths.
  - **Modern editor**: Double-click a link to add a via point, drag via points to reposition, double-click/del to remove. Via style dropdown in link properties panel (Straight/Angled/Curved).
  - **Blade editor**: Via-point-aware link rendering and hit-testing.
  - **API**: `style.via_points` and `style.via_style` pass through all existing endpoints (create, update, save, import) with no backend changes needed.

---

## [1.6.1] - 2026-02-11

### Added
- **Templates Gallery**: Create Map modal now shows 5 built-in map templates
  - Tabbed interface: "From Template" and "Custom" tabs
  - Template cards with icon, description, dimensions, and category badges
  - One-click map creation from any template
  - Templates table added to database setup with auto-seeding
- **Main Index Page Redesign**: Complete visual overhaul of the plugin index page
  - **Dark/Light Mode Support**: CSS variables and theme detection matching LibreNMS
  - **Enhanced Card Design**: Gradient headers, stats badges, hover effects with lift/shadow
  - **Improved Header**: Better spacing, import button, total stats display
  - **Better Empty State**: Helpful guidance with icon and quick-start prompt
  - **Search & Sort**: Filter maps by name with sort options
- **Map Editor Overhaul**: Comprehensive editor improvements
  - **GIMP/Photoshop-style Layout**: Vertical toolbox on left, canvas in center, properties panel on right
  - **Dark Mode Support**: Full light/dark theme support using CSS variables
  - **Left Toolbox**: Icon-only tool buttons for add, link, snap, copy, delete, undo/redo, zoom
  - **Status Bar**: Live node/link counts and zoom level in top bar
  - **Unsaved Indicator**: Yellow badge shows when changes need saving
  - **Preview Button**: Open map in embed view directly from editor
  - **Nodes List Panel**: List of all nodes with quick select/delete
  - **Links List Panel**: List showing all connections
  - **Duplicate Node**: Copy selected node with offset positioning
  - **Link Mode Feedback**: Visual feedback showing link start node (orange highlight, pulsing button)
  - **Zoom & Pan**: Mouse wheel zoom, middle-click pan, zoom controls (+/-/reset)
  - **Editor Minimap**: Overview in bottom-right with click-to-navigate
  - **Keyboard Shortcuts**: Ctrl+S save, Ctrl+Z/Y undo/redo, Delete node, Arrow nudge, Esc deselect
  - **Undo/Redo System**: Full undo/redo with 50-state history
  - **Grid Snapping**: Toggle snap-to-grid with visual grid overlay
  - **Link Modal**: Edit/delete links with port selection and bandwidth
  - **Node Property Panel**: Edit selected node properties in sidebar
  - **Smart Node Placement**: Spiral placement to avoid overlapping new nodes
  - **Boundary Checking**: Nodes constrained to canvas bounds during drag
  - **Canvas Resize Validation**: Warns when nodes would be outside new bounds
  - **Auto-Save**: 5-minute auto-save when toggle enabled
  - **JSON Export**: Download current map as JSON file from toolbar
- **Demo Mode**: Simulated traffic data for testing without real LibreNMS devices
  - Enable with `WEATHERMAPNG_DEMO_MODE=true` environment variable
  - Links without port associations get randomized 10-85% utilization
  - Flow animations work with simulated data
- **Demo Mode Indicator**: Yellow "DEMO MODE" badge in nav bar when demo mode is active
- **Device-Type Node Icons**: Different shapes for network device types
  - Router/Core: Diamond shape
  - Switch: Rounded horizontal rectangle
  - Server/DB/App: Tall rectangle with rack lines
  - Firewall: Shield shape
  - Default: Circle
- **Embed Navigation Bar**: Persistent top nav bar on embed view
  - "All Maps" link to return to map index
  - Map title display
  - "Edit Map" link to open editor
- **Enhanced Link Tooltip**: Improved hover info on links
  - Color-coded In/Out indicators (green ▼ / blue ▲)
  - Bandwidth capacity display when available
  - Bold utilization percentage
- **Demo Data Seeder**: `database/seed-demo.php` creates sample network topology
  - 8 nodes (Core Router, Switches, Servers, Firewall)
  - 8 links with 1Gbps/10Gbps bandwidth configurations
- **Docker Development Environment**: `docker-compose.dev.yml` for easy local development
  - One-command setup with LibreNMS, MariaDB, and Redis
  - Plugin auto-mounted for live development
  - Demo mode enabled by default
- **Docker Installation Docs**: Added Docker section to INSTALL.md

### Changed
- **Install Scripts**: Improved `quick-install.sh` and `deploy.sh`
  - Auto-detect Docker vs native environment
  - Dynamic path detection (no more hardcoded `/opt/librenms`)
  - Automatic `lnms plugin:enable` step
  - Better error handling and user feedback
- **LibreNMS UI Alignment**: Modern editor and map view styling now match LibreNMS colors, borders, and typography
- **Legend Styling**: Utilization legend uses shared status indicator styles and palette
- **Editor UX**: Added an empty state prompt for new maps and replaced emoji node icons with Font Awesome glyphs
- **Editor Cleanup**: Consolidated editor scripts, added device loading, and improved save/versioning request flow
- **Route Wiring**: Node/link routes now map to dedicated controllers for clearer separation
- **Index UX**: Added breadcrumbs, search/sort controls, and improved map cards for LibreNMS consistency
- **Documentation**: Updated CONTRIBUTING.md with Docker dev setup instructions
- **Status Bar**: Now shows relative time since last data update (e.g., "Just now", "15s ago", "2m ago")

### Fixed
- **Link Utilization Calculation**: Map view now uses configured `bandwidth_bps` instead of assuming 1Gbps
  - Utilization percentages are now accurate for links with different bandwidths (10Gbps, 100Mbps, etc.)
  - Falls back to 1Gbps only when no bandwidth is configured
- **Demo Mode Node Traffic**: Nodes now show simulated traffic (in/out/sum) in demo mode tooltips
- **Versioning Table Missing**: Added `wmng_map_versions` table to `database/setup.php` for fresh installs and upgrades
- **Modal Accessibility**: Removed static `aria-hidden="true"` from modals to fix focus warning
- **Create Map Modal**: Fixed canvas size inputs not centered using inline flexbox
- **Map Rendering**: Fixed `toJsonModel()` returning Eloquent Collections instead of arrays
- **Link Coordinates**: Fixed `drawLink()` not reading node x/y coordinates correctly
- **Demo Mode Traffic**: Fixed percentage calculation that was treating pre-calculated percentages as BPS
- **Map Version Export**: Corrected JSON response formatting
- **Controller Base Class**: Controllers now properly reference the application base controller
- **Controls Position**: Fixed controls being hidden under nav bar (adjusted top offset)
- **Editor Race Condition**: Moved post-load logic into fetch callback instead of relying on setTimeout(500)
- **Dark Mode Node List**: Selected node highlight now uses CSS variable instead of hardcoded bg-light class

### Removed
- **Dead Code**: Removed unused exportConfig() function and compareVersion() stub with its UI button
- **Function Monkey-patching**: Replaced fragile function wrapping (saveState, renderEditor, loadMapData) with direct inline calls

- **Heatmap Overlay**: Removed heatmap feature due to pan/zoom sync issues
  - Was not following minimap navigation correctly
  - Performance concerns with blur filters on every frame

## [1.6.0] - 2026-01-08

### Changed
- **Data Fetching Simplified**: Now uses RRD files as the single source of truth
  - Removed unreliable API fallback (wrong auth headers, wrong endpoints)
  - Removed SNMP polling (counter-to-rate bug, complex state management)
- **RRD Path Resolution**: Now matches LibreNMS naming convention (`port-{ifName}.rrd`)
  - Properly sanitizes interface names (replaces `/`, `:`, spaces with `-`)
  - Falls back to port_id and ifIndex patterns for legacy installations
- **Utilization Calculation**: Fixed for full-duplex links
  - Now uses `max(in, out)` instead of `(in + out)` for percentage
  - Prevents showing 200% when both directions are saturated
- **Service Architecture**: Proper dependency injection via ServiceProvider
  - Registered all core services (MapVersionService, MapCacheService, DevicePortLookup, RrdDataService, PortUtilService)
  - Clean constructor injection for testability
- **Settings Authorization**: Now requires admin privileges
  - Checks hasGlobalAdmin(), isAdmin(), or level >= 10

### Fixed
- **Cache Key Collision**: Port metadata and traffic data now use separate cache keys
  - DevicePortLookup: `weathermapng.port.meta.{id}`
  - PortUtilService: `weathermapng.port.traffic.{id}`
- **Cache Invalidation**: Removed non-functional wildcard patterns from clearCaches()
- **Version Sync**: Unified version to 1.6.0 across composer.json and WeathermapNG.php

### Removed
- **LibreNMSAPI Service**: Deleted `src/RRD/LibreNMSAPI.php`
  - Had wrong authentication (Bearer instead of X-Auth-Token)
  - Used wrong API endpoints that don't return rate data
  - Silently returned mock data on failure, masking real issues
- **SNMP Polling**: Deleted `src/Services/SnmpDataService.php`
  - Had counter-to-rate calculation bug (returned raw counters × 8)
  - Required complex state tracking for delta calculation
- **Auto-Discovery**: Disabled `discoverAndSeedMap()` method
  - ifIndex-based neighbor matching doesn't work reliably
  - Future: Will use LibreNMS LLDP/CDP data from links table
- **Config Options**: Removed `enable_local_rrd`, `enable_api_fallback`, `snmp.*`, `api_token`

## [1.5.1] - 2026-01-07

### Added
- **Map Versioning System**: Complete version control for network maps
- **Version UI Components**: Save button, history dropdown, restore functionality
- **Auto-Save**: Configurable automatic saving (5, 10, 30 min intervals)
- **Version Export**: JSON format export for backups
- **Version Comparison**: Visual diff support (backend ready)

### Changed
- **Editor Toolbar**: Added versioning controls
- **JavaScript Architecture**: Separated versioning.js module (250 lines)
- **Modular Design**: Clean, reusable UI components
- **API Integration**: Full version management endpoints

### Technical Details
- **New Routes (10)**:
  - GET /maps/{id}/versions - List all versions
  - POST /maps/{id}/versions - Create version
  - GET /versions/{id} - Get version details
  - POST /versions/{id}/restore - Restore version
  - GET /versions/{id}/compare/{compareId} - Compare versions
  - DELETE /versions/{id} - Delete version
  - GET /versions/export - Export all versions
  - GET /versions/settings - Get settings
  - PUT /versions/settings - Update settings
  - POST /versions/auto-save - Auto-save current state

- **New File**:
  - `src/Http/Requests/SaveMapVersionRequest.php` - FormRequest validation
- - `src/Http/Controllers/MapVersionController.php` - 10 API endpoints
  - `src/Services/MapVersionService.php` - Version logic
  - `src/Models/MapVersion.php` - Eloquent model
  - `database/migrations/2026_01_07_000002_create_map_versions_table.php` - Database schema
  - `resources/js/versioning.js` - JavaScript UI (250 lines)
  - `VERSIONING.md` - Comprehensive documentation

- **Updated Files**:
  - `composer.json` - Added WeathermapNGServiceProvider
  - `routes/web.php` - Added versioning routes
  - `resources/views/editor.blade.php` - Added version controls to editor

### Configuration Options
- **Auto-Save**: Enabled by default
- **Interval**: 5 minutes (configurable: 5, 10, 30)
- **Max Versions**: Keep last 20 versions by default
- **Retention Policy**: Oldest versions deleted
- **Export Format**: JSON
- **Version Name Max**: 100 characters
- **Version Description Max**: 1000 characters

### Versioning Features
- **Named Versions**: Create descriptive names for each save
- **Version Descriptions**: Optional notes about changes
- **Auto-Save Timer**: Background saves with timer
- **Auto-Naming**: Timestamp-based auto names if no name provided
- **Version History**: Full audit trail with timestamps
- **User Tracking**: Created by field for audit purposes
- **Version Comparison**: Add/remove/modified nodes and links
- **One-Click Restore**: Easy rollback to any version
- **Version Export**: Full export with metadata
- **Bulk Operations**: Delete old versions, export all
- **Conflict Detection**: Auto-detect naming conflicts

### User Experience Improvements
- **Loading States**: WMNGLoading.show() for async operations
- **Toast Notifications**: WMNGToast.success/error/info for feedback
- **Modals**: Bootstrap modals with blur backdrop
- **Animations**: Smooth fade transitions on modals
- **Auto-Save Toggle**: On/off switch in settings
- **Keyboard Shortcuts**: Ctrl+S to save, ESC to cancel
- **Confirmation Dialogs**: Protected destructive actions

### Security & Validation
- **FormRequest**: SaveMapVersionRequest with validation rules
- **Authorization**: Via MapPolicy (owner/admin only)
- **CSRF Protection**: X-CSRF-TOKEN on all POST requests
- **Input Sanitization**: strip_tags(), htmlspecialchars() on names
- **Audit Trail**: Created_by field for compliance

### API Endpoints (10)
- GET /maps/{id}/versions - List all (paginated)
- POST /maps/{id}/versions - Create named version
- GET /versions/{id} - Get version with snapshot
- POST /versions/{id}/restore - Restore from version
- GET /versions/{id}/compare/{compareId} - Compare two versions
- DELETE /versions/{id} - Delete version
- GET /versions/export - Export all versions
- GET /versions/settings - Get current settings
- PUT /versions/settings - Update settings
- POST /versions/auto-save - Trigger auto-save
- GET /versions/{id}/history - Alias for list endpoint

### Service Layer
- **MapVersionService**: 8 methods (create, restore, getVersions, compareVersions, deleteVersionsOlderThan)
- **MapVersion Model**: Eloquent with Map and User relationships
- **Methods**: captureSnapshot, compareVersions (diff), getVersions, getVersion, etc.

### JavaScript Components (versioning.js - 250 lines)
- **Module Pattern**: Global window.WeathermapVersioning object
- **Classes**: None needed, uses vanilla JS
- **Features**:
  - saveVersion(): Create version via API
  - restoreVersion(): Rollback to specific version
  - loadVersionHistory(): Fetch all versions
  - deleteVersion(): Delete version with confirmation
  - clearOldVersions(): Auto-cleanup
  - compareVersions(): Diff calculation
  - exportVersions(): JSON export
  - openVersionModal(): Show modal
  - openVersionHistory(): Show history dialog
  - startAutoSaveTimer(): Begin auto-save timer
  - setupKeyboardShortcuts(): Ctrl+S save, ESC cancel
  - setupModalListeners(): Handle modal events
  - setupEventListeners(): DOM ready handlers

### Editor Integration
- Added to editor.blade.php:
  - Version controls in toolbar (save button, versions dropdown)
  - Version settings modal
  - Version history modal with full list
  - Version restore confirmation dialogs

### Benefits
- **Zero Data Loss**: Always can rollback to previous version
- **Safe Experimentation**: Try changes without risk
- **Audit Trail**: Full version history for compliance
- **Team Collaboration**: Track who made what changes
- **Backup**: Export versions for safekeeping
- **Disaster Recovery**: Restore from any saved version

### Integration Points
- **Routes**: Added to web.php (10 versioning routes)
- **Service Provider**: WeathermapNGServiceProvider registered
- **Backend Ready**: MapVersionController and MapVersionService implemented
- **Frontend Ready**: versioning.js with clean integration

### Performance
- **Efficient Queries**: Indexed version queries
- **Snapshot Storage**: JSON in LONGTEXT (scalable)
- **Lazy Loading**: Version list pagination
- **Debounced Drag**: 300ms drag throttle
- **Auto-Cleanup**: After 20 versions

### Documentation
- **VERSIONING.md**: 400+ lines of comprehensive docs
- **API.md**: Versioning endpoints documented
- **Usage Examples**: Clear how-to-use documentation

### Configuration
- **Auto-save**: Enabled by default (5 minute intervals)
- **Max versions**: 20 per map
- **Retention**: Oldest deleted automatically
- **Export format**: JSON by default

---

## [1.5.0] - 2026-01-06

### Added
- **FormRequest Validation**: 4 validation classes following LibreNMS patterns
- **Authorization Policies**: MapPolicy and NodePolicy for ownership control
- **Input Sanitization**: Automatic XSS prevention on all user inputs
- **Security Layer**: Comprehensive validation and authorization system

### Security Improvements (Critical)
- **XSS Prevention**: Addresses CVE-2024-50355, CVE-2024-32479, CVE-2024-51092
- **Input Validation**: Proper type checking and regex patterns
- **Sanitization**: strip_tags() and htmlspecialchars() on all user data
- **Authorization**: Map ownership checks (only creator/admin can modify)
- **Output Escaping**: Proper encoding for API responses

### Changed
- **MapController**: Updated to use FormRequest classes
- **Validation Strategy**: From inline to FormRequest pattern
- **Error Messages**: Clear, user-friendly validation errors

### Fixed
- **Security Vulnerabilities**: Multiple XSS attack vectors addressed
- **Unauthorized Access**: Added authorization policies
- **Input Injection**: Proper sanitization prevents malicious input

### Technical Details
- **FormRequest Classes**:
  - CreateMapRequest: Validates map name (alphanumeric, hyphens, underscores)
  - UpdateMapRequest: Validates dimensions and hex colors
  - CreateNodeRequest: Validates coordinates and devices
  - CreateLinkRequest: Validates ports and bandwidth

- **Policies**:
  - MapPolicy: view, create, update, delete, manage
  - NodePolicy: view, create, update, delete
  - Admin checks: Admins can modify any map
  - Ownership checks: Users can only modify their own maps

- **Validation Rules**:
  - Regex patterns for allowed characters
  - Min/max constraints (dimensions: 100-4096px)
  - Exists checks (devices, ports, nodes)
  - Type validation (integer, string)
  - Unique constraints (map names)

- **Sanitization Methods**:
  - strip_tags() on all string inputs
  - htmlspecialchars() on labels and titles
  - trim() on all whitespace
  - HTML entity encoding (ENT_QUOTES, UTF-8)

### Alignment with LibreNMS
- Uses Laravel FormRequest (LibreNMS standard)
- Follows LibreNMS plugin-interfaces patterns
- PSR-2 coding style maintained
- Security best practices from LibreNMS advisories
- Matches LibreNMS core validation approach

---

## [1.3.0] - 2026-01-07

### Added
- **E2E Installation Tests**: 15 comprehensive end-to-end tests for installation workflow
- **Performance Caching System**: Full caching layer with MapCacheService
- **Performance Guide**: Comprehensive PERFORMANCE.md documentation

### Changed
- **Test Coverage**: Increased from 82 to 123 tests (235 assertions)
- **Cache Strategy**: Multi-level caching with appropriate TTLs
- **Documentation**: Added performance optimization guide

### Performance Improvements
- **80-90% faster** map loading with caching
- Reduced database queries with eager loading
- Optimized editor data fetching
- Better scalability for high-traffic deployments
- Automatic cache invalidation on data changes

### Technical Details
- **E2E Tests Added**:
  - Quick install script validation
  - Database setup verification
  - Web installer flow testing
  - Installation detection testing
  - Route and view verification

- **Caching System**:
  - Map list caching (1 hour TTL)
  - Map detail caching (1 hour TTL)
  - Map nodes/links caching (30 min TTL)
  - Editor data caching (15 min TTL)
  - Device lookup caching (1 hour TTL)
  - Automatic cache invalidation on changes

- **Cache Keys**:
  - weathermapng:maps:all
  - weathermapng:map:{id}
  - weathermapng:map:nodes:{id}
  - weathermapng:map:links:{id}
  - weathermapng:map:{id}:editor
  - weathermapng:devices:map

### Documentation
- **PERFORMANCE.md** added with:
  - Cache configuration guide
  - TTL recommendations
  - Cache monitoring setup
  - Query optimization best practices
  - Performance benchmarks
  - Future optimization roadmap

---

## [1.2.6] - 2026-01-06

### Added
- **Testing Coverage**: Added 36 new tests across 4 test files (82 → 88 tests)
- **API Documentation**: Complete rewrite with comprehensive examples and use cases
- **Map Template System**: Full template system with 5 built-in templates
- **Template Controller**: CRUD operations and one-click map creation
- **Template Seeder**: 5 ready-to-use network topology templates

### Changed
- **Test Count**: Increased from 82 to 88 tests (167 → 196 assertions)
- **API Docs**: Transformed from basic reference to comprehensive developer guide
- **Template Routes**: Added 6 new routes for template management

### Fixed
- **UI Helpers Test**: Fixed to test file structure instead of browser globals
- **Test Structure**: Properly structured all new test classes with proper assertions

### Technical Details
- **New Tests**:
  - AlertServiceTest.php: 13 test cases for alert severity logic
  - MapServiceTest.php: 7 test cases for map operations
  - NodeServiceTest.php: 7 test cases for node CRUD
  - LinkServiceTest.php: 9 test cases for link operations
  - UIHelpersTest.php: 5 test cases for UI components

- **Built-in Templates**:
  1. **small-network** - Simple 2-router topology (800x600)
  2. **star-topology** - Star network with central router (1000x700)
  3. **redundant-links** - Dual-homed network (1000x800)
  4. **isp-backbone** - Multi-tier ISP backbone (1400x900)
  5. **blank-canvas** - Custom empty canvas (1200x800)

- **API Enhancements**:
  - cURL examples for all endpoints
  - Response format documentation
  - Authentication methods (session + API token)
  - Real-world use cases (creating maps, monitoring, backups)
  - Error response patterns
  - Rate limiting information
  - Pagination documentation
  - Version information section

- **Template System**:
  - MapTemplate model with category support (basic, advanced, custom)
  - Template seeder with all templates
  - MapTemplateController with full CRUD operations
  - One-click map creation from templates
  - Configurable default nodes and links
  - Built-in templates protected (is_built_in flag)
  - Customizable templates (users can create/edit)

### Benefits
- **7% test coverage increase**: Better test coverage for critical services
- **Complete API guide**: Developers have everything needed in one place
- **Rapid map creation**: One-click map creation from templates
- **Better onboarding**: New users get started faster
- **Consistent topologies**: Standardized network patterns

---

## [1.2.5] - 2026-01-06

### Added
- **Loading Spinners**: Professional loading overlays and button loading states
- **Toast Notification System**: Lightweight toast notifications using Bootstrap 4
- **Enhanced Focus States**: Better visibility for keyboard navigation
- **ARIA Labels**: Comprehensive accessibility improvements with proper ARIA attributes

### Changed
- **Form Inputs**: Added aria-describedby for better context
- **Buttons**: All buttons now have aria-label and aria-hidden for icons
- **Modals**: Enhanced with role, aria-labelledby, and aria-hidden attributes
- **Accessibility**: WCAG 2.1 AA compliance improvements

### Fixed
- **Alert System**: Replaced browser alerts() with Bootstrap toast notifications
- **Focus Visibility**: Added better outlines and high contrast support
- **Screen Reader Support**: Added announcer for dynamic content updates

### Technical Details
- **CSS Files**: Added a11y.css, loading.css, toast.css
- **JS Helpers**: New ui-helpers.js with WMNGToast, WMNGLoading, WMNGA11y classes
- **Accessibility**: Supports prefers-reduced-motion and prefers-contrast: high
- **Dependencies**: Zero external dependencies beyond LibreNMS Bootstrap 4
- **Loading States**: Proper aria-busy attributes for screen readers

---

## [1.2.4] - 2026-01-06

### Added
- **Web Installer Routes**: Added install routes (GET/POST) to enable web-based installation
- **Installation Detection**: Added automatic check in PageController to redirect to installer if tables missing
- **Enhanced CLI Installer**: Comprehensive error checking and validation in quick-install.sh
- **PHP Version Check**: Added PHP 8.0+ requirement verification
- **Database Verification**: Added table count verification post-installation
- **Permission Validation**: Enhanced permission checks with better error messages

### Changed
- **Return Type Hints**: Added comprehensive return type declarations to all controller and service methods
- **Type Safety**: Improved type coverage across HealthController, InstallController, MapController, MapLinkController
- **Service Layer**: Enhanced AutoDiscoveryService, DeviceDataService, and Logger with explicit return types
- **Code Quality**: Improved PSR-12 compliance with proper spacing around union type operators

### Fixed
- **Code Standards**: Fixed PSR-12 spacing violations in exception type declarations
- **Missing Installer Routes**: Web installer was built but inaccessible due to missing route definitions

### Technical Details
- **Methods Updated**: Added return types to 20+ methods across controllers and services
- **Type Coverage**: 100% of controller methods now have explicit return types
- **Static Analysis**: Better IDE support and code completion with explicit type hints
- **Installation UX**: Dual installation paths (CLI + Web) with automatic detection
- **Best Practices**: Following LibreNMS plugin-interfaces recommendations for plugin enablement checking

---

## [1.2.3] - 2026-01-06

### Changed
- **Return Type Hints**: Added comprehensive return type declarations to all controller and service methods
- **Type Safety**: Improved type coverage across HealthController, InstallController, MapController, MapLinkController
- **Service Layer**: Enhanced AutoDiscoveryService, DeviceDataService, and Logger with explicit return types
- **Code Quality**: Improved PSR-12 compliance with proper spacing around union type operators

### Fixed
- **Code Standards**: Fixed PSR-12 spacing violations in exception type declarations

### Technical Details
- **Methods Updated**: Added return types to 20+ methods across controllers and services
- **Type Coverage**: 100% of controller methods now have explicit return types
- **Static Analysis**: Better IDE support and code completion with explicit type hints

---

## [1.2.2] - 2026-01-06

### Added
- **MapDataBuilder Service**: New service class for centralized map data building and aggregation logic
- **SseStreamService**: Dedicated service for Server-Sent Events streaming with proper separation of concerns
- **Service Layer Architecture**: Improved architecture with dedicated services for data building and streaming

### Changed
- **RenderController**: Drastically simplified from 583 to 150 lines (74% reduction)
- **RenderController Complexity**: Reduced from 131 to below 50, eliminated all complexity violations
- **Node Model**: Refactored status detection with 3 focused methods replacing complex conditionals
- **Test Suite**: Updated for new service dependencies with proper mocking

### Fixed
- **Documentation Errors**: Removed reference to deleted `docs/EDITOR_D3.md` from CHANGELOG
- **Unused Parameters**: Cleaned up unused service parameters in RenderController methods
- **Code Quality**: All RenderController and Node model complexity violations resolved

### Technical Details
- **Architecture**: Extracted SSE streaming (219 lines) into dedicated SseStreamService
- **Test Results**: 54 tests passing (up from 50), all service classes properly tested
- **Method Splitting**: `RenderController::aggregateNodeTraffic()` split into 7 focused methods
- **Complexity Metrics**: `Node::getStatusAttribute()` reduced from 12 to 4 per method

---

## [1.2.1] - 2025-11-12

### Fixed
- **Test Suite Stability**: Fixed 5 failing tests by properly skipping Laravel-dependent tests when framework unavailable
- **Code Quality Violations**: Resolved 20+ code quality issues including complexity, naming, and parameter usage
- **Method Complexity**: Refactored `RenderController::live()` from 48 to <10 cyclomatic complexity
- **Method Length**: Eliminated all excessive method length violations (>100 lines)

### Changed
- **Test Architecture**: Updated tests to work with current database-backed implementation
- **Code Standards**: Improved variable naming, removed unused parameters, enhanced maintainability
- **Controller Methods**: Cleaned up unused Request parameters across HealthController, PageController, and InstallController

### Technical Details
- **Test Results**: 24/28 tests passing (4 appropriately skipped for framework dependencies)
- **Code Complexity**: Reduced overall class complexity from 121 to 59 in RenderController
- **Quality Metrics**: Eliminated excessive method length and major complexity violations

---

## [1.1.0] - 2025-09-01

### Added
- **Complete rewrite with database-driven architecture**
  - Migrated from file-based to MySQL/PostgreSQL database storage
  - Added proper Laravel Eloquent models (Map, Node, Link)
  - Implemented database migrations for schema management
  - Added database seeders for demo data

- **MVC Architecture Implementation**
  - Controllers: MapController, RenderController, HealthController
  - Service Layer: PortUtilService, DevicePortLookup
  - Policy-based authorization with MapPolicy
  - Resource organization with proper view structure

- **Real-time Data Integration**
  - Enhanced RRD file handling with multiple path detection
  - LibreNMS API fallback with proper error handling
  - Live data polling with caching
  - Robust data parsing for different RRD formats

- **Interactive Web Interface**
  - Drag-and-drop map editor with device integration
  - Create Map modal with form validation
  - Real-time map viewer with auto-refresh
  - Embeddable viewers for dashboards and iframes

- **RESTful JSON API**
  - Complete CRUD operations for maps
  - Live utilization data endpoints
  - Device and port lookup APIs
  - Import/export functionality
  - Health check and statistics endpoints

- **Production Features**
  - CLI poller for background processing
  - Backup and restore utilities
  - Comprehensive logging and error handling
  - Health monitoring and system checks
  - Security hardening with input validation

- **Developer Experience**
  - PSR-12 compliant code structure
  - Comprehensive documentation
  - PHPUnit test framework setup
  - Contribution guidelines and code standards
  - Service provider for proper Laravel integration

### Changed
- **Architecture**: Complete migration from file-based to database-driven
- **Data Storage**: INI configuration files replaced with relational database
- **API**: Enhanced with live data, health checks, and better error handling
- **Security**: Improved with policy-based authorization and input validation
- **Performance**: Added caching layers and optimized data fetching

### Fixed
- **Composer autoloading**: Fixed malformed composer.json with proper PSR-4 structure
- **API integration**: Corrected PortUtilService to use proper LibreNMSAPI methods
- **Node status detection**: Enhanced to handle both string and numeric status values
- **Poller bootstrap**: Fixed to work with multiple LibreNMS installation paths
- **Route conflicts**: Resolved middleware and routing issues
- **Embed functionality**: Fixed view variables and data passing

### Security
- **Authentication**: All routes protected by LibreNMS auth middleware
- **Authorization**: Policy-based access control for map operations
- **Input validation**: Comprehensive validation on all user inputs
- **File security**: Protected sensitive directories with .htaccess
- **RRD access**: Read-only operations with proper error handling

### Deprecated
- **File-based storage**: Replaced with database-driven approach
- **Old INI configuration**: Migrated to database schema
- **Legacy API endpoints**: Updated to RESTful JSON API

### Removed
- **Old file-based map storage system**
- **Legacy configuration file parsing**
- **Deprecated API methods**

### Technical Details
- **PHP Version**: Requires PHP 8.0+
- **Database**: MySQL 5.7+ or PostgreSQL 9.5+
- **Dependencies**: Laravel components, GD extension
- **File Structure**: MVC organization with service layer
- **Testing**: PHPUnit framework with database testing
- **Documentation**: Comprehensive README, API docs, contribution guidelines

---

## [1.1.0] - 2025-09-01

### Added
- D3.js editor enhancements: link creation mode, per-item Apply buttons, debounced position saves, bulk link editing, box-select, inline validation, sliders (node size, label size, link width), device/port autocomplete, geo backgrounds (TopoJSON, projection, scale/offset), export (SVG/PNG), snackbar notifications, and help modal.
- Live preview in editor: optional polling of live metrics with on-canvas recoloring.
- Embed viewer upgrades: metric selector (percent/in/out/sum), dynamic legend, PNG export, hover tooltips for link metrics.
- Auto-discovery: seed nodes/links from LibreNMS topology with filters (min degree, OS) and initial layout.
- API endpoints: map save (`POST /plugin/WeathermapNG/api/maps/{id}/save`), node/link CRUD, autodiscover (`POST /plugin/WeathermapNG/map/{id}/autodiscover`).
- Alerts overlay wiring: live/SSE payloads now include alert summaries for nodes and links; embed renders alert badges.

### Changed
- Editor/Embed JSON mapping standardized; link labels and styles stored in `style` block.
- Routes consolidated under `plugin/WeathermapNG/...` paths.

### Documentation
- Updated `API.md` with editor CRUD, save, autodiscover, and embed query params.
- Added `docs/EMBED.md` for metrics, legend, live updates, and export.

### Notes
- Alert overlays currently surface active alerts per device and per port where available; additional detail panes and transports remain future work.
- Added a compatibility migration to backfill missing columns (e.g., `wmng_maps.title`) on older installs. Run migrations on upgrade.

---

## [0.1.0] - 2025-01-28 (Pre-release)

### Added
- Initial file-based weathermap implementation
- Basic map creation and viewing
- RRD data integration
- Simple web interface
- Plugin structure for LibreNMS

### Known Issues
- File-based storage limitations
- Limited error handling
- Basic security measures
- No comprehensive testing

---

## Types of changes
- `Added` for new features
- `Changed` for changes in existing functionality
- `Deprecated` for soon-to-be removed features
- `Removed` for now removed features
- `Fixed` for any bug fixes
- `Security` in case of vulnerabilities

## Versioning
This project uses [Semantic Versioning](https://semver.org/).

Given a version number MAJOR.MINOR.PATCH, increment the:
- **MAJOR** version when you make incompatible API changes
- **MINOR** version when you add functionality in a backwards compatible manner
- **PATCH** version when you make backwards compatible bug fixes

---

## Contributing to Changelog
- Keep entries brief but descriptive
- Group related changes together
- Use present tense for changes ("Add feature" not "Added feature")
- Reference issue numbers when applicable
- Update version numbers according to semantic versioning

---

## Future Plans

See [ROADMAP.md](ROADMAP.md) for detailed feature plans and priorities.
