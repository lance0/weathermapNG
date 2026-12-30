<?php

namespace LibreNMS\Plugins\WeathermapNG\Services;

/** One named map index filter, stored as a single LibreNMS user preference. */
final readonly class SavedMapView
{
    public const SORTS = ['name-asc', 'name-desc', 'nodes-desc', 'links-desc', 'size-desc'];

    public function __construct(
        public string $name,
        public string $search,
        public string $tag,
        public bool $favorites,
        public string $sort,
    ) {
    }

    public function encode(): ?string
    {
        // users_prefs.value is VARCHAR(128). Count the final JSON including escapes.
        $json = json_encode(
            [$this->name, $this->search, $this->tag, $this->favorites, $this->sort],
            JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR
        );

        return mb_strlen($json) <= 128 ? $json : null;
    }

    /** LibreNMS UserPref already decodes JSON. Ignore malformed or unknown formats. */
    public static function decode(mixed $value): ?self
    {
        if (!is_array($value) || !array_is_list($value) || count($value) !== 5) {
            return null;
        }

        [$name, $search, $tag, $favorites, $sort] = $value;
        if (!is_string($name) || trim($name) === '' || !is_string($search) || !is_string($tag)
            || !is_bool($favorites) || !in_array($sort, self::SORTS, true)) {
            return null;
        }

        return new self($name, $search, $tag, $favorites, $sort);
    }
}
