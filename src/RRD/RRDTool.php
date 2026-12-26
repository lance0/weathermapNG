<?php

// lib/RRD/RRDTool.php
namespace LibreNMS\Plugins\WeathermapNG\RRD;

use Symfony\Component\Process\Process;

class RRDTool
{
    private $rrdtoolPath;

    public function __construct()
    {
        $this->rrdtoolPath = config('weathermapng.rrdtool_path', '/usr/bin/rrdtool');

        if (!file_exists($this->rrdtoolPath)) {
            $commonPaths = [
                '/usr/bin/rrdtool',
                '/usr/local/bin/rrdtool',
                '/opt/rrdtool/bin/rrdtool',
                'rrdtool'
            ];

            foreach ($commonPaths as $path) {
                if (file_exists($path) || $this->commandExists($path)) {
                    $this->rrdtoolPath = $path;
                    break;
                }
            }
        }
    }

    private function commandExists($command)
    {
        $process = new Process(['which', $command]);
        $process->run();

        return $process->isSuccessful();
    }

    public function fetch($rrdPath, $metric, $period = '1h')
    {
        return $this->parseRRDOutput($this->fetchOutput($rrdPath, $period), $metric);
    }

    private function fetchOutput(string $rrdPath, string $period): string
    {
        if (!file_exists($rrdPath) || !preg_match('/^([0-9]+)([smhdw])$/D', $period, $matches)) {
            return '';
        }

        // Compact periods such as "5m" can be read as time zones by strtotime.
        $units = ['s' => 1, 'm' => 60, 'h' => 3600, 'd' => 86400, 'w' => 604800];
        $seconds = (int) $matches[1] * $units[$matches[2]];
        $end = time();
        if ($seconds <= 0 || $seconds > $end) {
            return '';
        }
        $start = $end - $seconds;

        $command = [
            $this->rrdtoolPath,
            'fetch',
            $rrdPath,
            'AVERAGE',
            '-s',
            (string)$start,
            '-e',
            (string)$end,
        ];

        $process = new Process($command);
        $process->run();

        return $process->isSuccessful() ? $process->getOutput() : '';
    }

    /**
     * @return \Generator<int, array{list<string>, list<string>}> Timestamp => [headers, values]
     */
    private function fetchRows(string $output): \Generator
    {
        $headers = [];
        foreach (explode("\n", $output) as $line) {
            $line = trim($line);
            // INERRORS and OUTERRORS are valid column names.
            if ($line === '' || stripos($line, 'error:') === 0 || stripos($line, 'rrdtool') === 0) {
                continue;
            }

            if (!str_contains($line, ':')) {
                if (!$headers) {
                    $headers = preg_split('/\s+/', $line);
                    if (in_array(strtolower($headers[0]), ['timestamp', 'time'], true)) {
                        array_shift($headers);
                    }
                }
                continue;
            }

            [$timestamp, $values] = explode(':', $line, 2);
            if (is_numeric($timestamp)) {
                yield (int) $timestamp => [$headers, preg_split('/\s+/', trim($values))];
            }
        }
    }

    private function parseRRDOutput($output, $metric)
    {
        $data = [];
        $metricIndex = null;
        foreach ($this->fetchRows($output) as $timestamp => [$headers, $values]) {
            $metricIndex ??= $this->getMetricIndex($metric, $headers);
            $value = $values[$metricIndex] ?? null;
            if ($this->isValidValue($value)) {
                $data[] = ['timestamp' => $timestamp, 'value' => (float) $value];
            }
        }

        return $data;
    }

    private function getMetricIndex($metric, $headers)
    {
        $possibleNames = $this->allKnownMetrics()[$metric] ?? [$metric];

        foreach ($possibleNames as $name) {
            $index = array_search($name, $headers);
            if ($index !== false) {
                return $index;
            }
        }

        return 0;
    }

    public function getLastValue($rrdPath, $metric)
    {
        $data = $this->fetch($rrdPath, $metric, '5m');

        if (empty($data)) {
            return null;
        }

        $lastEntry = end($data);
        return $lastEntry['value'];
    }

    /**
     * Fetch the latest numeric sample for each available metric in one invocation.
     *
     * @return array<string, float>
     */
    public function getLastValues($rrdPath): array
    {
        $row = $this->parseLastRow($this->fetchOutput($rrdPath, '5m'));
        $result = [];
        foreach ($this->allKnownMetrics() as $canonical => $aliases) {
            foreach ($aliases as $alias) {
                if (isset($row[$alias])) {
                    $result[$canonical] = (float) $row[$alias];
                    continue 2;
                }
            }
        }

        return $result;
    }

    /**
     * A poll may report only one direction. Keep the last numeric value
     * of each column independently within the requested window.
     *
     * @return array<string, string>
     */
    private function parseLastRow($output): array
    {
        $lastRow = [];
        foreach ($this->fetchRows($output) as [$headers, $values]) {
            foreach ($headers as $i => $name) {
                if ($this->isValidValue($values[$i] ?? null)) {
                    $lastRow[$name] = $values[$i];
                }
            }
        }

        return $lastRow;
    }

    private function isValidValue($value): bool
    {
        return is_numeric($value) && is_finite((float) $value);
    }

    /**
     * @return array<string, array<string>>
     */
    private function allKnownMetrics(): array
    {
        return [
            'traffic_in' => ['traffic_in', 'INOCTETS'],
            'traffic_out' => ['traffic_out', 'OUTOCTETS'],
            'packets_in' => ['packets_in', 'INPKTS'],
            'packets_out' => ['packets_out', 'OUTPKTS'],
            'errors_in' => ['errors_in', 'INERRORS'],
            'errors_out' => ['errors_out', 'OUTERRORS'],
        ];
    }

    public function getAverageValue($rrdPath, $metric, $period = '1h')
    {
        $data = $this->fetch($rrdPath, $metric, $period);

        if (empty($data)) {
            return null;
        }

        $sum = 0;
        $count = 0;

        foreach ($data as $entry) {
            if ($entry['value'] > 0) {
                $sum += $entry['value'];
                $count++;
            }
        }

        return $count > 0 ? $sum / $count : null;
    }
}
