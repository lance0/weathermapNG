# WeathermapNG documentation

Find the page for the task at hand. The [project README](../README.md) is a
short overview. These guides follow `main`. For the exact instructions that
shipped with an installation, select its release tag in GitHub's branch menu.
See [Unreleased](../CHANGELOG.md#unreleased) for changes since the last tag.

## Start here

| Page | Scope |
|------|-------|
| [Installation](INSTALL.md) | Canonical stable install for native and Docker, configuration precedence, upgrades, [diagnostics](INSTALL.md#diagnostics-and-targeted-recovery), backup and recovery. |

## Use

| Page | Scope |
|------|-------|
| [Embed viewer](EMBED.md) | Iframe embedding and query parameters, live updates, kiosk/NOC wall mode, drill-down, embed tokens, PNG and SVG export. |
| [CLI commands](CLI.md) | List and export maps, create a map and populate it from LibreNMS discovery data. |
| [API](API.md) | Every route with method, auth tier, and payload shape, including [health and metrics routes](API.md#health-and-metrics-routes) and the error shape. |

## Operate

| Page | Scope |
|------|-------|
| [Check for updates](INSTALL.md#updating) | Compare versions and upgrade a Git checkout, archive or Docker deployment. |
| [Map storage](STORAGE.md) | Handle LibreNMS schema warnings, preview a move, back up both databases and roll back. |
| [Deployment](DEPLOYMENT.md) | Production checks, public probes, [diagnostics](DEPLOYMENT.md#diagnostics), optional poller, authorization model, and compatibility. |
| [Performance](PERFORMANCE.md) | Caching, RRD and live-data cost, browser rendering, suggested map budgets, and a profiling checklist. |

## Reference

| Page | Scope |
|------|-------|
| [Versioning](VERSIONING.md) | SemVer rules, version sources, [pre-release checks](VERSIONING.md#pre-release-checklist), and map version history, comparison, and restoration. |
| [Known issues](../KNOWN_ISSUES.md) | Documented limitations, by-design behavior, and operational edge cases. |
| [Security policy](../SECURITY.md) | Supported versions and how to report a vulnerability privately. |

## Project

| Page | Scope |
|------|-------|
| [Release process](../RELEASE.md) | Pre-release validation flow, manual QA checklist, and tagging. |
| [Roadmap](../ROADMAP.md) | Completed work by version, planned features, and non-goals. |
| [Changelog](../CHANGELOG.md) | Release history. |
| [Contributing](../CONTRIBUTING.md) | Development setup, checks, integration and browser testing, and the pull request process. |
