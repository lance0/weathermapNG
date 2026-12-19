<?php

namespace LibreNMS\Plugins\WeathermapNG\Services;

use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class DeviceMetricsService
{
    public const EMPTY_METRICS = ['cpu' => null, 'mem' => null, 'latency_ms' => null, 'packet_loss_pct' => null];

    public function getCpuUsage(int $deviceId): ?float
    {
        try {
            $cpu = DB::table('processors')
                ->where('device_id', $deviceId)
                ->avg('processor_usage');

            return $cpu !== null ? round((float) $cpu, 2) : null;
        } catch (\Exception $e) {
            Log::debug("Failed to fetch CPU for device {$deviceId}: " . $e->getMessage());
            return null;
        }
    }

    public function getMemoryUsage(int $deviceId): ?float
    {
        try {
            $mem = DB::table('mempools')
                ->where('device_id', $deviceId)
                ->avg('mempool_perc');

            return $mem !== null ? round((float) $mem, 2) : null;
        } catch (\Exception $e) {
            Log::debug("Failed to fetch memory for device {$deviceId}: " . $e->getMessage());
            return null;
        }
    }

    public function getDeviceMetrics(int $deviceId): array
    {
        return $this->getMetricsForDevices([$deviceId])[$deviceId] ?? self::EMPTY_METRICS;
    }

    /**
     * LibreNMS records poller-to-device ICMP samples in device_stats.
     * Older schemas may lack this table. CPU and memory remain independent.
     */
    private function pingMetrics(array $ids): array
    {
        $now = CarbonImmutable::now();
        $maxAge = (int) config('weathermapng.ping_max_age', 900);
        if ($maxAge <= 0) {
            return [];
        }

        try {
            $rows = DB::table('device_stats')
                ->whereIn('device_id', $ids)
                ->whereBetween('ping_last_timestamp', [$now->subSeconds($maxAge), $now])
                ->get(['device_id', 'ping_rtt_last', 'ping_loss_last']);
        } catch (\Illuminate\Database\QueryException $e) {
            Log::debug('LibreNMS device ping statistics unavailable', ['code' => $e->getCode()]);
            return [];
        }

        $result = [];
        foreach ($rows as $row) {
            $loss = $row->ping_loss_last;
            $rtt = $row->ping_rtt_last;
            // DeviceStats retains the previous RTT when no reply arrives.
            $result[(int) $row->device_id] = [
                'packet_loss_pct' => is_numeric($loss) && $loss >= 0 && $loss <= 100 ? (float) $loss : null,
                'latency_ms' => is_numeric($rtt) && is_finite((float) $rtt) && $rtt >= 0 && (float) $loss !== 100.0
                    ? (float) $rtt : null,
            ];
        }
        return $result;
    }

    /**
     * At most three queries regardless of how many nodes share a device.
     *
     * @return array<int, array{cpu: ?float, mem: ?float, latency_ms: ?float, packet_loss_pct: ?float}>
     */
    public function getMetricsForDevices(array $deviceIds): array
    {
        $ids = array_values(array_unique(array_filter(
            $deviceIds,
            fn ($id) => $id !== null && $id !== 0
        )));

        if (empty($ids)) {
            return [];
        }

        $cpuMap = [];
        try {
            $rows = DB::table('processors')
                ->whereIn('device_id', $ids)
                ->selectRaw('device_id, AVG(processor_usage) as cpu')
                ->groupBy('device_id')
                ->get();
            foreach ($rows as $row) {
                $cpuMap[(int) $row->device_id] = $row->cpu === null ? null : round((float) $row->cpu, 2);
            }
        } catch (\Exception $e) {
            Log::debug('Failed to batch fetch CPU for devices: ' . $e->getMessage());
        }

        $memMap = [];
        try {
            $rows = DB::table('mempools')
                ->whereIn('device_id', $ids)
                ->selectRaw('device_id, AVG(mempool_perc) as mem')
                ->groupBy('device_id')
                ->get();
            foreach ($rows as $row) {
                $memMap[(int) $row->device_id] = $row->mem === null ? null : round((float) $row->mem, 2);
            }
        } catch (\Exception $e) {
            Log::debug('Failed to batch fetch memory for devices: ' . $e->getMessage());
        }

        $result = [];
        $ping = $this->pingMetrics($ids);
        foreach ($ids as $id) {
            $result[$id] = [
                'cpu' => $cpuMap[$id] ?? null,
                'mem' => $memMap[$id] ?? null,
                'latency_ms' => $ping[$id]['latency_ms'] ?? null,
                'packet_loss_pct' => $ping[$id]['packet_loss_pct'] ?? null,
            ];
        }

        return $result;
    }
}
