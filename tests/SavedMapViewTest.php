<?php

namespace LibreNMS\Plugins\WeathermapNG\Tests;

use LibreNMS\Plugins\WeathermapNG\Services\SavedMapView;
use PHPUnit\Framework\TestCase;

class SavedMapViewTest extends TestCase
{
    public function testPreferencesRoundTripAllSortModesAndLiteralText(): void
    {
        foreach (SavedMapView::SORTS as $sort) {
            foreach ([true, false] as $favorites) {
                $view = new SavedMapView('NOC 🌍', '東京 "Core" / \\', 'tag-1', $favorites, $sort);
                $value = json_decode($view->encode(), true, 512, JSON_THROW_ON_ERROR);
                $this->assertEquals($view, SavedMapView::decode($value));
            }
        }
    }

    public function testLimitCountsCharactersIncludingEscapes(): void
    {
        $encode = fn (string $query) => (new SavedMapView('WAN', $query, '', false, 'links-desc'))->encode();
        $remaining = 128 - mb_strlen($encode(''));
        $search = str_repeat('界', $remaining);
        $this->assertSame(128, mb_strlen($encode($search)));
        $this->assertNull($encode($search . 'a'));
        $this->assertNull($encode(str_repeat('"', $remaining)));
    }

    public function testMalformedPreferencesAreIgnored(): void
    {
        foreach ([
            null, false, 'invalid', [], ['x', 'y'], ['name' => 'invalid', '', '', true, 'name-asc'],
            [' ', '', '', false, 'name-asc'], ['x', [], '', false, 'name-asc'],
            ['x', '', null, false, 'name-asc'], ['x', '', '', 'false', 'name-asc'],
            ['x', '', '', true, 'unknown'], ['x', '', '', false, 'links-desc', 1],
        ] as $value) {
            $this->assertNull(SavedMapView::decode($value));
        }
    }
}
