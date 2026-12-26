<?php

namespace LibreNMS\Plugins\WeathermapNG\Http\Controllers;

use App\Http\Controllers\Controller;
use Exception;
use Illuminate\Http\RedirectResponse;
use Illuminate\Support\Facades\DB;
use Illuminate\View\View;
use LibreNMS\Plugins\WeathermapNG\Services\TopologyPreview;
use LibreNMS\Plugins\WeathermapNG\Support\MapStorage;

class PageController extends Controller
{
    /**
     * Display main plugin page
     */
    public function index(): View|RedirectResponse
    {
        // Check if database tables exist, redirect to installer if not
        if (!$this->isInstalled()) {
            return redirect()->route('weathermapng.install');
        }

        return view('WeathermapNG::index', TopologyPreview::loadMaps(
            auth()->id() === null ? null : (int) auth()->id()
        ));
    }

    /**
     * Display editor page
     */
    public function editor($mapId = null): View
    {
        $map = null;
        if ($mapId) {
            $map = DB::table(MapStorage::table('wmng_maps'))->find($mapId);
        }

        return view('WeathermapNG::editor', [
            'title' => $map ? 'Edit Map: ' . $map->name : 'Create New Map',
            'map' => $map,
            'mapId' => $mapId,
        ]);
    }

    /**
     * Display view page - redirects to embed for live visualization
     */
    public function view($mapId)
    {
        $map = DB::table(MapStorage::table('wmng_maps'))->find($mapId);

        if (!$map) {
            abort(404, 'Map not found');
        }

        return redirect()->route('weathermapng.embed', ['map' => $mapId]);
    }

    /**
     * Check if plugin is installed (database tables exist)
     */
    private function isInstalled(): bool
    {
        try {
            $ready = MapStorage::hasTable('wmng_maps')
                && MapStorage::hasTable('wmng_nodes')
                && MapStorage::hasTable('wmng_links');
            if ($ready || MapStorage::database() === null) {
                return $ready;
            }
        } catch (Exception $e) {
            // An interrupted move or a connection failure is not a new install.
        }
        abort(503, 'Map storage unavailable. Ask an administrator to run ./lnms weathermapng:storage.');
    }
}
