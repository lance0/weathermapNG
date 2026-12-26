<?php

namespace LibreNMS\Plugins\WeathermapNG\Services;

use LibreNMS\Plugins\WeathermapNG\RRD\RRDTool;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;

class RrdDataService
{
    private const DEVICE_COLUMNS = ['device_id', 'hostname', 'sysName'];

    private RRDTool $rrdTool;
    private array $portInfoCache = [];
    private array $deviceInfoCache = [];
    private ?string $rrdBase;

    public function __construct(RRDTool $rrdTool, ?string $rrdBase = null)
    {
        $this->rrdTool = $rrdTool;
        // Overridable via constructor injection (used by tests); defaults to the
        // configured LibreNMS RRD root when not provided.
        $this->rrdBase = $rrdBase ?? (string) config('weathermapng.rrd_base', '/opt/librenms/rrd');
    }

    private function rowToArray(?object $row): ?array
    {
        if ($row === null) {
            return null;
        }

        return $row instanceof Model ? $row->toArray() : (array) $row;
    }

    public function preloadPortInfo(array $portIds): void
    {
        $ids = array_values(array_unique(array_filter($portIds, fn ($id) => $id > 0)));
        if (empty($ids)) {
            return;
        }

        try {
            $rows = class_exists('\\App\\Models\\Port')
                ? \App\Models\Port::whereIn('port_id', $ids)
                    ->get(['device_id', 'ifIndex', 'ifName', 'port_id'])->keyBy('port_id')
                : DB::table('ports')->whereIn('port_id', $ids)
                    ->get(['device_id', 'ifIndex', 'ifName', 'port_id'])->keyBy('port_id');

            foreach ($ids as $id) {
                $this->portInfoCache[$id] = $this->rowToArray($rows->get($id));
            }
        } catch (\Exception $e) {
            Log::debug('Failed to preload port info: ' . $e->getMessage());
        }
    }

    public function preloadDeviceInfo(array $deviceIds): void
    {
        $ids = array_values(array_unique(array_filter($deviceIds, fn ($id) => $id > 0)));
        if (empty($ids)) {
            return;
        }

        try {
            $rows = class_exists('\\App\\Models\\Device')
                ? \App\Models\Device::whereIn('device_id', $ids)
                    ->get(self::DEVICE_COLUMNS)->keyBy('device_id')
                : DB::table('devices')->whereIn('device_id', $ids)
                    ->get(self::DEVICE_COLUMNS)->keyBy('device_id');

            foreach ($ids as $id) {
                $this->deviceInfoCache[$id] = $this->rowToArray($rows->get($id));
            }
        } catch (\Exception $e) {
            Log::debug('Failed to preload device info: ' . $e->getMessage());
        }
    }

    public function getPortTraffic(int $portId): ?array
    {
        $port = $this->getPortInfo($portId);
        if (!$port) {
            return null;
        }

        $rrdPath = $this->resolvePortRrdPath($port);
        if (!$rrdPath || !file_exists($rrdPath)) {
            return null;
        }

        return $this->fetchTrafficFromRrd($rrdPath);
    }

    /**
     * Whether the RRD file backing a port exists on disk. Reuses the exact
     * path resolution used by getPortTraffic() so integrity checks agree with
     * live traffic reads. Returns false when the port is unknown, the device
     * is unresolvable, or no matching .rrd file is present.
     */
    public function hasRrdFile(int $portId): bool
    {
        $port = $this->getPortInfo($portId);
        if (!$port) {
            return false;
        }

        return $this->resolvePortRrdPath($port) !== null;
    }

    private function getPortInfo(int $portId): ?array
    {
        if (array_key_exists($portId, $this->portInfoCache)) {
            return $this->portInfoCache[$portId];
        }

        try {
            $query = class_exists('\\App\\Models\\Port')
                ? \App\Models\Port::select('device_id', 'ifIndex', 'ifName', 'port_id')
                    ->where('port_id', $portId)->first()
                : DB::table('ports')->select('device_id', 'ifIndex', 'ifName', 'port_id')
                    ->where('port_id', $portId)->first();

            return $this->portInfoCache[$portId] = $this->rowToArray($query);
        } catch (\Exception $e) {
            Log::debug("Failed to get port info for port {$portId}: " . $e->getMessage());
            return null;
        }
    }

    private function resolvePortRrdPath(array $port): ?string
    {
        $config = $this->rrdBase;
        $device = $this->getDeviceInfo($port['device_id']);

        if (!$device) {
            return null;
        }

        $hostname = $device['hostname'] ?? $device['sysName'] ?? '';
        if (!$hostname) {
            return null;
        }

        $ifIndex = $port['ifIndex'] ?? '';
        $ifName = $port['ifName'] ?? '';

        // Sanitize ifName for filesystem (LibreNMS replaces / : and spaces with -)
        $sanitizedIfName = preg_replace('/[\/\s:]+/', '-', $ifName);

        // Try different RRD path patterns in order of likelihood
        // LibreNMS standard is: port-{ifName_sanitized}.rrd
        $patterns = [
            "{$config}/{$hostname}/port-{$sanitizedIfName}.rrd",  // LibreNMS standard
            "{$config}/{$hostname}/port-id{$port['port_id']}.rrd", // Fallback by port_id
            "{$config}/{$hostname}/port-{$ifIndex}.rrd",           // Legacy by ifIndex
            "{$config}/{$hostname}/port_{$ifIndex}.rrd",           // Alt legacy format
        ];

        foreach ($patterns as $pattern) {
            if (file_exists($pattern)) {
                return $pattern;
            }
        }

        Log::debug("WeathermapNG: No RRD file found for port {$port['port_id']} ({$ifName}), tried: " . implode(', ', $patterns));
        return null;
    }

    private function getDeviceInfo(int $deviceId): ?array
    {
        if (array_key_exists($deviceId, $this->deviceInfoCache)) {
            return $this->deviceInfoCache[$deviceId];
        }

        try {
            $device = class_exists('\\App\\Models\\Device')
                ? \App\Models\Device::select(self::DEVICE_COLUMNS)
                    ->where('device_id', $deviceId)->first()
                : DB::table('devices')->select(self::DEVICE_COLUMNS)
                    ->where('device_id', $deviceId)->first();

            return $this->deviceInfoCache[$deviceId] = $this->rowToArray($device);
        } catch (\Exception $e) {
            Log::debug("Failed to get device info for device {$deviceId}: " . $e->getMessage());
            return null;
        }
    }

    private function fetchTrafficFromRrd(string $rrdPath): array
    {
        try {
            $values = $this->rrdTool->getLastValues($rrdPath);

            // LibreNMS port RRDs store INOCTETS/OUTOCTETS (octets per second,
            // DERIVE). Every LibreNMS port graph converts with `,8,*` before
            // labelling bps; weathermap must do the same or every link/node
            // rate (and utilization percentage) is 8x low.
            return [
                'in' => (int) round(((float) ($values['traffic_in'] ?? 0)) * 8),
                'out' => (int) round(((float) ($values['traffic_out'] ?? 0)) * 8),
            ];
        } catch (\Exception $e) {
            Log::error("Failed to fetch traffic from RRD {$rrdPath}: " . $e->getMessage());
            return ['in' => 0, 'out' => 0];
        }
    }
}
