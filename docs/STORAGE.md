# Keep map tables out of LibreNMS schema checks

**If `validate.php` offers to drop `wmng_*` tables, answer `n`.** Dropping them
deletes maps, nodes, links, templates, versions and favorites.

Most installations can keep the shared database. Nothing moves during an
install or update. If your site requires a clean schema check, you can move
the six tables to a dedicated database on the same server. The tradeoff is
that you must back up and restore both databases together.

The storage command ships with v1.19.0 and later. On older versions, follow
the [upgrade steps](INSTALL.md#upgrade-steps) first. Run commands from the
LibreNMS directory as the LibreNMS user. Start with a read-only check of
the database location and exact row counts.

```sh
cd /opt/librenms
./lnms weathermapng:storage
```

For Docker, use your existing Compose project and app service name. For example,
run `docker compose -f docker-compose.simple.yml exec -u librenms -w /opt/librenms librenms ./lnms weathermapng:storage`.
Use the same prefix for the commands below. Keep the existing volumes and
LibreNMS database configuration.

## Prepare once

1. Finish the [normal install or upgrade](INSTALL.md) on **every** app and
   worker host. Confirm all six tables are healthy in the shared database.
2. Use a single writable MariaDB 10.6.1+ or MySQL 8.0.13+ server with InnoDB.
   This procedure assumes an unprefixed connection, no custom triggers or
   external foreign keys on map tables, and no replication filters or split
   read/write routing. Before previewing, ask the database administrator to
   check for triggers and incoming or outgoing foreign keys linking the six
   tables to other tables, including in other databases. The LibreNMS account
   may only see part of that metadata. Review custom views and jobs too.
3. Ask your database administrator for one empty database and direct grants
   for the existing LibreNMS account. For example, **replace** the account
   and host below with the exact existing grant identity. No new password,
   service, PHP extension or environment variable is needed.

```sql
CREATE DATABASE weathermapng CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, DROP, INDEX, REFERENCES
  ON weathermapng.* TO 'librenms'@'localhost';
```

Use a simple alphanumeric destination. The command accepts letters, digits,
underscores and internal hyphens, up to 64 characters. Where database grants
use wildcards, escape literal underscores (for example, `map\_data` for
`map_data`). Use a single literal grant. Preflight rejects an unescaped
underscore when wildcards are active, even alongside an escaped grant.
MySQL with [partial revokes](https://dev.mysql.com/doc/refman/8.4/en/partial-revokes.html)
enabled treats underscores literally. The account needs direct database-level
grants on both databases for upgrades and rollback. Preflight excludes global,
role-only and table-specific privileges. Stay on shared storage if the host
restricts grants.

## Preview, then move

```sh
./lnms weathermapng:storage --to=weathermapng
```

Check the names and counts. Pause map edits, imports, scheduled writers and
deployments on all hosts. Drain in-flight requests and take a verified backup
of both databases and the [runtime configuration](INSTALL.md#backup-and-recovery).
The command locks both database names against concurrent moves and setup. It
cannot stop requests already in progress. Applying a move requires a session
with autocommit enabled and no open transaction.

```sh
./lnms weathermapng:storage --to=weathermapng --apply
./lnms weathermapng:storage
php html/plugins/WeathermapNG/verify-deployment.php
php validate.php -g database
```

Compare the counts and check for remaining warnings. Use
[`./lnms weathermapng:list-maps`](CLI.md#list-maps) to compare the node and
link counts for individual maps. Restart long-running
workers and refresh PHP workers before reopening access. Open an existing
map and check its links, favorites and history. The plugin keeps using the
LibreNMS connection for transactions. Devices, ports, users, settings and
plugin registration stay in LibreNMS. **Do not change `DB_DATABASE`.**

## Back up and restore a pair

Include both databases in one consistent snapshot. For instance, from a
private backup directory with a suitable backup account, use this in place
of the single-database dump in the installation guide.

```sh
umask 077
mariadb-dump --defaults-extra-file=/secure/librenms-backup.cnf \
  --single-transaction --routines --events --triggers \
  --databases librenms weathermapng > librenms-and-maps.sql
```

Use the equivalent `mysqldump` on MySQL. Avoid DDL during the snapshot. Keep
the matching code, configuration, grants and files. Test the restore on an
**isolated server** using the same two names and a matching version of the
plugin. This dump selects databases by name. Passing another default database
to the client does **not** redirect it. Never test it against production.

The LibreNMS `config` row `weathermapng.storage` records the owning database,
destination and any unfinished move. Preserve it with the core backup. An
absent row means shared storage. Restoring just one side, deleting the row
or pointing a clone at a live destination can strand maps or mix installations.
Run the checks above before allowing writes.

## Undo or recover

**Before every rollback**, pause all writers and deployments, drain in-flight
requests on all hosts and verify a fresh backup of both databases and runtime
configuration. For a downgrade, finish the rollback with the current plugin
before installing older code. Older installers can create empty shared tables.

```sh
./lnms weathermapng:storage --rollback
./lnms weathermapng:storage --rollback --apply
```

Repeat the verification and worker restart above. The dedicated database
remains empty. The shared-database warnings will return.

If a move stops, keep writers paused. Run the status command and correct
missing grants or locks. Preview the desired final location with the original
`--to=weathermapng` or `--rollback`. When one side holds all six tables and
the counts match the pending record, repeat with `--apply` to finish. If
tables are split, duplicated or counts differ, stop and compare with the
backup. Do not delete tables, edit the record or rerun an old installer.

## Why this works

LibreNMS [enumerates base tables in its database](https://github.com/librenms/librenms/blob/26.12.2/LibreNMS/DB/Schema.php#L314-L323)
and [generates DROP statements](https://github.com/librenms/librenms/blob/26.12.2/LibreNMS/Validations/Database/CheckSchemaStructure.php#L254-L257).
Its [collation check](https://github.com/librenms/librenms/blob/26.12.2/LibreNMS/Validations/Database/CheckSchemaCollation.php#L41)
also examines that database. Moving only the plugin tables keeps those
checks intact without modifying LibreNMS or its migration history.

The command uses one multi-table `RENAME TABLE` and verifies required columns,
counts and visible foreign key dependencies. The routing record is written
separately because DDL commits implicitly. See the restrictions for
[MariaDB](https://mariadb.com/docs/server/reference/sql-statements/data-definition/rename-table)
and [MySQL](https://dev.mysql.com/doc/refman/8.4/en/rename-table.html).
