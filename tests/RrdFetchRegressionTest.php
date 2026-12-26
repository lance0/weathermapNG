<?php

namespace LibreNMS\Plugins\WeathermapNG\Tests;

use LibreNMS\Plugins\WeathermapNG\RRD\RRDTool;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;

/** Exercise the actual fetch process boundary without requiring a live poller. */
final class RrdFetchRegressionTest extends TestCase
{
    private string $dir;
    private string $file;
    private RRDTool $tool;

    protected function setUp(): void
    {
        $this->dir = sys_get_temp_dir() . '/wmng-fetch-' . bin2hex(random_bytes(8));
        mkdir($this->dir, 0700);
        $this->file = $this->dir . '/port-id42.rrd';
        $binary = $this->dir . '/rrdtool';
        file_put_contents($binary, <<<'SH'
            #!/bin/sh
            set -eu
            [ "$1" = fetch ] && [ "$3" = AVERAGE ] || exit 1
            printf '%s\n' "$@" > "$2.args"
            cat "$2"
            SH);
        chmod($binary, 0700);
        $this->tool = new RRDTool();
        (new \ReflectionProperty($this->tool, 'rrdtoolPath'))->setValue($this->tool, $binary);
    }

    protected function tearDown(): void
    {
        foreach (glob($this->dir . '/*') as $file) {
            unlink($file);
        }
        rmdir($this->dir);
    }

    public static function periods(): array
    {
        return [
            'seconds' => ['90s', 90],
            'five minutes' => ['5m', 300],
            'half hour' => ['30m', 1800],
            'hour' => ['1h', 3600],
            'day' => ['1d', 86400],
            'week' => ['1w', 604800],
            'latest counters' => [null, 300],
        ];
    }

    #[DataProvider('periods')]
    public function test_fetch_requests_the_expected_lookback(?string $period, int $seconds): void
    {
        file_put_contents($this->file, "INOCTETS OUTOCTETS\n1700000000: 12 34\n");
        $before = time();
        if ($period === null) {
            $this->tool->getLastValues($this->file);
        } else {
            $this->tool->fetch($this->file, 'traffic_in', $period);
        }
        $after = time();
        $args = file($this->file . '.args', FILE_IGNORE_NEW_LINES);
        $this->assertContains('-s', $args);
        $this->assertContains('-e', $args);
        $start = (int) $args[array_search('-s', $args, true) + 1];
        $end = (int) $args[array_search('-e', $args, true) + 1];
        $this->assertGreaterThanOrEqual($before, $end);
        $this->assertLessThanOrEqual($after, $end);
        $this->assertSame($seconds, $end - $start);
    }

    public function test_invalid_lookbacks_do_not_start_a_fetch(): void
    {
        file_put_contents($this->file, "INOCTETS OUTOCTETS\n1700000000: 12 34\n");
        foreach (['0m', '-5m', '1x', '9999999999999999999999d'] as $period) {
            $this->assertSame([], $this->tool->fetch($this->file, 'traffic_in', $period));
        }
        $this->assertFileDoesNotExist($this->file . '.args');
    }

    public function test_error_counters_do_not_hide_the_outbound_column(): void
    {
        file_put_contents($this->file, "INOCTETS OUTOCTETS INERRORS OUTERRORS\n1700000000: 12 34 1 2\n");
        $this->assertSame([['timestamp' => 1700000000, 'value' => 34.0]],
            $this->tool->fetch($this->file, 'traffic_out'));
    }

    public function test_latest_values_keep_error_counters_and_ignore_diagnostics(): void
    {
        file_put_contents($this->file, "ERROR: diagnostic\nINOCTETS OUTOCTETS INERRORS OUTERRORS\n1700000000: 12 34 1 2\n");
        $this->assertEquals([
            'traffic_in' => 12.0, 'traffic_out' => 34.0, 'errors_in' => 1.0, 'errors_out' => 2.0,
        ], $this->tool->getLastValues($this->file));
    }

    public function test_unknown_tail_does_not_erase_the_last_sample(): void
    {
        file_put_contents($this->file, "INOCTETS OUTOCTETS\n1700000000: 1 2\n1700000300: 0 42\n1700000600: -nan NaN\n");
        $this->assertSame(['traffic_in' => 0.0, 'traffic_out' => 42.0], $this->tool->getLastValues($this->file));
    }

    public function test_unknown_inbound_does_not_discard_real_outbound_traffic(): void
    {
        file_put_contents($this->file, "INOCTETS OUTOCTETS\n1700000000: 10 20\n1700000300: nan 35\n");
        $this->assertSame(35.0, $this->tool->getLastValues($this->file)['traffic_out'] ?? null);
    }

    public function test_entirely_unknown_samples_do_not_invent_zero_traffic(): void
    {
        file_put_contents($this->file, "INOCTETS OUTOCTETS\n1700000000: U -nan\n");
        $this->assertSame([], $this->tool->getLastValues($this->file));
    }

    public function test_latest_numeric_sample_is_tracked_per_counter(): void
    {
        file_put_contents($this->file, <<<'RRD'
            INOCTETS OUTOCTETS INERRORS OUTERRORS
            1700000000: 10 20 1 U
            1700000060: NaN 3.5e+01 U U
            1700000120: 0 U 2 -nan
            1700000180: U -nan 3 U
            RRD);
        $this->assertSame([
            'traffic_in' => 0.0, 'traffic_out' => 35.0, 'errors_in' => 3.0,
        ], $this->tool->getLastValues($this->file));
    }
}
