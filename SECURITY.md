# Security Policy

## Reporting a vulnerability

Do not open a public issue for a security problem.

1. Use GitHub's private vulnerability reporting: **Security → Report a vulnerability** in this repository.
2. Include affected version (`VERSION` or the release tag), a reproduction, and the impact you observed.
3. Allow reasonable time for a fix before disclosure. Fixes ship in the latest release; security updates are not provided for older tags.

## Supported versions

Only the latest release receives security fixes. `main` contains unreleased work and is not a supported production target.

Check the [latest stable release](https://github.com/lance0/weathermapNG/releases/latest)
and follow the [upgrade guide](docs/INSTALL.md#updating).

## Scope

In scope:

- Authentication or authorization bypass in plugin routes.
- Cross-site scripting through map names, labels, node `meta`, webhooks, or rendered SVG.
- SQL injection, unsafe deserialization, or path traversal in import, export, setup, or release scripts.
- Credential or secret disclosure from configuration, logs, or diagnostics.
- Server-side request forgery in alert, webhook, or lookup paths.

Out of scope: vulnerabilities in LibreNMS itself, the LibreNMS Docker image, or a host that exposes backup files, `.env`, logs, or SQL dumps under the web root.

## Security model

- The three public probes (`/health`, `/ready`, `/live`) require no login. Other routes use the LibreNMS session unless a supported read route accepts an embed token.
- Any authenticated user can view all maps. Map changes, device lookups, version history, installation and detailed diagnostics require a LibreNMS administrator.
- Any logged-in user can change their own favorites and saved views. The session determines whose settings are read and written.
- An embed token (`WEATHERMAPNG_EMBED_TOKEN`) authorizes only the embed, JSON, live, and SSE read routes.
- Do not expose the plugin checkout's `output/` directory, configuration overrides, or logs as static content.

See [docs/API.md](docs/API.md) for the per-route authorization tiers and [docs/INSTALL.md](docs/INSTALL.md#configuration-and-precedence) for secret handling.
