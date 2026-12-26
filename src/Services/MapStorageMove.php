<?php

namespace LibreNMS\Plugins\WeathermapNG\Services;

use DomainException;
use LibreNMS\Plugins\WeathermapNG\Support\MapStorage;
use PDO;

/**
 * Use a single write PDO throughout. A reconnect must never silently discard
 * the advisory lock or retry DDL after an uncertain commit.
 */
final class MapStorageMove
{
    public function __construct(private readonly PDO $pdo)
    {
    }

    private function rows(string $sql, array $params = []): array
    {
        $query = $this->pdo->prepare($sql);
        $query->execute($params);

        return $query->fetchAll(PDO::FETCH_NUM);
    }

    /** @return array<string, string|null> Table => engine (null for views). */
    private function inventory(string $schema): array
    {
        $rows = $this->rows('SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA = ?', [$schema]);

        return array_column($rows, 1, 0);
    }

    private function requireAccess(string $schema): void
    {
        if (!$this->rows('SELECT 1 FROM information_schema.SCHEMATA WHERE SCHEMA_NAME = ?', [$schema])) {
            throw new DomainException("Database $schema is missing or inaccessible. Ask your DBA to provision it for the existing LibreNMS account. See docs/STORAGE.md.");
        }
        // Global grants can be partially revoked on a single MySQL schema.
        // Only count direct grants, including literal underscores in GRANT patterns.
        $pattern = $schema;
        if (str_contains($schema, '_')) {
            $partial = $this->rows("SHOW GLOBAL VARIABLES LIKE 'partial_revokes'");
            if (($partial[0][1] ?? 'OFF') === 'OFF') {
                $pattern = str_replace('_', '\\_', $schema);
            }
        }
        $grantee = "GRANTEE = CONCAT(QUOTE(SUBSTRING_INDEX(CURRENT_USER(), '@', 1)), '@', QUOTE(SUBSTRING_INDEX(CURRENT_USER(), '@', -1)))";
        $grants = $this->rows("SELECT PRIVILEGE_TYPE, TABLE_SCHEMA FROM information_schema.SCHEMA_PRIVILEGES
            WHERE $grantee AND CAST(TABLE_SCHEMA AS BINARY) IN (?, ?)", [$schema, $pattern]);
        // MySQL can use just the first matching grant. Never combine a
        // wildcard entry with a literal one to infer effective privileges.
        if ($pattern !== $schema && in_array($schema, array_column($grants, 1), true)) {
            throw new DomainException("Wildcard grant on $schema. Ask the DBA for a single literal grant on $pattern. See docs/STORAGE.md.");
        }
        $required = ['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'CREATE', 'ALTER', 'DROP', 'INDEX', 'REFERENCES'];
        $missing = array_diff($required, array_column($grants, 0));
        if ($missing) {
            throw new DomainException("Cannot confirm direct grants on $schema for " . implode(', ', $missing) . '. See docs/STORAGE.md.');
        }
    }

    /** Verify the runtime columns and count actual rows, not InnoDB estimates. */
    private function inspect(string $schema): array
    {
        $tables = $this->inventory($schema);
        // Status may run on a shared database with a nonstandard name.
        $identifier = str_replace('`', '``', $schema);
        $counts = [];
        foreach (MapStorage::TABLES as $table) {
            if (($tables[$table] ?? null) !== 'InnoDB') {
                throw new DomainException("Expected $schema.$table to be an accessible InnoDB table. Check installation and grants.");
            }
            $columns = InstallationReport::COLUMNS[substr($table, 5)];
            $this->pdo->query('SELECT `' . implode('`,`', $columns) . "` FROM `$identifier`.`$table` LIMIT 0");
            $counts[$table] = (int) $this->pdo->query("SELECT COUNT(*) FROM `$identifier`.`$table`")->fetchColumn();
        }

        return $counts;
    }

    private function checkDependencies(string $schema): void
    {
        $triggers = $this->rows('SELECT EVENT_OBJECT_TABLE FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = ?', [$schema]);
        if (array_intersect(MapStorage::TABLES, array_column($triggers, 0))) {
            throw new DomainException('A map table has triggers. Cross-database rename is unavailable.');
        }
        $keys = $this->rows('SELECT TABLE_SCHEMA, TABLE_NAME, REFERENCED_TABLE_SCHEMA, REFERENCED_TABLE_NAME
            FROM information_schema.KEY_COLUMN_USAGE WHERE REFERENCED_TABLE_NAME IS NOT NULL
            AND (TABLE_SCHEMA = ? OR REFERENCED_TABLE_SCHEMA = ?)', [$schema, $schema]);
        foreach ($keys as [$from, $table, $to, $reference]) {
            $local = $from === $schema && in_array($table, MapStorage::TABLES, true);
            $remote = $to === $schema && in_array($reference, MapStorage::TABLES, true);
            if ($local !== $remote) {
                throw new DomainException('A foreign key links a map table to an external table. Review the schema before moving.');
            }
        }
    }

    public static function checkVersion(string $version): void
    {
        $maria = stripos($version, 'mariadb') !== false;
        if (!preg_match('/^(?:5\.5\.5-)?(\d+\.\d+\.\d+)/', $version, $parts)
            || version_compare($parts[1], $maria ? '10.6.1' : '8.0.13', '<')) {
            throw new DomainException('Moving tables requires MariaDB 10.6.1+ or MySQL 8.0.13+ for atomic RENAME TABLE.');
        }
    }

    /**
     * Run under MapStorage::lock. A pending record blocks normal access while
     * DDL is in flight. Rerunning after a crash checks which side owns all six.
     */
    public function run(?string $target, bool $rollback, bool $apply, callable $output): void
    {
        // RENAME implicitly commits the pending record, but the final routing
        // write would be rolled back on disconnect without session autocommit.
        if ($apply && ($this->pdo->inTransaction() || (int) $this->pdo->query('SELECT @@SESSION.autocommit')->fetchColumn() !== 1)) {
            throw new DomainException('Storage changes require autocommit enabled and no open transaction.');
        }
        // Metadata locks can also block preflight reads and status checks.
        $this->pdo->exec('SET SESSION lock_wait_timeout = 10');
        $core = $this->pdo->query('SELECT DATABASE()')->fetchColumn();
        $record = MapStorage::record($this->pdo);
        $pending = $record['pending'] ?? null;
        $selected = $record['target'] ?? null;
        if ($rollback && $target !== null || $apply && !$rollback && $target === null) {
            throw new DomainException('Choose exactly one of --to=DATABASE or --rollback for a move.');
        }
        if (!$rollback && $target === null) {
            if ($pending !== null) {
                throw new DomainException("Interrupted move between $core and $selected. Preview --to=$selected or --rollback to recover.");
            }
            if ($selected !== null && array_intersect(MapStorage::TABLES, array_keys($this->inventory($core)))) {
                throw new DomainException(MapStorage::CONFLICT);
            }
            $output($selected !== null ? "Separate map storage in $selected. Include both databases in backups." : 'Shared storage. Decline any validate.php fix that drops wmng_* tables.');
            foreach ($this->inspect($selected ?? $core) as $table => $count) {
                $output("$table  $count");
            }
            if ($selected === null) {
                $output('Preview isolation with ./lnms weathermapng:storage --to=weathermapng');
            }
            return;
        }
        if ($rollback && $selected === null) {
            throw new DomainException('Already using shared storage. No move is recorded.');
        }
        if ($selected !== null && $target !== null && $selected !== $target) {
            throw new DomainException("Storage already points to $selected. Roll back before changing destinations.");
        }
        $target ??= $selected;
        MapStorage::validateNames($core, $target);
        self::checkVersion($this->pdo->query('SELECT VERSION()')->fetchColumn());
        // Two installations may be offered the same empty database. Both
        // locks are nonblocking, including when moves run in opposite directions.
        MapStorage::lock($this->pdo, $target);
        try {
            $this->move($core, $target, $record, $rollback, $apply, $output);
        } finally {
            MapStorage::unlock($this->pdo, $target);
        }
    }

    private function move(string $core, string $target, ?array $record, bool $rollback, bool $apply, callable $output): void
    {
        $pending = $record['pending'] ?? null;
        $this->requireAccess($core);
        $this->requireAccess($target);

        $shared = array_intersect(MapStorage::TABLES, array_keys($this->inventory($core)));
        $separate = array_keys($this->inventory($target));
        $atCore = count($shared) === count(MapStorage::TABLES) && !$separate;
        $atTarget = !$shared && count($separate) === count(MapStorage::TABLES) && !array_diff(MapStorage::TABLES, $separate);
        if ((!$atCore && !$atTarget) || ($pending === null && $atCore !== ($record === null))) {
            throw new DomainException('Storage is ambiguous. Expected six tables at the recorded source and an empty destination. No tables were moved.');
        }
        $from = $atCore ? $core : $target;
        $to = $rollback ? $core : $target;
        $counts = $this->inspect($from);
        $this->checkDependencies($from);
        if ($pending !== null && $pending !== $counts) {
            throw new DomainException('Row counts differ from the pending move. Stop writes and check both databases against the backup.');
        }
        if ($from === $to && $pending === null) {
            $output("Already using $to. No changes needed.");
            return;
        }
        $output($from === $to ? "Finalize interrupted move in $to." : "Move six map tables from $from to $to.");
        foreach ($counts as $table => $count) {
            $output("$table  $count");
        }
        if (!$apply) {
            $output('Preview only. Back up both databases and pause writers, then repeat with --apply.');
            return;
        }

        if ($from !== $to) {
            if ($pending === null) {
                $this->saveRecord($core, $target, $counts);
            }
            $renames = array_map(fn ($table) => "`$from`.`$table` TO `$to`.`$table`", MapStorage::TABLES);
            // DDL implicitly commits. Never drop, copy, disable FKs or retry piecemeal.
            $this->pdo->exec('RENAME TABLE ' . implode(', ', $renames));
            if ($this->inspect($to) !== $counts || array_intersect(MapStorage::TABLES, array_keys($this->inventory($from)))) {
                throw new DomainException('Verification failed. Keep writers stopped and check both databases against the backup.');
            }
            $this->checkDependencies($to);
        }
        if ($rollback) {
            $this->pdo->prepare('DELETE FROM config WHERE config_name = ?')->execute([MapStorage::KEY]);
        } else {
            $this->saveRecord($core, $target, null);
        }
        $output("Verified six tables in $to. Restart long-running workers and run verify-deployment.php.");
        $output($rollback ? 'Shared storage restored. Decline DROP TABLE fixes for wmng_*.' : "Include $core and $target in every backup.");
    }

    private function saveRecord(string $core, string $target, ?array $pending): void
    {
        $value = json_encode(compact('core', 'target', 'pending'), JSON_THROW_ON_ERROR);
        $this->pdo->prepare('INSERT INTO config (config_name, config_value) VALUES (?, ?)
            ON DUPLICATE KEY UPDATE config_value = ?')->execute([MapStorage::KEY, $value, $value]);
    }
}
