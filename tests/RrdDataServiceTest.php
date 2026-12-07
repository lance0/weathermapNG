<?php

namespace LibreNMS\Plugins\WeathermapNG\Tests;

use LibreNMS\Plugins\WeathermapNG\RRD\RRDTool;
use LibreNMS\Plugins\WeathermapNG\Services\RrdDataService;
use PHPUnit\Framework\TestCase;

/**
 * LibreNMS port RRDs store INOCTETS/OUTOCTETS in octets per second. Every
 * LibreNMS port graph applies `,8,*` to display bits; weathermap reads the
 * same RRD and must convert at this boundary, or every rate and utilization
 * percentage is 8x low (GitHub issue #87).
 */
class RrdDataServiceTest extends TestCase
{
    private function fetchTraffic(array $values): array
    {
        $tool = $this->createMock(RRDTool::class);
        $tool->method('getLastValues')->willReturn($values);
        $service = new RrdDataService($tool, '/tmp/rrd');

        $method = new \ReflectionMethod($service, 'fetchTrafficFromRrd');

        return $method->invoke($service, '/tmp/port-1.rrd');
    }

    public function test_octet_counters_are_converted_to_bits(): void
    {
        $traffic = $this->fetchTraffic([
            'traffic_in' => 62500000,  // 62.5 MB/s
            'traffic_out' => 1250000,
        ]);

        $this->assertSame(500000000, $traffic['in'], '62.5 MB/s is 500 Mb/s');
        $this->assertSame(10000000, $traffic['out']);
    }

    public function test_float_octet_values_round_to_whole_bits(): void
    {
        $traffic = $this->fetchTraffic([
            'traffic_in' => 1.5,
            'traffic_out' => '0.1',
        ]);

        $this->assertSame(12, $traffic['in']);
        $this->assertSame(1, $traffic['out']);
    }

    public function test_missing_counters_report_zero(): void
    {
        $traffic = $this->fetchTraffic([]);

        $this->assertSame(['in' => 0, 'out' => 0], $traffic);
    }
}
