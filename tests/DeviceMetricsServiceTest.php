<?php

namespace LibreNMS\Plugins\WeathermapNG\Tests;

use Carbon\CarbonImmutable;
use LibreNMS\Plugins\WeathermapNG\Services\CustomOidMetrics;
use Illuminate\Database\Capsule\Manager as Capsule;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Facade;
use LibreNMS\Plugins\WeathermapNG\Services\DeviceDataService;
use LibreNMS\Plugins\WeathermapNG\Services\DeviceMetricsService;
use LibreNMS\Plugins\WeathermapNG\Services\PortUtilService;
use PHPUnit\Framework\TestCase;

class DeviceMetricsServiceTest extends TestCase
{
    protected function setUp(): void
    {
        parent::setUp();
        if (!extension_loaded('pdo_sqlite')) {
            $this->markTestSkipped('pdo_sqlite required');
        }
        $db = new Capsule(new \Illuminate\Container\Container());
        $db->addConnection(['driver' => 'sqlite', 'database' => ':memory:']);
        Facade::clearResolvedInstance('db');
        Facade::getFacadeApplication()->instance('db', $db->getDatabaseManager());
        DB::statement('CREATE TABLE processors (device_id INTEGER, processor_usage REAL)');
        DB::statement('CREATE TABLE mempools (device_id INTEGER, mempool_perc REAL)');
        DB::statement('INSERT INTO processors VALUES (1, 20), (1, 40)');
        DB::statement('INSERT INTO mempools VALUES (1, 50)');
    }

    protected function tearDown(): void
    {
        Facade::clearResolvedInstance('db');
        parent::tearDown();
    }

    public function test_unknown_usage_is_distinct_from_zero_in_scalar_and_batch_results(): void
    {
        DB::statement('INSERT INTO processors VALUES (2, NULL), (3, 0)');
        DB::statement('INSERT INTO mempools VALUES (2, NULL), (3, 0)');
        $service = new DeviceMetricsService();
        $batch = $service->getMetricsForDevices([2, 3]);
        foreach ([2 => null, 3 => 0.0] as $id => $expected) {
            $this->assertSame($expected, $batch[$id]['cpu']);
            $this->assertSame($expected, $batch[$id]['mem']);
            $this->assertSame($batch[$id], $service->getDeviceMetrics($id));
        }
    }

    public function test_missing_stats_preserves_cpu_and_memory(): void
    {
        $metrics = new DeviceMetricsService();
        $this->assertSame([], $metrics->getMetricsForDevices([]));
        $this->assertSame([
            'cpu' => 30.0, 'mem' => 50.0, 'latency_ms' => null, 'packet_loss_pct' => null,
        ], $metrics->getDeviceMetrics(1));
    }

    public function test_ping_values_are_batched_fresh_and_nullable(): void
    {
        DB::statement('CREATE TABLE device_stats (device_id INTEGER, ping_last_timestamp TEXT, ping_rtt_last REAL, ping_loss_last REAL)');
        foreach ([
            [1, 5, 0.125, 0],
            [2, 20, 31, 100],
            [3, 1000, 13, 0],
            [4, 10, null, 25],
            [5, 30, -1, 110],
            [6, -600, 15, 10],
            [7, 3, 0, 1.25],
        ] as [$id, $age, $rtt, $loss]) {
            DB::table('device_stats')->insert([
                'device_id' => $id,
                'ping_last_timestamp' => CarbonImmutable::now()->subSeconds($age),
                'ping_rtt_last' => $rtt,
                'ping_loss_last' => $loss,
            ]);
        }
        $nodes = [];
        foreach ([1, 2, 3, 4, 5, 6, 7, 8, null, 1] as $key => $device) {
            $nodes[] = (object) ['id' => $key + 1, 'device_id' => $device];
        }
        $service = new DeviceDataService($this->createStub(PortUtilService::class), new DeviceMetricsService());
        DB::enableQueryLog();
        $result = $service->getNodeMetricsBatch($nodes);
        $this->assertCount(3, DB::getQueryLog());
        $this->assertSame($result[1], $result[10]);
        $this->assertSame(0.125, $result[1]['latency_ms']);
        $this->assertSame(0.0, $result[1]['packet_loss_pct']);
        $this->assertNull($result[2]['latency_ms']);
        $this->assertSame(100.0, $result[2]['packet_loss_pct']);
        $this->assertNull($result[4]['latency_ms']);
        $this->assertSame(25.0, $result[4]['packet_loss_pct']);
        $this->assertSame(0.0, $result[7]['latency_ms']);
        $this->assertSame(1.25, $result[7]['packet_loss_pct']);
        foreach ([3, 5, 6, 8, 9] as $id) {
            $this->assertSame(DeviceMetricsService::EMPTY_METRICS, $result[$id]);
        }
    }

    public function test_custom_oids_are_scoped_to_each_node_and_loaded_in_one_query(): void
    {
        $pdo = DB::connection()->getPdo();
        $clock = static fn (?string $timestamp = null) => $timestamp === null ? time() : strtotime($timestamp);
        if ($pdo instanceof \PDO\Sqlite) {
            $pdo->createFunction('UNIX_TIMESTAMP', $clock);
        } else {
            $pdo->sqliteCreateFunction('UNIX_TIMESTAMP', $clock);
        }
        DB::statement('CREATE TABLE customoids (customoid_id INTEGER, device_id INTEGER,
            customoid_passed INTEGER, customoid_deleted INTEGER, customoid_current REAL, lastupdate TEXT,
            customoid_descr TEXT, customoid_unit TEXT, customoid_datatype TEXT)');
        $nodes = [];
        foreach ([
            // OID id, device, value, age, passed, deleted
            [1, 1, 1250, 10, 1, 0],
            [2, 1, 0, 5, 1, 0],
            [3, 2, 15, 4, 1, 0],
            [4, 1, 15, 1200, 1, 0],
            [5, 1, 15, -120, 1, 0],
            [6, 1, 15, 10, 0, 0],
            [7, 1, 15, 10, 1, 1],
            [8, 1, null, 10, 1, 0],
            [9, 1, 1e308, 10, 1, 0],
        ] as [$id, $device, $value, $age, $passed, $deleted]) {
            DB::table('customoids')->insert([
                'customoid_id' => $id, 'device_id' => $device, 'customoid_current' => $value,
                'lastupdate' => CarbonImmutable::now()->subSeconds($age),
                'customoid_passed' => $passed, 'customoid_deleted' => $deleted,
            ]);
            $nodes[] = (object) ['id' => $id, 'device_id' => 1, 'meta' => [
                'custom_oid' => ['id' => $id, 'label' => 'Power', 'unit' => 'W', 'scale' => $id === 9 ? 10 : 0.001],
            ]];
        }
        $nodes[] = (object) ['id' => 10, 'device_id' => 1, 'meta' => ['custom_oid' => ['id' => 1, 'label' => 'Raw']]];
        $nodes[] = (object) ['id' => 11, 'device_id' => 1, 'meta' => ['custom_oid' => ['id' => 99, 'label' => 'Gone']]];
        $nodes[] = (object) ['id' => 12, 'device_id' => 1, 'meta' => ['custom_oid' => 'invalid']];

        $choices = (new CustomOidMetrics())->choices(1);
        $this->assertSame([1, 2, 4, 5, 8, 9], array_column($choices, 'id'));
        $service = new DeviceDataService($this->createStub(PortUtilService::class), new DeviceMetricsService());
        DB::enableQueryLog();
        $result = $service->getNodeMetricsBatch($nodes);
        $oidQueries = array_filter(DB::getQueryLog(), fn ($query) => str_contains($query['query'], 'customoids'));
        $this->assertCount(1, $oidQueries);
        $this->assertSame(['label' => 'Power', 'unit' => 'W', 'value' => 1.25], $result[1]['custom_oid']);
        $this->assertSame(0.0, $result[2]['custom_oid']['value']);
        $this->assertSame(1250.0, $result[10]['custom_oid']['value']);
        foreach ([3, 4, 5, 6, 7, 8, 9, 11, 12] as $id) {
            $this->assertArrayNotHasKey('custom_oid', $result[$id]);
            $this->assertSame(30.0, $result[$id]['cpu']);
        }
    }

    public function test_missing_custom_oid_schema_preserves_device_metrics(): void
    {
        $node = (object) ['id' => 1, 'device_id' => 1, 'meta' => ['custom_oid' => ['id' => 7, 'label' => 'Fan']]];
        $service = new DeviceDataService($this->createStub(PortUtilService::class), new DeviceMetricsService());
        $this->assertSame([], (new CustomOidMetrics())->choices(1));
        $this->assertSame((new DeviceMetricsService())->getDeviceMetrics(1), $service->getNodeMetricsBatch([$node])[1]);
    }
}
