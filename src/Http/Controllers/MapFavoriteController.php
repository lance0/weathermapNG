<?php

namespace LibreNMS\Plugins\WeathermapNG\Http\Controllers;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use LibreNMS\Plugins\WeathermapNG\Models\Map;
use LibreNMS\Plugins\WeathermapNG\Support\MapStorage;
use Throwable;

/**
 * Per-user map favorites.
 *
 * Unlike the map content mutations, this endpoint is NOT admin-gated: every
 * authenticated user manages only their own rows. It stays inside the route
 * group's `auth` middleware so unauthenticated requests never reach it.
 */
class MapFavoriteController extends Controller
{
    public function toggle(Map $map): JsonResponse
    {
        $userId = auth()->id();

        if (!$userId) {
            return response()->json([
                'success' => false,
                'message' => 'Authentication required',
            ], 401);
        }

        $userId = (int) $userId;
        $mapId = (int) $map->getKey();

        // Installs upgraded without re-running database/setup.php still render
        // the index; say what to do instead of a generic 500 on every click.
        if (!MapStorage::hasTable('wmng_map_favorites')) {
            return response()->json([
                'success' => false,
                'message' => 'Favorites are unavailable until the plugin database tables are upgraded. Run database/setup.php from the plugin directory.',
            ], 503);
        }

        $table = MapStorage::table('wmng_map_favorites');
        try {
            $favorited = DB::transaction(function () use ($userId, $mapId, $table) {
                $now = now();
                // The unique (user_id, map_id) key turns a concurrent
                // double-click into a no-op insert instead of a duplicate or
                // a 500; only the request that actually inserted reports the
                // map as favorited.
                $inserted = DB::table($table)->insertOrIgnore([
                    'user_id' => $userId,
                    'map_id' => $mapId,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);

                if ($inserted > 0) {
                    return true;
                }

                DB::table($table)
                    ->where('user_id', $userId)
                    ->where('map_id', $mapId)
                    ->delete();

                return false;
            });

            return response()->json([
                'success' => true,
                'favorited' => $favorited,
                'count' => DB::table($table)->where('map_id', $mapId)->count(),
            ]);
        } catch (Throwable $e) {
            // Never leak SQL or connection details to the browser.
            Log::error('WeathermapNG: favorite toggle failed', [
                'map_id' => $mapId,
                'user_id' => $userId,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Could not update favorite',
            ], 500);
        }
    }
}
