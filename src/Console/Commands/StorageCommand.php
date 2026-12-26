<?php

namespace LibreNMS\Plugins\WeathermapNG\Console\Commands;

use DomainException;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use LibreNMS\Plugins\WeathermapNG\Services\MapStorageMove;
use LibreNMS\Plugins\WeathermapNG\Support\MapStorage;
use Throwable;

class StorageCommand extends Command
{
    protected $signature = 'weathermapng:storage
        {--to= : Empty database on this server for the six map tables}
        {--rollback : Return map tables to the LibreNMS database}
        {--apply : Execute the move after a backup and pausing writers}';

    protected $description = 'Show map storage or preview a move. Only --apply changes storage';

    public function handle(): int
    {
        try {
            $connection = DB::connection();
            if ($connection->getTablePrefix() !== '' || $connection->transactionLevel() !== 0) {
                throw new DomainException('Use an unprefixed LibreNMS connection outside a transaction.');
            }
            $pdo = $connection->getPdo();
            MapStorage::lock($pdo);
            try {
                (new MapStorageMove($pdo))->run(
                    $this->option('to'), $this->option('rollback'), $this->option('apply'),
                    fn (string $message) => $this->line($message)
                );
            } finally {
                MapStorage::unlock($pdo);
            }
            return self::SUCCESS;
        } catch (DomainException $e) {
            $this->error($e->getMessage());
        } catch (Throwable $e) {
            $this->error('Storage check or move failed. Keep writers stopped. Check database access, table definitions and locks, then rerun the preview. See docs/STORAGE.md.');
        }
        return self::FAILURE;
    }
}
