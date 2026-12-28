<?php
// Exercise both CLI formats with real Eloquent relations in the LibreNMS container.
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use LibreNMS\Plugins\WeathermapNG\Models\Link;
use LibreNMS\Plugins\WeathermapNG\Models\Map;
use LibreNMS\Plugins\WeathermapNG\Models\Node;

require '/opt/librenms/vendor/autoload.php';
$app = require '/opt/librenms/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(static function (Throwable $error): never {
    fwrite(STDERR, 'FAIL: ' . $error->getMessage() . "\n");
    exit(1);
});

DB::beginTransaction();
try {
    $prefix = 'cli-' . bin2hex(random_bytes(4));
    $empty = Map::create(['name' => "$prefix-empty", 'options' => []]);
    $map = Map::create(['name' => $prefix, 'options' => ['tags' => ['core']]]);
    $a = $map->nodes()->create(['label' => 'A', 'x' => 10, 'y' => 20]);
    $b = $map->nodes()->create(['label' => 'B', 'x' => 20, 'y' => 30]);
    $map->links()->create(['src_node_id' => $a->id, 'dst_node_id' => $b->id]);

    $hydrated = 0;
    $count = static function () use (&$hydrated): void { ++$hydrated; };
    Node::retrieved($count);
    Link::retrieved($count);

    foreach (['json', 'table'] as $format) {
        if (Artisan::call('weathermapng:list-maps', ['--format' => $format]) !== 0) {
            throw new RuntimeException("Failed to list maps as $format");
        }
        $output = Artisan::output();
        if ($format === 'json') {
            $rows = array_column(json_decode($output, true, 512, JSON_THROW_ON_ERROR), null, 'id');
            if ($rows[$map->id]['tags'] !== ['core']) {
                throw new RuntimeException('Missing map tags');
            }
        }
        foreach ([[$empty, 0, 0], [$map, 2, 1]] as [$item, $nodes, $links]) {
            $matches = $format === 'json'
                ? $rows[$item->id]['nodes'] === $nodes && $rows[$item->id]['links'] === $links
                : preg_match("/\\|\\s*$item->id\\s*\\|\\s*$item->name\\s*\\|[^|]*\\|\\s*$nodes\\s*\\|\\s*$links\\s*\\|/", $output);
            if (!$matches) {
                throw new RuntimeException("Incorrect $format counts for $item->name");
            }
        }
        if ($hydrated !== 0) {
            throw new RuntimeException("Listing maps as $format loaded $hydrated node or link models");
        }
    }
    echo "PASS: table and JSON counts without loading topology models\n";
} finally {
    DB::rollBack();
}
