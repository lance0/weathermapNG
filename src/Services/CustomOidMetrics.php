<?php

namespace LibreNMS\Plugins\WeathermapNG\Services;

use Illuminate\Database\Query\Builder;
use Illuminate\Database\QueryException;
use Illuminate\Support\Facades\DB;

final class CustomOidMetrics
{
    private static function active(): Builder
    {
        return DB::table('customoids')->where('customoid_passed', 1)->where('customoid_deleted', 0);
    }

    /** Picker metadata only. A saved selection can outlive a device or a reading. */
    public function choices(int $deviceId): array
    {
        try {
            return self::active()->where('device_id', $deviceId)
                ->orderBy('customoid_descr')->orderBy('customoid_id')
                ->get(['customoid_id as id', 'customoid_descr as label', 'customoid_unit as unit', 'customoid_datatype as type'])
                ->all();
        } catch (QueryException) {
            return [];
        }
    }

    /** One optional lookup per map. Each node has its own display scale and label. */
    public static function forNodes(array $nodes): array
    {
        $maxAge = (int) config('weathermapng.custom_oid_max_age', 900);
        if ($maxAge <= 0) {
            return [];
        }

        $mappings = [];
        foreach ($nodes as $node) {
            $mapping = NodeMetaNormalizer::customOid($node->meta['custom_oid'] ?? null);
            if ($mapping && !empty($node->device_id)) {
                $mappings[$node->id] = $mapping + ['device' => (int) $node->device_id];
            }
        }
        if (!$mappings) {
            return [];
        }

        try {
            $rows = self::active()
                ->whereIn('customoid_id', array_unique(array_column($mappings, 'id')))
                ->whereIn('device_id', array_unique(array_column($mappings, 'device')))
                // LibreNMS stores lastupdate as TIMESTAMP. Use the database clock
                // for both bounds even when PHP and SQL have different time zones.
                ->whereRaw('UNIX_TIMESTAMP(lastupdate) BETWEEN UNIX_TIMESTAMP() - ? AND UNIX_TIMESTAMP()', [$maxAge])
                ->get(['customoid_id', 'device_id', 'customoid_current'])
                ->keyBy('customoid_id');
        } catch (QueryException) {
            // Older LibreNMS schemas may lack these columns. Keep other metrics live.
            return [];
        }

        $result = [];
        foreach ($mappings as $nodeId => $mapping) {
            $row = $rows->get($mapping['id']);
            if (!$row || (int) $row->device_id !== $mapping['device'] || !is_numeric($row->customoid_current)) {
                continue;
            }
            $value = (float) $row->customoid_current * $mapping['scale'];
            if (is_finite($value)) {
                $result[$nodeId] = ['label' => $mapping['label'], 'unit' => $mapping['unit'], 'value' => $value];
            }
        }

        return $result;
    }
}
