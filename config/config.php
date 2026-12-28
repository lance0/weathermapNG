<?php
return [
    'demo_mode' => env('WEATHERMAPNG_DEMO_MODE', false), // Enable simulated traffic data
    'default_width' => 800,
    'default_height' => 600,
    'poll_interval' => 300,         // seconds for CLI poller default
    'thresholds'    => [50,80,95],  // % utilization thresholds
    'scale'         => 'bits',      // 'bits' or 'bytes'
    'rrd_base'      => '/opt/librenms/rrd',
    'output_dir'    => __DIR__ . '/../output/maps/',
    'thumbnail_dir' => __DIR__ . '/../output/thumbnails/',
    'rrdcached'     => [
        'socket' => null,           // e.g. /var/run/rrdcached.sock
    ],
    'enable_local_rrd' => true,     // Use local RRD files
    'enable_api_fallback' => true,  // Fallback to LibreNMS API
    'cache_ttl' => 300,             // Cache TTL in seconds
    'enable_sse' => true,           // Enable Server-Sent Events for live updates
    'client_refresh' => 60,         // Seconds for client polling fallback
    'snmp' => [
        'enabled' => false,         // Enable SNMP fallback for live data if RRD/API unavailable
        'version' => '2c',          // SNMP version
        'community' => env('WEATHERMAPNG_SNMP_COMMUNITY'),
        'timeout' => 1,
        'retries' => 1,
    ],
    'api_token' => env('LIBRENMS_API_TOKEN'),
    'colors' => [
        'node_up' => '#28a745',
        'node_down' => '#dc3545',
        'node_warning' => '#ffc107',
        'node_unknown' => '#6c757d',
        'link_normal' => '#28a745',
        'link_warning' => '#ffc107',
        'link_critical' => '#dc3545',
        'background' => '#ffffff',
    ],
    'rendering' => [
        'image_format' => 'png',
        'quality' => 90,
        'font_size' => 10,
        'node_radius' => 10,
        'link_width' => 2,
    ],
    'link_style' => 'straight',         // Default via_style: straight | angled | curved
    'show_bandwidth' => true,           // Show bandwidth labels on embed viewer
    'show_percentages' => true,         // Show percentage labels on embed viewer
    'show_node_metrics' => true,        // Show CPU, memory and ping metrics on nodes
    'custom_oid_max_age' => 900,        // Maximum age in seconds of a LibreNMS custom OID reading. Zero disables display.
    'ping_max_age' => 900,              // Seconds since the last LibreNMS ping update. Zero disables ping metrics.
    'debug' => env('WEATHERMAPNG_DEBUG', false), // Log per-endpoint traffic counters to the application log for diagnosing link utilization
    'security' => [
        'allow_embed' => true,
        'embed_domains' => ['localhost', '*.yourdomain.com'],
        'max_image_size' => 2048, // KB
        // Token for the token-gated read routes (embed/json/live/sse with
        // ?token= or Authorization: Bearer). Set WEATHERMAPNG_EMBED_TOKEN
        // to enable external embedding without a browser session.
        'embed_token' => env('WEATHERMAPNG_EMBED_TOKEN'),
    ],
    // Map lifecycle webhooks: POST a JSON payload to each URL on
    // map.created / map.updated / map.deleted / map.version_saved.
    // webhook_urls is the settings-form shape (one URL per line);
    // webhooks.urls is the config-file array form. Set a secret for
    // signed deliveries (X-WeathermapNG-Signature).
    'webhook_urls' => env('WEATHERMAPNG_WEBHOOK_URLS', ''),
    'webhooks' => [
        'urls' => [],                                     // e.g. ['https://hooks.slack.com/services/...']
        'secret' => env('WEATHERMAPNG_WEBHOOK_SECRET'),  // HMAC secret for X-WeathermapNG-Signature
    ],
    'editor' => [
        'grid_size' => 20,
        'snap_to_grid' => true,
    ],
];
