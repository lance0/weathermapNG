<?php

namespace LibreNMS\Plugins\WeathermapNG\Console\Commands;

use Illuminate\Console\Command;
use LibreNMS\Plugins\WeathermapNG\Models\Map;
use LibreNMS\Plugins\WeathermapNG\Services\LegacyConfService;
use Symfony\Component\Console\Output\OutputInterface;

class ExportMapCommand extends Command
{
    protected $signature = 'weathermapng:export
        {map_id : The ID of the map to export}
        {--output= : Write output to this file path instead of stdout}
        {--format=json : Output format (json or conf)}';

    protected $description = 'Export a WeathermapNG map as JSON or legacy .conf';

    public function handle(): int
    {
        $mapId = filter_var($this->argument('map_id'), FILTER_VALIDATE_INT, ['options' => ['min_range' => 1]]);
        if ($mapId === false) {
            $this->error('Map ID must be a positive integer.');

            return self::FAILURE;
        }

        $format = $this->option('format') ?: 'json';

        if (!in_array($format, ['json', 'conf'], true)) {
            $this->error("Unsupported format: {$format} (use json or conf)");

            return self::FAILURE;
        }

        try {
            $map = Map::with(['nodes', 'links'])->findOrFail($mapId);
        } catch (\Illuminate\Database\Eloquent\ModelNotFoundException $e) {
            $this->error("Map with ID {$mapId} not found.");

            return self::FAILURE;
        }

        if ($format === 'conf') {
            $output = (new LegacyConfService())->toConf($map);
        } else {
            $output = json_encode(
                $map->toJsonModel(),
                JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
            );
        }

        $file = $this->option('output');

        if ($file !== null && $file !== '') {
            $written = file_put_contents($file, $output);
            if ($written !== strlen($output)) {
                $this->error("Failed to write to {$file}");

                return self::FAILURE;
            }
            $this->info("Exported map {$map->name} (ID {$map->id}) to {$file}");

            return self::SUCCESS;
        }

        // Map content may contain literal Symfony formatting tags.
        $this->output->writeln($output, OutputInterface::OUTPUT_RAW);

        return self::SUCCESS;
    }

}
