#!/usr/bin/env php
<?php

use LibreNMS\Plugins\WeathermapNG\Services\UpdateCheck;

if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

$json = $argc === 2 && $argv[1] === '--json';
if ($argc !== 1 && !$json) {
    $help = $argc === 2 && in_array($argv[1], ['--help', '-h'], true);
    fwrite($help ? STDOUT : STDERR, "Usage: ./bin/check-update.php [--json]\nCompare this source with the latest stable GitHub release. No changes are made.\n  --json  Print the comparison as a single JSON object.\n");
    exit($help ? 0 : 2);
}

// Work even if Composer or the LibreNMS application cannot start.
require_once __DIR__ . '/../src/Services/UpdateCheck.php';

try {
    echo UpdateCheck::report(dirname(__DIR__), static function (): string {
        $context = stream_context_create(['http' => [
            'user_agent' => 'WeathermapNG-update-check',
            'header' => 'Accept: application/vnd.github+json',
            'timeout' => 10,
            'follow_location' => 0,
        ]]);
        $url = 'https://api.github.com/repos/lance0/weathermapNG/releases/latest';
        $stream = @fopen($url, 'r', false, $context);
        if (!$stream || !preg_match('~^HTTP/\S+ 200\b~', stream_get_meta_data($stream)['wrapper_data'][0] ?? '')) {
            throw new RuntimeException('GitHub release lookup failed. Check PHP HTTPS access or retry later.');
        }
        $body = @stream_get_contents($stream, 1048576);
        fclose($stream);

        return $body ?: '';
    }, $json);
} catch (RuntimeException $e) {
    fwrite(STDERR, 'Update check failed. ' . $e->getMessage() . "\n");
    exit(1);
}
