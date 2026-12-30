<?php

use Illuminate\Support\Facades\Route;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\RenderController;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\MapController;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\MapFavoriteController;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\MapLinkController;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\MapNodeController;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\MapTemplateController;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\MapVersionController;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\HealthController;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\InstallController;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\LookupController;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\PageController;
use LibreNMS\Plugins\WeathermapNG\Http\Controllers\SavedViewController;

Route::middleware(['web', 'auth'])->group(function () {
    Route::get('plugin/WeathermapNG/install', [InstallController::class, 'index'])->name('weathermapng.install');
    Route::post('plugin/WeathermapNG/install', [InstallController::class, 'install'])->name('weathermapng.install.run');

    Route::get('plugin/WeathermapNG', [PageController::class, 'index'])->name('weathermapng.index');
    Route::get('plugin/WeathermapNG/editor/{map?}', [PageController::class, 'editor'])->name('weathermapng.editor');
    Route::get('plugin/WeathermapNG/view/{map}', [PageController::class, 'view'])->name('weathermapng.view');

    Route::get('plugin/WeathermapNG/api/maps/{map}/export', [RenderController::class, 'export'])->name('weathermapng.export');
    Route::post('plugin/WeathermapNG/api/import', [RenderController::class, 'import'])->name('weathermapng.import');

    Route::get('plugin/WeathermapNG/api/devices', [LookupController::class, 'devices'])->name('weathermapng.devices');
    Route::get('plugin/WeathermapNG/api/device/{id}/ports', [LookupController::class, 'ports'])->name('weathermapng.device.ports');
    Route::get('plugin/WeathermapNG/api/device/{id}/custom-oids', [LookupController::class, 'customOids'])->name('weathermapng.device.custom-oids');

    Route::post('plugin/WeathermapNG/map', [MapController::class, 'create'])->name('weathermapng.map.create');
    Route::put('plugin/WeathermapNG/map/{map}', [MapController::class, 'update'])->name('weathermapng.map.update');
    Route::delete('plugin/WeathermapNG/map/{map}', [MapController::class, 'destroy'])->name('weathermapng.map.destroy');
    Route::post('plugin/WeathermapNG/map/{map}/nodes', [MapNodeController::class, 'store'])->name('weathermapng.nodes.store');
    Route::post('plugin/WeathermapNG/map/{map}/links', [MapLinkController::class, 'store'])->name('weathermapng.links.store');
    Route::post('plugin/WeathermapNG/api/maps/{map}/save', [MapController::class, 'save'])->name('weathermapng.map.save');
    Route::post('plugin/WeathermapNG/map/{map}/autodiscover', [MapController::class, 'autoDiscover'])->name('weathermapng.map.autodiscover');
    Route::patch('plugin/WeathermapNG/map/{map}/node/{node}', [MapNodeController::class, 'update'])->name('weathermapng.node.update');
    Route::patch('plugin/WeathermapNG/map/{map}/link/{link}', [MapLinkController::class, 'update'])->name('weathermapng.link.update');
    Route::post('plugin/WeathermapNG/map/{map}/node', [MapNodeController::class, 'create'])->name('weathermapng.node.create');
    Route::delete('plugin/WeathermapNG/map/{map}/node/{node}', [MapNodeController::class, 'delete'])->name('weathermapng.node.delete');
    Route::delete('plugin/WeathermapNG/map/{map}/link/{link}', [MapLinkController::class, 'delete'])->name('weathermapng.link.delete');
    Route::post('plugin/WeathermapNG/map/{map}/link', [MapLinkController::class, 'create'])->name('weathermapng.link.create');

    // Personal settings: any authenticated user, no admin gate.
    Route::post('plugin/WeathermapNG/map/{map}/favorite', [MapFavoriteController::class, 'toggle'])->name('weathermapng.map.favorite');
    Route::get('plugin/WeathermapNG/api/views', [SavedViewController::class, 'index'])->name('weathermapng.views.index');
    Route::post('plugin/WeathermapNG/api/views', [SavedViewController::class, 'store'])->name('weathermapng.views.store');
    Route::delete('plugin/WeathermapNG/api/views/{id}', [SavedViewController::class, 'destroy'])
        ->where('id', '[0-9a-f]{16}')->name('weathermapng.views.destroy');

    // Map versioning
    Route::get('plugin/WeathermapNG/api/maps/{map}/versions', [MapVersionController::class, 'index'])->name('weathermapng.versions.index');
    Route::post('plugin/WeathermapNG/api/maps/{map}/versions', [MapVersionController::class, 'store'])->name('weathermapng.versions.store');
    Route::get('plugin/WeathermapNG/api/versions/{versionId}', [MapVersionController::class, 'show'])->name('weathermapng.versions.show');
    Route::post('plugin/WeathermapNG/api/versions/{versionId}/restore', [MapVersionController::class, 'restore'])->name('weathermapng.versions.restore');
    Route::get('plugin/WeathermapNG/api/versions/{versionId}/compare/{compareId}', [MapVersionController::class, 'compare'])->name('weathermapng.versions.compare');
    Route::delete('plugin/WeathermapNG/api/versions/{versionId}', [MapVersionController::class, 'destroy'])->name('weathermapng.versions.destroy');
    Route::get('plugin/WeathermapNG/api/maps/{map}/versions/export', [MapVersionController::class, 'export'])->name('weathermapng.versions.export');

    Route::get('plugin/WeathermapNG/templates', [MapTemplateController::class, 'index'])->name('weathermapng.templates.index');
    Route::get('plugin/WeathermapNG/templates/{id}', [MapTemplateController::class, 'show'])->name('weathermapng.templates.show');
    Route::post('plugin/WeathermapNG/templates', [MapTemplateController::class, 'store'])->name('weathermapng.templates.store');
    Route::put('plugin/WeathermapNG/templates/{id}', [MapTemplateController::class, 'update'])->name('weathermapng.templates.update');
    Route::delete('plugin/WeathermapNG/templates/{id}', [MapTemplateController::class, 'destroy'])->name('weathermapng.templates.destroy');
    Route::post('plugin/WeathermapNG/templates/{id}/create-map', [MapTemplateController::class, 'createFromTemplate'])->name('weathermapng.templates.create-map');

    Route::get('plugin/WeathermapNG/health/detailed', [HealthController::class, 'detailed'])->name('weathermapng.health.detailed');
    Route::get('plugin/WeathermapNG/health/stats', [HealthController::class, 'stats'])->name('weathermapng.health.stats');
    Route::get('plugin/WeathermapNG/metrics', [HealthController::class, 'metrics'])->name('weathermapng.metrics');
    Route::get('plugin/WeathermapNG/diagnostics', [HealthController::class, 'diagnostics'])->name('weathermapng.diagnostics');
});

// Register each read URL once. The middleware chooses token auth or the
// full LibreNMS web/auth stack, including session-user checks and bindings.
Route::middleware(\LibreNMS\Plugins\WeathermapNG\Http\Middleware\EmbedTokenAuth::class)->group(function () {
    Route::get('plugin/WeathermapNG/embed/{map}', [RenderController::class, 'embed'])->name('weathermapng.embed');
    Route::get('plugin/WeathermapNG/api/maps/{map}/json', [RenderController::class, 'json'])->name('weathermapng.json');
    Route::get('plugin/WeathermapNG/api/maps/{map}/live', [RenderController::class, 'live'])->name('weathermapng.live');
    Route::get('plugin/WeathermapNG/api/maps/{map}/sse', [RenderController::class, 'sse'])->name('weathermapng.sse');
});

Route::prefix('plugin/WeathermapNG')->group(function () {
    Route::get('/health', [HealthController::class, 'check'])->name('weathermapng.health');
    Route::get('/ready', [HealthController::class, 'ready'])->name('weathermapng.ready');
    Route::get('/live', [HealthController::class, 'live'])->name('weathermapng.alive');
});
