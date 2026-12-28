#!/usr/bin/env php
<?php
/**
 * Container integration test: node-label normalization invariant.
 *
 * Run inside the librenms-dev container:
 *   docker exec -u librenms librenms-dev php \
 *     /opt/librenms/html/plugins/WeathermapNG/tests/integration_node_label_invariant_test.php
 *
 * Exercises the node-label normalization invariant end-to-end through the
 * real HTTP kernel (FormRequest validation and route binding run): all
 * node write paths — single-node create, single-node update, and bulk
 * save — must reject labels empty after strip_tags(trim()) with 422, and
 * must normalize valid labels identically. Also confirms the dead-code
 * removals (CreateLinkRequest, CreateNodeRequest, MapCacheService,
 * autoSave) stay removed.
 *
 * Creates a temporary administrator in a transaction and rolls back all
 * fixture data. Requests use the normal session and CSRF middleware.
 *
 * Exits 0 on success, 1 on failure.
 */

require '/opt/librenms/vendor/autoload.php';
$app = require '/opt/librenms/bootstrap/app.php';

use App\Models\User;
use Illuminate\Cookie\CookieValuePrefix;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use LibreNMS\Plugins\WeathermapNG\Models\Node;
use LibreNMS\Plugins\WeathermapNG\Services\NodeLabelNormalizer;

$app->make(\Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(static function (Throwable $error): never {
    fwrite(STDERR, 'FAIL: ' . $error->getMessage() . "\n");
    exit(1);
});
$failures = [];
function pass(string $msg): void { echo "PASS: $msg\n"; }
function fail(string $msg): void { global $failures; $failures[] = $msg; echo "FAIL: $msg\n"; }
function check($cond, string $msg): void { ($cond ? 'pass' : 'fail')($msg); }

DB::beginTransaction();
try {
    $runTag = bin2hex(random_bytes(4));
    $admin = new User(['username' => 'wmng-labels-' . $runTag, 'auth_type' => 'mysql', 'enabled' => true]);
    $admin->setPassword(bin2hex(random_bytes(16)));
    $admin->save();
    $admin->assignRole('admin');
    // A database rollback cannot recall a lifecycle notification.
    config([
        'librenms.install' => false,
        'weathermapng.webhook_urls' => '',
        'weathermapng.webhooks.urls' => [],
    ]);

    $session = app('session')->driver();
    $session->start();
    auth()->guard('web')->login($admin);
    $token = $session->token();
    $session->save();
    $name = config('session.cookie');
    $encrypter = app('encrypter');
    $cookie = $encrypter->encrypt(CookieValuePrefix::create($name, $encrypter->getKey()) . $session->getId(), false);
    $dispatch = static function (string $method, string $uri, array $body) use ($token, $name, $cookie): array {
        auth()->forgetGuards();
        $request = Request::create("http://localhost$uri", $method, $body, [$name => $cookie]);
        $request->headers->set('Accept', 'application/json');
        $request->headers->set('X-CSRF-TOKEN', $token);
        $kernel = app(\Illuminate\Contracts\Http\Kernel::class);
        $response = $kernel->handle($request);
        $kernel->terminate($request, $response);
        $content = $response->getContent();

        return [$response->getStatusCode(), json_decode($content, true) ?? $content];
    };

    $mapName = "smoke-test-$runTag-map";

    // ----- PR #27: dead FormRequest removal sanity -----
    check(!class_exists(\LibreNMS\Plugins\WeathermapNG\Http\Requests\CreateLinkRequest::class),
        'CreateLinkRequest class removed (PR #27)');
    check(!class_exists(\LibreNMS\Plugins\WeathermapNG\Http\Requests\CreateNodeRequest::class),
        'CreateNodeRequest class removed (PR #27)');
    check(!class_exists(\LibreNMS\Plugins\WeathermapNG\Services\MapCacheService::class),
        'MapCacheService class removed (PR #27)');
    check(class_exists(NodeLabelNormalizer::class), 'NodeLabelNormalizer class exists (PR #28)');

    // ----- PR #28: shared NodeLabelNormalizer real behavior -----
    check(NodeLabelNormalizer::normalize('  <b>Core</b>  ') === 'Core', 'normalize strips tags and trims');
    check(NodeLabelNormalizer::normalize(null) === '', 'normalize(null) returns empty string');
    try { NodeLabelNormalizer::normalizeOrThrow('<b></b>'); fail('normalizeOrThrow("<b></b>") should throw'); }
    catch (\InvalidArgumentException $e) { pass('normalizeOrThrow("<b></b>") throws InvalidArgumentException'); }

    // ----- Create a test map through the kernel (POST /plugin/WeathermapNG/map) -----
    [$status, $json] = $dispatch('POST', '/plugin/WeathermapNG/map', [
        'name' => $mapName,
        'title' => 'Smoke Test Today',
    ]);
    $mapId = is_array($json) ? ($json['id'] ?? $json['map']['id'] ?? null) : null;
    if (!$mapId) {
        fail("create map returned $status: " . (is_string($json) ? substr($json, 0, 200) : json_encode($json)));
        throw new \RuntimeException('cannot continue without a map');
    }
    pass("created test map id=$mapId via kernel (status=$status)");

    // ----- PR #28: single-node create with HTML-only label → 422 -----
    [$status, $json] = $dispatch('POST', "/plugin/WeathermapNG/map/$mapId/node", [
        'label' => '<b></b>', 'x' => 10, 'y' => 20,
    ]);
    check($status === 422, "single-node create with <b></b> label → 422 (got $status)");

    // ----- PR #28: single-node create with normal label → 2xx + normalized -----
    [$status, $json] = $dispatch('POST', "/plugin/WeathermapNG/map/$mapId/node", [
        'label' => '  <b>Router-A</b>  ', 'x' => 10, 'y' => 20,
    ]);
    check(in_array($status, [200, 201], true), "single-node create with normal label → 2xx (got $status)");
    $nodeAId = is_array($json) ? ($json['id'] ?? $json['node']['id'] ?? null) : null;
    if (!$nodeAId) {
        $nodeAId = Node::where('map_id', $mapId)->where('label', 'Router-A')->value('id');
    }
    check($nodeAId !== null, "created node A (id=$nodeAId) and got non-null id");
    check(Node::where('map_id', $mapId)->where('label', 'Router-A')->exists(),
        'single-node label normalized to "Router-A" in DB');

    // ----- PR #28: single-node update with HTML-only label → 422 -----
    [$status, $json] = $dispatch('PATCH', "/plugin/WeathermapNG/map/$mapId/node/$nodeAId", [
        'label' => '<i></i>',
    ]);
    check($status === 422, "single-node update with <i></i> label → 422 (got $status)");
    // Verify the bad update did not change the stored label.
    check(Node::where('id', $nodeAId)->where('label', 'Router-A')->exists(),
        'failed update left stored label unchanged ("Router-A")');

    // ----- PR #28: single-node update with valid HTML label → 2xx + normalized -----
    [$status, $json] = $dispatch('PATCH', "/plugin/WeathermapNG/map/$mapId/node/$nodeAId", [
        'label' => '  <b>Router-A-Updated</b>  ',
    ]);
    check(in_array($status, [200, 201], true), "single-node update with valid label → 2xx (got $status)");
    check(Node::where('id', $nodeAId)->where('label', 'Router-A-Updated')->exists(),
        'update normalized label to "Router-A-Updated" in DB');

    // ----- PR #28/#29: bulk save with empty-after-strip label → 422 -----
    [$status, $json] = $dispatch('POST', "/plugin/WeathermapNG/api/maps/$mapId/save", [
        'nodes' => [
            ['id' => $nodeAId, 'label' => 'Router-A', 'x' => 10, 'y' => 20],
            ['label' => '<script></script>', 'x' => 30, 'y' => 40],
        ],
        'links' => [],
    ]);
    check($status === 422, "bulk save with <script></script> label → 422 (got $status)");

    // ----- PR #28/#29: bulk save with all-valid labels → 2xx -----
    [$status, $json] = $dispatch('POST', "/plugin/WeathermapNG/api/maps/$mapId/save", [
        'nodes' => [
            ['label' => '  <b>Router-B</b>  ', 'x' => 100, 'y' => 200],
            ['label' => 'Router-C', 'x' => 300, 'y' => 400],
        ],
        'links' => [],
    ]);
    check(in_array($status, [200, 201], true), "bulk save with valid labels → 2xx (got $status)");
    check(is_array($json) && ($json['success'] ?? false) === true, 'bulk save returned success:true');

    check(Node::where('map_id', $mapId)->where('label', 'Router-B')->exists(),
        'bulk-saved label "Router-B" normalized (stripped/trimmed)');
    check(Node::where('map_id', $mapId)->where('label', 'Router-C')->exists(),
        'bulk-saved label "Router-C" preserved');

    // ----- PR #26: auto-save route/method/config gone -----
    $hasAutoSave = false;
    foreach (app('router')->getRoutes() as $r) {
        if (str_contains($r->getActionName() ?? '', 'autoSave')) { $hasAutoSave = true; break; }
    }
    check(!$hasAutoSave, 'autoSave route removed (PR #26)');
    check(!method_exists(\LibreNMS\Plugins\WeathermapNG\Http\Controllers\MapVersionController::class, 'autoSave'),
        'MapVersionController::autoSave method removed (PR #26)');
    check(is_null(config('weathermapng.auto_save')) && is_null(config('weathermapng.auto_save_interval')),
        'auto_save config keys removed (PR #26)');

    // ----- PR #25: debug-gated logging config key + embed view formatting -----
    check(array_key_exists('debug', config('weathermapng') ?? []), 'weathermapng.debug config key exists (PR #25)');
    // v1.12.0 modularization moved embed JS out of the blade into embed-app.js
    $embedJs = file_get_contents('/opt/librenms/html/plugins/WeathermapNG/resources/js/embed-app.js');
    check(str_contains($embedJs, 'humanBits') && str_contains($embedJs, 'Σ'),
        'embed JS uses humanBits AND Σ for node rate label (PR #25)');

} finally {
    DB::rollBack();
    if (isset($session)) {
        $session->invalidate();
    }
}

echo "\n" . (empty($failures)
    ? "ALL SMOKE TESTS PASSED (0 failures)\n"
    : count($failures) . " TEST(S) FAILED\n");
exit(empty($failures) ? 0 : 1);
