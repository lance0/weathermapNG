<?php
// Minimal bootstrap for PHPUnit in plugin context

// Ensure Composer autoload is available
if (file_exists(__DIR__ . '/../vendor/autoload.php')) {
    require __DIR__ . '/../vendor/autoload.php';
} elseif (file_exists(__DIR__ . '/../../vendor/autoload.php')) {
    require __DIR__ . '/../../vendor/autoload.php';
}

/**
 * Combined editor source for JS-content tests.
 *
 * The editor's JS lived inline in resources/views/editor.blade.php and was
 * modularized (v1.11.0) into resources/js/editor-*.js. Tests that assert
 * editor behavior (canvas, node/link CRUD, save, default styles, versions)
 * must load the Blade markup plus all editor modules so both the static
 * template and the extracted JS resolve.
 */
if (!function_exists('editor_source')) {
    function editor_source(bool $includeIndex = false): string
    {
        $base = __DIR__ . '/../';
        $src = file_get_contents($base . 'resources/views/editor.blade.php');
        foreach (['editor-state', 'editor-canvas', 'editor-nodes', 'editor-links', 'editor-ui', 'editor-versions'] as $m) {
            $src .= "\n// ==== editor-$m.js ====\n" . file_get_contents($base . "resources/js/$m.js");
        }
        if ($includeIndex) {
            $src .= "\n" . file_get_contents($base . 'resources/views/index.blade.php');
        }
        return $src;
    }
}

/**
 * Combined embed source for JS-content tests.
 *
 * The embed view's JS (v1.13.0) and CSS were extracted into
 * resources/js/embed-app.js and resources/css/embed.css. Tests asserting
 * embed behavior must load the Blade template plus the extracted module.
 */
if (!function_exists('embed_source')) {
    function embed_source(): string
    {
        $base = __DIR__ . '/../';
        $src = file_get_contents($base . 'resources/views/embed.blade.php');
        $src .= "\n// ==== embed-app.js ====\n" . file_get_contents($base . 'resources/js/embed-app.js');
        $src .= "\n// ==== embed.css ====\n" . file_get_contents($base . 'resources/css/embed.css');

        return $src;
    }
}

/**
 * Combined index source for JS-content tests.
 *
 * Tests asserting index behavior must load the Blade template plus
 * the extracted scripts and stylesheet.
 */
if (!function_exists('index_source')) {
    function index_source(): string
    {
        $base = __DIR__ . '/../';
        $src = file_get_contents($base . 'resources/views/index.blade.php');
        $src .= "\n// ==== index-app.js ====\n" . file_get_contents($base . 'resources/js/index-app.js');
        $src .= "\n// ==== saved-views.js ====\n" . file_get_contents($base . 'resources/js/saved-views.js');
        $src .= "\n// ==== index.css ====\n" . file_get_contents($base . 'resources/css/index.css');

        return $src;
    }
}


// Shim Laravel's config() helper used by lib classes
if (!function_exists('config')) {
    function config($key = null, $default = null) {
        static $cfg = null;
        if ($cfg === null) {
            $cfg = [
                'weathermapng.default_width' => 800,
                'weathermapng.default_height' => 600,
                'weathermapng.colors.link_normal' => '#28a745',
                'weathermapng.colors.link_warning' => '#ffc107',
                'weathermapng.colors.link_critical' => '#dc3545',
                'weathermapng.colors.node_down' => '#dc3545',
                'weathermapng.colors.node_unknown' => '#6c757d',
                'weathermapng.rendering.link_width' => 2,
            ];
        }
        // Laravel setter form: config(['key' => value]) writes and returns null.
        if (is_array($key)) {
            foreach ($key as $k => $v) {
                $cfg[$k] = $v;
            }
            return null;
        }
        if ($key === null) return $cfg;
        return $cfg[$key] ?? $default;
    }
}

// Shim Laravel's auth() helper used by Settings::authorize()
// auth() returns a Guard; auth()->user() returns the authenticated User (or null).
if (!function_exists('auth')) {
    function auth(?string $guard = null): ?object {
        $user = $GLOBALS['__test_auth_resolver'] ? ($GLOBALS['__test_auth_resolver'])() : null;
        return new class($user) {
            private $user;
            public function __construct($user) { $this->user = $user; }
            public function user() { return $this->user; }
        };
    }
}

// Stub Illuminate\Foundation\Auth\User so the type-hint in Settings::authorize()
// resolves in standalone PHPUnit (real class only exists in the LibreNMS container).
if (!class_exists('Illuminate\Foundation\Auth\User')) {
    class SettingsTestStubUser
    {
        private array $attrs;
        public function __construct(array $attrs = []) { $this->attrs = $attrs; }
        public function hasRole(string $role): bool { return ($this->attrs['role'] ?? null) === $role; }
        public function hasGlobalAdmin(): bool { return ($this->attrs['role'] ?? null) === 'admin'; }
        public function isAdmin(): bool { return ($this->attrs['role'] ?? null) === 'admin'; }
    }
    class_alias(SettingsTestStubUser::class, 'Illuminate\Foundation\Auth\User');
}

// Shim Laravel facade application so Log/Cache facades work in standalone tests
if (class_exists('Illuminate\Support\Facades\Facade') && class_exists('Illuminate\Container\Container')) {
    $container = new Illuminate\Container\Container();
    $logger = new \Psr\Log\NullLogger();
    $container->instance('log', $logger);
    $container->instance(\Psr\Log\LoggerInterface::class, $logger);
    $cacheRepo = new class {
        private array $store = [];
        public function remember($key, $ttl, $callback) { return $callback(); }
        public function get($key) { return $this->store[$key] ?? null; }
        public function put($key, $value, $ttl = null) { $this->store[$key] = $value; }
        public function forget($key) { unset($this->store[$key]); }
        public function flush() { $this->store = []; }
    };
    $container->instance('cache', $cacheRepo);
    $container->instance('cache.store', $cacheRepo);
    Illuminate\Support\Facades\Facade::setFacadeApplication($container);
}
