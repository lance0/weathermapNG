<?php

namespace LibreNMS\Plugins\WeathermapNG\Tests;

use DomainException;
use LibreNMS\Plugins\WeathermapNG\Services\InstallationReport;
use LibreNMS\Plugins\WeathermapNG\Services\MapStorageMove;
use LibreNMS\Plugins\WeathermapNG\Support\MapStorage;
use PDO;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

class MapStorageTest extends TestCase
{
    public function test_contract_covers_exactly_the_moved_tables(): void
    {
        $this->assertEqualsCanonicalizing(MapStorage::TABLES,
            array_map(fn ($table) => 'wmng_' . $table, array_keys(InstallationReport::COLUMNS)));
        MapStorage::validateNames('librenms', 'map-data_2');
    }

    public static function invalidDestinations(): array
    {
        return array_map(fn ($name) => [$name], [
            '', 'LibreNMS', 'mysql', 'SYS', 'performance_schema', 'information_schema',
            'path.to', 'map`db', '-option', 'db%', "maps\n", str_repeat('a', 65),
        ]);
    }

    #[DataProvider('invalidDestinations')]
    public function test_unsupported_destination_is_rejected(string $name): void
    {
        $this->expectException(DomainException::class);
        MapStorage::validateNames('librenms', $name);
    }

    public static function versions(): array
    {
        return [
            ['8.0.12', false], ['8.0.13', true], ['8.4.13', true],
            ['10.6.0-MariaDB', false], ['5.5.5-10.6.1-MariaDB', true],
            ['10.11.19-MariaDB-deb12', true], ['unknown', false],
        ];
    }

    #[DataProvider('versions')]
    public function test_move_requires_atomic_rename(string $version, bool $supported): void
    {
        if (!$supported) {
            $this->expectException(DomainException::class);
        }
        MapStorageMove::checkVersion($version);
        $this->assertTrue($supported);
    }

    private function database(): PDO
    {
        if (!extension_loaded('pdo_sqlite')) {
            $this->markTestSkipped('pdo_sqlite required');
        }
        if (class_exists(PDO\Sqlite::class)) {
            $pdo = new PDO\Sqlite('sqlite::memory:');
            $pdo->createFunction('DATABASE', fn () => 'librenms');
        } else {
            $pdo = new PDO('sqlite::memory:');
            $pdo->sqliteCreateFunction('DATABASE', fn () => 'librenms');
        }
        $pdo->exec('CREATE TABLE config (config_name TEXT PRIMARY KEY, config_value TEXT)');

        return $pdo;
    }

    public function test_shared_default_and_restore_under_a_different_name(): void
    {
        $pdo = $this->database();
        $this->assertNull(MapStorage::record($pdo));
        $insert = $pdo->prepare('REPLACE INTO config VALUES (?, ?)');
        $record = ['core' => 'librenms', 'target' => 'weathermapng', 'pending' => null];
        $insert->execute([MapStorage::KEY, json_encode($record)]);
        $this->assertSame($record, MapStorage::record($pdo));
        $record['core'] = 'another_install';
        $insert->execute([MapStorage::KEY, json_encode($record)]);
        $this->expectException(DomainException::class);
        MapStorage::record($pdo);
    }

    public function test_corrupt_record_never_becomes_shared_storage(): void
    {
        $pdo = $this->database();
        $pdo->prepare('INSERT INTO config VALUES (?, ?)')->execute([MapStorage::KEY, '{invalid']);
        $this->expectException(DomainException::class);
        MapStorage::record($pdo);
    }
}
