<?php
// Run in the LibreNMS container to exercise the real Symfony console formatter.
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use LibreNMS\Plugins\WeathermapNG\Models\Map;

require '/opt/librenms/vendor/autoload.php';
$app = require '/opt/librenms/bootstrap/app.php';
$app->make(Illuminate\Contracts\Console\Kernel::class)->bootstrap();
set_exception_handler(static function (Throwable $error): never {
    fwrite(STDERR, 'FAIL: ' . $error->getMessage() . "\n");
    exit(1);
});

$file = tempnam(sys_get_temp_dir(), 'wmng-export-');
if ($file === false) {
    throw new RuntimeException('Cannot create temporary export');
}
DB::beginTransaction();
try {
    $title = 'Transit <info>West</info> & East';
    $map = Map::create(['name' => 'export-' . bin2hex(random_bytes(5)), 'title' => $title]);
    foreach (['json', 'conf'] as $format) {
        $args = ['map_id' => $map->id, '--format' => $format];
        if (Artisan::call('weathermapng:export', $args + ['--output' => $file]) !== 0
            || Artisan::call('weathermapng:export', $args) !== 0) {
            throw new RuntimeException("Failed to export $format");
        }
        $output = Artisan::output();
        if (!str_contains($output, $title) || $output !== file_get_contents($file) . PHP_EOL) {
            throw new RuntimeException("Console formatting changed the $format export");
        }
    }

    if (Artisan::call('weathermapng:list-maps', ['--format' => 'json']) !== 0) {
        throw new RuntimeException('Failed to list maps');
    }
    $maps = array_column(json_decode(Artisan::output(), true, 512, JSON_THROW_ON_ERROR), 'title', 'id');
    if ($maps[$map->id] !== $title) {
        throw new RuntimeException('Console formatting changed the map title in JSON');
    }

    foreach (["{$map->id}-backup", "{$map->id}.5", '0', '9999999999999999999999'] as $invalid) {
        file_put_contents($file, 'keep');
        $status = Artisan::call('weathermapng:export', ['map_id' => $invalid, '--output' => $file]);
        if ($status === 0 || file_get_contents($file) !== 'keep') {
            throw new RuntimeException("Invalid ID $invalid must leave the output file untouched");
        }
    }
    echo "PASS: literal CLI output and invalid map IDs\n";
} finally {
    DB::rollBack();
    unlink($file);
}
