<p align="center">
  <img src="wmng.png" alt="WeathermapNG live map: nodes with traffic labels, colored links, minimap and legend" width="900">
</p>

# WeathermapNG

Network weathermap plugin for LibreNMS. It renders the topology LibreNMS already
knows as a live map: per-link traffic from RRD files, CPU/memory overlays, alert
badges, and an embeddable viewer for dashboards and NOC walls. Maps are built in
a 3-panel editor with undo/redo, LLDP/CDP auto-discovery, templates, version
history, and multi-select bulk edits.

[Documentation](docs/README.md) · [Install](#quick-start) ·
[Releases](https://github.com/lance0/weathermapNG/releases) ·
[Known issues](KNOWN_ISSUES.md) · [Security](SECURITY.md) ·
[Changelog](CHANGELOG.md)

![LibreNMS latest](https://img.shields.io/badge/LibreNMS-latest-88A0CE)
![PHP 8.2+](https://img.shields.io/badge/PHP-8.2%2B-777BB4)
![Version 1.19.0](https://img.shields.io/badge/version-1.19.0-0078D4)

## Quick start

Run this as the LibreNMS runtime user. The parent plugin directory must already
permit that user to create the checkout.

```bash
sudo -u librenms -H bash
export LIBRENMS_PATH=/opt/librenms
cd "$LIBRENMS_PATH/html/plugins"
git clone --branch v1.19.0 --depth 1 https://github.com/lance0/weathermapNG.git WeathermapNG
cd WeathermapNG
./quick-install.sh
php verify-deployment.php --json
exit
```

The installer installs dependencies, applies schema changes, clears caches, and
registers the plugin with these two commands:

```bash
composer config --global repositories.weathermapng /path/to/WeathermapNG
lnms plugin:add librenms/weathermapng
```

The final read-only `verify-deployment.php` report checks what LibreNMS
actually registered. Log in to LibreNMS afterwards and open
`/plugin/WeathermapNG`; an empty index offers **Create Sample Map** for a
device-free example.

Docker, packaged installs, upgrades, and recovery are covered in the
[installation guide](docs/INSTALL.md).

<p align="center">
  <img src="wmng-editor.png" alt="WeathermapNG editor: 3-panel layout with toolbox, canvas, and properties sidebar" width="900">
</p>

## What you get

- **Live traffic**: RRD-backed bandwidth per link with animated flow,
  percent/in/out/sum metrics, CPU/memory overlays,
  [ping latency and packet loss](docs/EMBED.md#ping-latency-and-packet-loss),
  severity-colored alert badges, and RRD graph hover on nodes and links.
- **Editor**: 3-panel toolbox, canvas, and properties layout with undo/redo,
  grid snap, zoom/pan/minimap, and keyboard shortcuts. Per-node style overrides
  (fill, label color, shape, size) apply to a multi-selection, and icon-only
  controls carry ARIA labels.
- **Bulk editing**: marquee multi-select, Ctrl/Cmd+A select-all, group drag,
  and bulk delete or style apply with undo.
- **Navigation**: nested maps with click-through drill-down and breadcrumbs,
  per-user favorites with an index filter, and tag filtering.
- **Authoring**: LLDP/CDP auto-discovery from LibreNMS topology data, the
  built-in Data Center, WAN / MPLS, Campus Network, and Branch Office
  templates, legacy PHP Weathermap `.conf` import, and JSON import/export.
- **Versioning**: snapshot, history, restore, compare, and delete for each map.
- **Embedding**: iframe viewer with query parameters, kiosk/NOC wall mode with
  map cycling, SSE or polling updates, and [PNG, SVG and print-to-PDF exports](docs/EMBED.md#exports).
- **Operations**: public health, readiness, and liveness probes, an admin
  diagnostics page, and render debug overlays.

Any logged-in LibreNMS user can view maps and manage personal favorites.
Editing maps, running lookups and accessing version history or detailed
diagnostics require an administrator. See [access by route](docs/API.md#auth-tiers).

**Unreleased on `main`** — [saved map views](docs/API.md#saved-views),
[custom OID readings](docs/EMBED.md#custom-oid-metrics) and
[JSON update checks](docs/INSTALL.md#json-output-for-monitoring) are available
for testing. The quick start installs the latest stable release.

## Tasks

| Task | Guide |
|------|-------|
| Install, upgrade, or recover | [Installation](docs/INSTALL.md) · [Updating](#updating) |
| LibreNMS offers to drop `wmng_*` tables | Answer **n**. See [optional separate storage](docs/STORAGE.md). |
| Embed a map or run a NOC wall | [Embed viewer](docs/EMBED.md) |
| List, export or create maps from the shell | [CLI commands](docs/CLI.md) |
| Call a route from a script | [API reference](docs/API.md) |
| Check production readiness | [Deployment](docs/DEPLOYMENT.md) · [Diagnostics](docs/INSTALL.md#diagnostics-and-targeted-recovery) |
| Tune large maps | [Performance notes](docs/PERFORMANCE.md) |
| Contribute or run tests | [Contributing](CONTRIBUTING.md) · [Roadmap](ROADMAP.md) |
| Cut a release | [Release process](RELEASE.md) · [Versioning](docs/VERSIONING.md) |

## Requirements and compatibility

| Component | Requirement |
|-----------|-------------|
| PHP | 8.2+ with `gd`, `json`, `pdo`, and `mbstring` |
| LibreNMS | Latest stable with v2 plugin support. See [compatibility](docs/DEPLOYMENT.md#compatibility) |
| Database | MySQL or MariaDB, as installed by LibreNMS |
| Composer | Usable by the runtime user; plugin registration uses the `lnms` CLI |
| RRD data | RRD files readable by the runtime user |
| Host | Linux `flock` (util-linux) for installer locking; checkout writable by the runtime user |

Newer LibreNMS releases can raise the PHP minimum above 8.2. Follow the
requirement of the LibreNMS version you run. CI runs PHPUnit on PHP 8.2, 8.3 and 8.4
and separately in the LibreNMS Docker image.

## Documentation

The [documentation index](docs/README.md) maps every page, or start directly at
the task above. Main pages:

| Page | Scope |
|------|-------|
| [Installation](docs/INSTALL.md) | Native and Docker install, configuration, upgrades, diagnostics, backup and recovery. |
| [CLI](docs/CLI.md) | List, export, create and populate maps from LibreNMS. |
| [Map storage](docs/STORAGE.md) | Preview a move, manage separate storage and restore paired backups. |
| [API](docs/API.md) | Every route with method, auth tier, and payload shape. |
| [Embed viewer](docs/EMBED.md) | Iframe parameters, kiosk mode, token auth, export. |
| [Deployment](docs/DEPLOYMENT.md) | Probes, verification checklist, optional poller, security notes, compatibility. |
| [Performance](docs/PERFORMANCE.md) | Caching, render costs, suggested map budgets, profiling checklist. |
| [Versioning](docs/VERSIONING.md) | SemVer rules, version sources, map version history. |

## Updating

From the plugin directory, run `./bin/check-update.php` to check for a
stable release. The command prints upgrade instructions and leaves the
installation unchanged. On older releases, go straight to the
[Git, Docker or archive upgrade steps](docs/INSTALL.md#updating).

Back up the database and configuration before upgrading. Shared storage
remains the default. With [separate map storage](docs/STORAGE.md), back up
and restore both databases together.

## License

MIT License — see [LICENSE](LICENSE)
