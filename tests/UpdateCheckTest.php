<?php

namespace LibreNMS\Plugins\WeathermapNG\Tests;

use LibreNMS\Plugins\WeathermapNG\Services\UpdateCheck;
use PHPUnit\Framework\Attributes\DataProvider;
use PHPUnit\Framework\TestCase;
use RuntimeException;
use Symfony\Component\Process\Process;

final class UpdateCheckTest extends TestCase
{
    private string $root;

    protected function setUp(): void
    {
        $this->root = sys_get_temp_dir() . '/wmng check ' . bin2hex(random_bytes(8));
        mkdir($this->root, 0700);
        file_put_contents($this->root . '/VERSION', "1.9.0\n");
        file_put_contents($this->root . '/composer.json', '{"name":"librenms/weathermapng","version":"1.9.0"}');
    }

    protected function tearDown(): void
    {
        $files = new \RecursiveDirectoryIterator($this->root, \FilesystemIterator::SKIP_DOTS);
        foreach (new \RecursiveIteratorIterator($files, \RecursiveIteratorIterator::CHILD_FIRST) as $file) {
            $file->isDir() ? rmdir($file->getPathname()) : unlink($file->getPathname());
        }
        rmdir($this->root);
    }

    private function report(string $tag = 'v1.10.0', array $overrides = [], bool $json = false): string
    {
        $tag = $overrides['tag_name'] ?? $tag;

        return UpdateCheck::report($this->root, static fn () => json_encode($overrides + [
            'tag_name' => $tag,
            'draft' => false,
            'prerelease' => false,
            'html_url' => 'https://github.com/lance0/weathermapNG/releases/tag/' . $tag,
        ]), $json);
    }

    public function test_archive_and_version_comparison(): void
    {
        $report = $this->report();
        $this->assertStringContainsString('Update available', $report);
        $this->assertStringContainsString('v1.10.0 release archive', $report);
        $this->assertStringContainsString('existing registered plugin path, preserving data and output', $report);
        $this->assertStringContainsString('Run ./quick-install.sh as librenms from that registered path', $report);
        $this->assertStringContainsString('same Compose project and volumes', $report);
        $this->assertStringNotContainsString('git checkout', $report);
        $this->assertStringContainsString('Version numbers match', $this->report('v1.9.0'));
        $this->assertStringContainsString('Local version is newer', $this->report('v1.8.9'));
    }

    public function test_json_is_one_machine_readable_record_without_commands(): void
    {
        foreach (['1.10.0' => 'update_available', '1.9.0' => 'current', '1.8.9' => 'ahead'] as $latest => $status) {
            $output = $this->report("v$latest", json: true);
            $this->assertSame(1, substr_count($output, "\n"));
            $this->assertSame([
                'status' => $status,
                'local_version' => '1.9.0',
                'latest_version' => $latest,
                'release_url' => "https://github.com/lance0/weathermapNG/releases/tag/v$latest",
            ], json_decode($output, true, 512, JSON_THROW_ON_ERROR));
        }
    }

    public function test_json_rejects_unpublished_releases(): void
    {
        $this->expectException(RuntimeException::class);
        $this->report('v1.10.0', ['draft' => true], json: true);
    }

    public function test_only_a_detached_matching_tag_gets_release_checkout_instructions(): void
    {
        $git = function (string ...$args): string {
            $process = new Process(['git', ...$args], $this->root, [
                'GIT_DIR' => false, 'GIT_WORK_TREE' => false, 'GIT_INDEX_FILE' => false,
                'GIT_CONFIG_GLOBAL' => '/dev/null',
                'GIT_CONFIG_NOSYSTEM' => '1',
            ]);

            return trim($process->mustRun()->getOutput());
        };
        $git('init', '-q');
        $git('add', 'VERSION', 'composer.json');
        $git('-c', 'user.name=test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'fixture');
        $git('tag', 'v1.9.0');
        $this->assertStringContainsString('Git branch', $this->report());
        $this->assertStringNotContainsString('git checkout', $this->report());
        $git('checkout', '--detach', 'HEAD');
        $before = $git('rev-parse', 'HEAD');
        $this->assertStringContainsString('pinned Git release', $this->report());
        $this->assertStringContainsString('refs/tags/v1.10.0', $this->report());
        $this->assertSame($before, $git('rev-parse', 'HEAD'));
        $this->assertSame('', $git('status', '--porcelain'));
        $git('-c', 'user.name=test', '-c', 'user.email=test@example.org', 'commit', '--allow-empty', '-qm', 'local changes');
        $this->assertStringContainsString('detached Git commit', $this->report());
        $this->assertStringNotContainsString('git checkout', $this->report());
    }

    public static function invalidReleases(): array
    {
        return [
            'draft' => [['draft' => true]],
            'prerelease' => [['prerelease' => true]],
            'missing flag' => [['draft' => null]],
            'unstable tag' => [['tag_name' => 'v1.10.0-beta.1']],
            'malformed tag' => [['tag_name' => "v1.10.0\nwrong"]],
            'another project' => [['html_url' => 'https://github.com/other/project/releases/tag/v1.10.0']],
        ];
    }

    #[DataProvider('invalidReleases')]
    public function test_rejects_bad_release_metadata(array $overrides): void
    {
        $this->expectException(RuntimeException::class);
        $this->report('v1.10.0', $overrides);
    }

    public function test_checks_local_metadata_before_contacting_github(): void
    {
        file_put_contents($this->root . '/VERSION', '1.8.0');
        $this->expectException(RuntimeException::class);
        UpdateCheck::report($this->root, fn () => $this->fail('Unexpected GitHub request'));
    }

    public function test_help_and_offline_failure_require_no_application_or_credentials(): void
    {
        $script = __DIR__ . '/../bin/check-update.php';
        $help = new Process([$script, '--help'], $this->root);
        $this->assertStringContainsString('Usage:', $help->mustRun()->getOutput());
        $this->assertStringContainsString('--json', $help->getOutput());
        foreach ([[], ['--json']] as $args) {
            $offline = new Process([PHP_BINARY, '-d', 'allow_url_fopen=0', $script, ...$args], $this->root);
            $this->assertSame(1, $offline->run());
            $this->assertStringContainsString('GitHub release lookup failed', $offline->getErrorOutput());
            $this->assertSame('', $offline->getOutput());
        }
        $invalid = new Process([$script, '--json', '--help'], $this->root);
        $this->assertSame(2, $invalid->run());
        $this->assertSame('', $invalid->getOutput());
        $this->assertStringContainsString('Usage:', $invalid->getErrorOutput());
    }
}
