<?php

namespace LibreNMS\Plugins\WeathermapNG\Services;

use RuntimeException;

final class UpdateCheck
{
    private const VERSION = '/^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/D';
    private const RELEASES = 'https://github.com/lance0/weathermapNG/releases/tag/';

    /** Compare source metadata only. No application bootstrap or Composer install needed. */
    public static function report(string $root, callable $fetch, bool $json = false): string
    {
        $current = trim((string) @file_get_contents($root . '/VERSION'));
        $package = json_decode((string) @file_get_contents($root . '/composer.json'), true);
        if (!preg_match(self::VERSION, $current) || ($package['name'] ?? null) !== 'librenms/weathermapng'
            || ($package['version'] ?? null) !== $current) {
            throw new RuntimeException('Check the package name and matching stable versions in VERSION and composer.json.');
        }

        $release = json_decode($fetch(), true);
        $tag = $release['tag_name'] ?? null;
        if (!is_string($tag) || !str_starts_with($tag, 'v') || !preg_match(self::VERSION, substr($tag, 1))
            || ($release['draft'] ?? null) !== false || ($release['prerelease'] ?? null) !== false
            || ($release['html_url'] ?? null) !== self::RELEASES . $tag) {
            throw new RuntimeException('Expected a published stable WeathermapNG release from GitHub.');
        }

        $comparison = version_compare($current, substr($tag, 1));
        if ($json) {
            // Automation needs the comparison only. Skip Git detection and shell instructions.
            return json_encode([
                'status' => match ($comparison) {
                    -1 => 'update_available',
                    0 => 'current',
                    1 => 'ahead',
                },
                'local_version' => $current,
                'latest_version' => substr($tag, 1),
                'release_url' => self::RELEASES . $tag,
            ], JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR) . "\n";
        }

        $source = self::source($root, $current);
        $report = "WeathermapNG source: v$current ($source)\nLatest stable: $tag\n" . self::RELEASES . "$tag\n";
        if ($comparison === 0) {
            return $report . "Version numbers match. Local changes and the running installation were not checked.\n";
        }
        if ($comparison > 0) {
            return $report . "Local version is newer than the latest stable release. Do not downgrade automatically.\n";
        }

        $native = match ($source) {
            'pinned Git release' => "Confirm origin points to lance0/weathermapNG. As librenms in a clean checkout, run\n"
                . "  git diff --quiet && git diff --cached --quiet && git fetch origin tag $tag && git checkout --detach --no-overwrite-ignore refs/tags/$tag && ./deploy.sh",
            'Git branch' => "Use ./deploy.sh to follow the branch upstream. That may include unreleased changes.",
            'archive or source copy' => "Extract the $tag release archive into a staging directory. Replace the source at the existing registered plugin path, preserving data and output. Run ./quick-install.sh as librenms from that registered path.",
            default => "Verify the checkout and preserve any local commits before selecting a release.",
        };

        return $report . "Update available. Review the release notes and back up data and configuration first.\n"
            . "Native: $native\n"
            . "Docker: Select $tag on the host, then recreate only the LibreNMS app with the same Compose project and volumes.\n"
            . "See docs/INSTALL.md under Updating for your installation method.\n";
    }

    private static function source(string $root, string $current): string
    {
        // An archive may live inside LibreNMS's own Git working tree.
        if (!file_exists($root . '/.git')) {
            return 'archive or source copy';
        }
        if (!function_exists('proc_open')) {
            return 'Git checkout, state unknown';
        }

        $branch = self::git($root, ['symbolic-ref', '--quiet', 'HEAD']);
        if ($branch !== null) {
            return 'Git branch';
        }

        $head = self::git($root, ['rev-parse', '--verify', 'HEAD']);
        if ($head === null) {
            return 'Git checkout, state unknown';
        }
        $tag = self::git($root, ['rev-parse', '--verify', "refs/tags/v$current^{commit}"]);

        return $tag === $head ? 'pinned Git release' : 'detached Git commit';
    }

    private static function git(string $root, array $args): ?string
    {
        $process = @proc_open(
            ['git', '--no-optional-locks', '--git-dir=.git', ...$args],
            [['file', '/dev/null', 'r'], ['pipe', 'w'], ['file', '/dev/null', 'w']],
            $pipes,
            $root,
            ['PATH' => getenv('PATH'), 'GIT_NO_LAZY_FETCH' => '1']
        );
        if (!is_resource($process)) {
            return null;
        }
        $output = stream_get_contents($pipes[1]);
        fclose($pipes[1]);

        return proc_close($process) === 0 && $output !== false ? trim($output) : null;
    }
}
