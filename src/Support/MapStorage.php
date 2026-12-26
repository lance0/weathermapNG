<?php

namespace LibreNMS\Plugins\WeathermapNG\Support;

use Illuminate\Database\Eloquent\Model;
use PDO;
use DomainException;

/**
 * One connection keeps plugin writes and LibreNMS reads in the same transaction.
 * The routing record lives in the backed-up LibreNMS database, outside the
 * replace-on-save plugin settings form and Laravel's cached file configuration.
 */
final class MapStorage
{
    public const KEY = 'weathermapng.storage';
    public const CONFLICT = 'Map tables exist in LibreNMS while storage points to a separate database. Inspect both databases before making changes.';
    public const TABLES = [
        'wmng_maps', 'wmng_nodes', 'wmng_links',
        'wmng_map_versions', 'wmng_map_favorites', 'wmng_map_templates',
    ];

    private readonly ?string $target;

    public function __construct()
    {
        $record = self::record(Model::resolveConnection()->getPdo());
        if (isset($record['pending'])) {
            throw new DomainException('Map storage move interrupted. Run ./lnms weathermapng:storage.');
        }
        $this->target = $record['target'] ?? null;
    }

    public static function database(): ?string
    {
        // Standalone Capsule consumers use the default (unqualified) schema.
        return function_exists('app') ? app(self::class)->target : null;
    }

    public static function table(string $table): string
    {
        $database = self::database();

        return $database === null ? $table : $database . '.' . $table;
    }

    public static function hasTable(string $table): bool
    {
        $connection = Model::resolveConnection();
        $database = self::database();
        if ($database === null) {
            return $connection->getSchemaBuilder()->hasTable($table);
        }

        // Older Laravel schema builders treat a dotted name as a literal table.
        return $connection->table('information_schema.tables')
            ->where('table_schema', $database)->where('table_name', $table)
            ->where('table_type', 'BASE TABLE')->exists();
    }

    public static function hasColumn(string $table, string $column): bool
    {
        $connection = Model::resolveConnection();
        $database = self::database();
        if ($database === null) {
            return $connection->getSchemaBuilder()->hasColumn($table, $column);
        }

        return $connection->table('information_schema.columns')
            ->where('table_schema', $database)->where('table_name', $table)
            ->where('column_name', $column)->exists();
    }

    public static function validateNames(string $core, string $target): void
    {
        foreach ([$core, $target] as $name) {
            if (!preg_match('/\A[a-zA-Z0-9_][a-zA-Z0-9_-]{0,63}\z/', $name)
                || in_array(strtolower($name), ['mysql', 'information_schema', 'performance_schema', 'sys'], true)) {
                throw new DomainException('Use a non-system database name with only letters, digits, underscore or hyphen (max 64).');
            }
        }
        if (strcasecmp($core, $target) === 0) {
            throw new DomainException('Choose a different database from LibreNMS.');
        }
    }

    public static function record(PDO $pdo): ?array
    {
        $query = $pdo->prepare('SELECT DATABASE(), config_value FROM config WHERE config_name = ?');
        $query->execute([self::KEY]);
        $row = $query->fetch(PDO::FETCH_NUM);
        if (!$row) {
            return null;
        }
        $data = json_decode((string) $row[1], true);
        if (($data['core'] ?? null) !== $row[0] || !is_string($data['target'] ?? null)) {
            throw new DomainException('Map storage record is invalid or belongs to another LibreNMS database. Check your restore.');
        }
        self::validateNames($row[0], $data['target']);

        if (isset($data['pending']) && !is_array($data['pending'])) {
            throw new DomainException('Invalid pending storage move. Check your restore.');
        }

        return $data;
    }

    /** Serialize setup and moves, including across Docker hosts on the same server. */
    public static function lock(PDO $pdo, ?string $database = null): void
    {
        $query = $pdo->prepare("SELECT GET_LOCK(CONCAT('wmng:', MD5(LOWER(COALESCE(?, DATABASE())))), 0)");
        $query->execute([$database]);
        if ((int) $query->fetchColumn() !== 1) {
            throw new DomainException('Another map installer or database move is active. Retry when it finishes.');
        }
    }

    public static function unlock(PDO $pdo, ?string $database = null): void
    {
        $query = $pdo->prepare("SELECT RELEASE_LOCK(CONCAT('wmng:', MD5(LOWER(COALESCE(?, DATABASE())))))");
        $query->execute([$database]);
    }
}
