# WeathermapNG command line

Run these commands as the LibreNMS runtime user from the **LibreNMS root**.
Start by checking which commands the installed plugin provides.

```bash
cd /opt/librenms
php artisan list weathermapng
```

For Docker, run the same commands inside the app container. With the sample
Compose file, run this from the host project directory and substitute the
existing service name if needed.

```bash
docker compose -f docker-compose.simple.yml exec -u librenms -w /opt/librenms librenms php artisan list weathermapng
```

## List maps

```bash
./lnms weathermapng:list-maps
./lnms weathermapng:list-maps --format=json
```

Both commands are read-only. The table shows each map's ID, name, title, node
and link counts, and last update. JSON adds width, height, background and tags.
The `nodes` and `links` fields are counts. An empty inventory returns `[]`.

## Export one map

Replace `42` with the ID from the listing. The first command prints JSON.
The second writes a legacy PHP Weathermap file and replaces any existing
file at that path.

```bash
./lnms weathermapng:export 42
./lnms weathermapng:export 42 --format=conf --output="$HOME/map-42.conf"
```

Use `--output` with either format to write directly to a file outside the
web root. With Docker the path belongs to the container. Copy the file out
before recreating the container. Check the exit status before using the file.

[Map JSON](API.md#map-json-payload) contains one map and its topology.
For templates, history, favorites and plugin settings, follow the
[backup guide](INSTALL.md#backup-and-recovery).

**Unreleased on `main`** — JSON listings and exports to the terminal preserve
literal text such as `<info>`. The export command also rejects malformed IDs
such as `42abc` before opening the output file. On v1.19.0, double-check the
numeric ID and use `--output` for exports containing formatting tags.

## Create and populate a map

Both operations **write to the database**. Create an empty map first.

```bash
./lnms weathermapng:create-map campus-core --title="Campus core" \
  --width=1200 --height=800 --background='#ffffff' --tags=campus --tags=core
```

Use letters, digits, hyphens or underscores in the name. Dimensions default
to 800 × 600 pixels. Each can range from 100 to 4096.

Use the ID printed by `create-map` in place of `42` below. Discovery adds
missing nodes and links from existing LibreNMS topology data to that map.
Repeat `--os` to include several operating systems, or omit it to consider
all eligible devices.

```bash
./lnms weathermapng:discover 42 --os=ios --os=iosxe
```

## Check storage and updates

- From LibreNMS, run `./lnms weathermapng:storage` for the current database
  and row counts. See [map storage](STORAGE.md) for move and rollback previews.
- From the **plugin directory**, run `./bin/check-update.php` to
  [compare versions](INSTALL.md#updating) or `php verify-deployment.php --json`
  to [check the installation](INSTALL.md#diagnostics-and-targeted-recovery).
  These scripts leave the installation unchanged.
