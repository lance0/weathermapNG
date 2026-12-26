<?php

namespace LibreNMS\Plugins\WeathermapNG\Tests;

use Illuminate\Container\Container;
use Illuminate\Database\Capsule\Manager as Capsule;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use LibreNMS\Plugins\WeathermapNG\RRD\RRDTool;
use LibreNMS\Plugins\WeathermapNG\Services\RrdDataService;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\Attributes\PreserveGlobalState;
use PHPUnit\Framework\Attributes\RunTestsInSeparateProcesses;
use PHPUnit\Framework\TestCase;

final class RrdFixturePort extends Model
{
    protected $table = 'ports';
    protected $primaryKey = 'port_id';
}

final class RrdFixtureDevice extends Model
{
    protected $table = 'devices';
    protected $primaryKey = 'device_id';
}

// Isolate the App model aliases and Eloquent connection from other tests.
#[RunTestsInSeparateProcesses]
#[PreserveGlobalState(false)]
final class RrdLookupRegressionTest extends TestCase
{
    public static function lookups(): array
    {
        return [
            'Eloquent direct' => [true, false],
            'Eloquent preloaded' => [true, true],
            'query builder direct' => [false, false],
            'query builder preloaded' => [false, true],
        ];
    }

    #[DataProvider('lookups')]
    public function test_port_traffic_uses_the_correct_device(bool $eloquent, bool $preload): void
    {
        if (!extension_loaded('pdo_sqlite')) {
            $this->markTestSkipped('pdo_sqlite required');
        }
        if ($eloquent) {
            class_alias(RrdFixturePort::class, 'App\Models\Port');
            class_alias(RrdFixtureDevice::class, 'App\Models\Device');
        }

        $db = new Capsule(new Container());
        $db->addConnection(['driver' => 'sqlite', 'database' => ':memory:']);
        $db->bootEloquent();
        DB::swap($db->getDatabaseManager());
        DB::statement('CREATE TABLE ports (port_id INTEGER PRIMARY KEY, device_id INTEGER, ifIndex INTEGER, ifName TEXT)');
        DB::statement('CREATE TABLE devices (device_id INTEGER PRIMARY KEY, hostname TEXT, sysName TEXT)');
        DB::statement("INSERT INTO devices VALUES (7, 'router-a', NULL), (9, 'router-b', NULL)");
        DB::statement("INSERT INTO ports VALUES (42, 7, 1, 'eth0'), (43, 9, 1, 'eth0')");

        $base = sys_get_temp_dir() . '/wmng-lookup-' . bin2hex(random_bytes(8));
        $paths = [42 => "$base/router-a/port-id42.rrd", 43 => "$base/router-b/port-id43.rrd"];
        $tool = $this->createStub(RRDTool::class);
        $tool->method('getLastValues')->willReturnMap([
            [$paths[42], ['traffic_in' => 10, 'traffic_out' => 20]],
            [$paths[43], ['traffic_in' => 30, 'traffic_out' => 40]],
        ]);
        $service = new RrdDataService($tool, $base);
        try {
            foreach ($paths as $path) {
                mkdir(dirname($path), 0700, true);
                touch($path);
            }
            DB::enableQueryLog();
            if ($preload) {
                $service->preloadPortInfo([42, 43]);
                $service->preloadDeviceInfo([9, 7]);
            }
            $this->assertSame(['in' => 80, 'out' => 160], $service->getPortTraffic(42));
            $this->assertSame(['in' => 240, 'out' => 320], $service->getPortTraffic(43));
            $queries = DB::getQueryLog();
            $this->assertCount($preload ? 2 : 4, $queries);
            // SQLite can treat an unknown double-quoted column as a string literal.
            foreach ($queries as $query) {
                $this->assertStringNotContainsString('rrd_path', $query['query']);
            }
        } finally {
            foreach ($paths as $path) {
                unlink($path);
                rmdir(dirname($path));
            }
            rmdir($base);
        }
    }
}
