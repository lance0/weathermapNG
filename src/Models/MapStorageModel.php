<?php

namespace LibreNMS\Plugins\WeathermapNG\Models;

use Illuminate\Database\Eloquent\Model;
use LibreNMS\Plugins\WeathermapNG\Support\MapStorage;

/** Keep plugin writes on LibreNMS's connection, including its transaction. */
abstract class MapStorageModel extends Model
{
    public function __construct(array $attributes = [])
    {
        // Qualify once. Eloquent copies the table during hydration and may
        // replace it with a query alias when joining a model to itself.
        $this->setTable(MapStorage::table($this->table));
        parent::__construct($attributes);
    }
}
