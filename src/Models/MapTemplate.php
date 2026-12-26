<?php

namespace LibreNMS\Plugins\WeathermapNG\Models;

class MapTemplate extends MapStorageModel
{
    protected $table = 'wmng_map_templates';

    protected $fillable = [
        'name',
        'title',
        'description',
        'width',
        'height',
        'config',
        'icon',
        'category',
        'is_built_in',
    ];

    protected $casts = [
        'config' => 'array',
        'is_built_in' => 'boolean',
    ];

    protected $hidden = [
        'created_at',
        'updated_at',
    ];

}
