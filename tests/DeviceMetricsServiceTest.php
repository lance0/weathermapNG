<?php

namespace LibreNMS\Plugins\WeathermapNG\Tests;

use Carbon\CarbonImmutable;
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
}
