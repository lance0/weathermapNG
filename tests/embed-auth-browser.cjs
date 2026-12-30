// Run after quick-install.sh against the disposable docker-compose.dev.yml stack.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const base = process.argv[2] || 'http://localhost:8000';
const php = code => execFileSync('docker', ['exec', '-u', 'librenms', 'librenms-dev', 'php', '-r', `
    require '/opt/librenms/vendor/autoload.php';
    $app = require '/opt/librenms/bootstrap/app.php';
    $app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
    ${code}
`], { encoding: 'utf8' });

async function checkEmbedLayout(page, id) {
    const original = page.viewportSize();
    const url = `${base}/plugin/WeathermapNG/embed/${id}?sse=0`;
    await page.goto(url);
    await page.locator('#breadcrumb-bar').waitFor();
    // Exercise a title wider than a phone and the dynamically inserted zoom buttons.
    await page.locator('.embed-nav-title').evaluate(el => { el.textContent = 'West coast network '.repeat(10); });
    for (const width of [340, 480, 481, 640, 768, 851, 1024, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        await page.waitForFunction(width => document.getElementById('map-canvas').width === width, width);
        const [nav, crumbs, controls, mini, map, overlay] = await Promise.all(
            ['nav-bar', 'breadcrumb-bar', 'controls', 'minimap', 'map-canvas', 'overlay-canvas']
                .map(selector => page.locator('#' + selector).boundingBox())
        );
        assert.ok(nav.y + nav.height <= crumbs.y && crumbs.y + crumbs.height <= controls.y,
            'navigation, breadcrumbs and controls are separate at ' + width);
        assert.equal(!!mini, width > 480);
        if (mini) assert.ok(controls.x + controls.width <= mini.x, 'minimap clears toolbar at ' + width);
        assert.deepEqual(map, { x: 0, y: 0, width, height: 800 });
        assert.deepEqual(overlay, map);
        const exportButton = await page.locator('#map-export').boundingBox();
        assert.ok(exportButton.x + exportButton.width <= width);
    }

    await page.setViewportSize({ width: 340, height: 650 });
    const settings = page.locator('#viz-settings');
    await settings.click();
    const panel = await page.locator('#viz-menu').boundingBox();
    assert.ok(panel && panel.x >= 0 && panel.x + panel.width <= 340, 'settings open on first click and fit');
    await page.locator('#particle-density').click();
    assert.equal(await settings.getAttribute('aria-expanded'), 'true');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#viz-menu').isVisible(), false);

    await page.goto(url + '&kiosk=1');
    await page.locator('#breadcrumb-bar').waitFor();
    assert.equal(await page.locator('#minimap').isVisible(), false);
    await page.locator('#controls').waitFor({ state: 'hidden', timeout: 8000 });
    assert.equal(await page.locator('#breadcrumb-bar').isVisible(), false);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#breadcrumb-bar').isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#breadcrumb-bar').isVisible(), false);
    assert.equal(await page.locator('#controls').isVisible(), false);
    await page.setViewportSize(original);
    console.log('PASS: responsive embed toolbar, minimap, breadcrumbs, settings and kiosk visibility');
}

// Exercise the same two-node map through both real Blade entry points.
async function checkExports(page, id, editor) {
    const { readFileSync } = require('node:fs');
    const { decodePng } = require('./screenshot-compare.cjs');
    const dialog = page.locator('.wmng-export');
    const open = () => page.locator('#map-export').click();
    const choose = (field, value) => dialog.locator(`select[name="${field}"]`).selectOption(value);
    const submit = () => dialog.locator('[type=submit]').click();
    async function download(extension) {
        const [file] = await Promise.all([page.waitForEvent('download'), submit()]);
        assert.equal(file.suggestedFilename(), `weathermap-${id}.${extension}`);
        return file.path();
    }

    if (editor) {
        await page.evaluate(() => {
            S.nodes[0].label = 'Unsaved <A> & B';
            S.nodes[0].status = 'down';
            S.viewScale = 2;
            S.viewOffsetX = -80;
            S.viewOffsetY = -40;
            renderEditor();
        });
    }
    if (editor) {
        await page.fill('#map-width', '5000');
        await page.fill('#map-height', '4000');
        await open();
        await choose('resolution', '4');
        assert.equal(await dialog.locator('[type=submit]').isDisabled(), true);
        await page.keyboard.press('Escape');
        await page.fill('#map-width', '1173');
        await page.fill('#map-height', '641');
    }
    await open();
    await choose('format', 'svg');
    const warning = dialog.locator('.wmng-export-warning');
    assert.equal(await warning.isVisible(), false, 'full map SVG needs no crop warning');
    await choose('area', 'view');
    assert.equal(await warning.isVisible(), true);
    assert.match(await warning.innerText(), /off-screen nodes and labels/);
    await choose('format', 'png');
    assert.equal(await warning.isVisible(), false, 'viewport PNG omits off-screen content');
    await choose('format', 'svg');
    assert.equal(await warning.isVisible(), true);
    const svg = readFileSync(await download('svg'), 'utf8');
    assert.match(svg, /<g id="links">\s*<path/);
    if (editor) {
        assert.match(svg, /<circle[^>]+fill="#dc3545"/);
        assert.match(svg, /Unsaved &lt;A&gt; &amp; B/);
        assert.match(svg, /viewBox="40 20 586.5 320.5"/);
    }

    await open();
    await choose('area', 'full');
    assert.equal(await warning.isVisible(), false);
    await choose('format', 'png');
    const factor = editor ? 2 : 4;
    await choose('resolution', String(factor));
    const image = decodePng(await download('png'));
    assert.deepEqual([image.width, image.height], [1173 * factor, 641 * factor]);
    const center = (150 * factor * image.width + 100 * factor) * 4;
    assert.equal(image.pixels[center + 3], 255, 'opaque first node');
    assert.ok(image.pixels.slice(center, center + 3).some(channel => channel < 200), 'first node is visible');

    await open();
    await choose('format', 'pdf');
    await choose('pages', editor ? '2' : '1');
    const [preview] = await Promise.all([page.waitForEvent('popup'), submit()]);
    const boxes = await preview.locator('svg').evaluateAll(items => items.map(el => el.getAttribute('viewBox')));
    assert.deepEqual(boxes, editor ? [
        '0 0 586.5 320.5', '586.5 0 586.5 320.5',
        '0 320.5 586.5 320.5', '586.5 320.5 586.5 320.5',
    ] : ['0 0 1173 641']);
    const pdf = await preview.pdf({ preferCSSPageSize: true });
    assert.equal((pdf.toString('latin1').match(/\/Type\s*\/Page\b/g) || []).length, boxes.length);
    await preview.close();
    console.log(`PASS: ${editor ? 'editor' : 'embed'} viewport SVG, ${factor}× PNG and ${boxes.length}-page PDF`);
}

(async () => {
    const fixture = JSON.parse(php(`
        $tag = bin2hex(random_bytes(6));
        $password = bin2hex(random_bytes(16));
        $user = new App\\Models\\User(['username' => 'wmng-browser-' . $tag, 'auth_type' => 'mysql', 'enabled' => true]);
        $user->setPassword($password);
        $user->save();
        $user->assignRole('admin');
        $map = LibreNMS\\Plugins\\WeathermapNG\\Models\\Map::create(['name' => 'wmng-browser-' . $tag]);
        $child = app(LibreNMS\\Plugins\\WeathermapNG\\Services\\MapService::class)->createMap(['name' => 'wmng-browser-' . $tag . '-child', 'width' => 1013, 'height' => 619]);
        $child->update(['parent_map_id' => $map->id]);
        Illuminate\\Support\\Facades\\DB::table(LibreNMS\\Plugins\\WeathermapNG\\Support\\MapStorage::table('wmng_maps'))->where('id', $child->id)->update(['width' => 1173, 'height' => 641]);
        $legacy = LibreNMS\\Plugins\\WeathermapNG\\Models\\Map::forceCreate(['name' => 'wmng-browser-' . $tag . '-legacy', 'width' => 1173, 'height' => 641, 'options' => ['background' => '#ffffff']]);
        $a = LibreNMS\\Plugins\\WeathermapNG\\Models\\Node::create(['map_id' => $legacy->id, 'meta' => ['interface_id' => 77], 'label' => 'Legacy A', 'x' => 100, 'y' => 150]);
        $b = LibreNMS\\Plugins\\WeathermapNG\\Models\\Node::create(['map_id' => $legacy->id, 'label' => 'Legacy B', 'x' => 200, 'y' => 150]);
        Illuminate\\Support\\Facades\\DB::table(LibreNMS\\Plugins\\WeathermapNG\\Support\\MapStorage::table('wmng_links'))->insert(['map_id' => $legacy->id, 'src_node_id' => $a->id, 'dst_node_id' => $b->id, 'bandwidth_bps' => 123456]);
        LibreNMS\\Plugins\\WeathermapNG\\Models\\Node::create(['map_id' => $map->id, 'label' => 'Browser fixture', 'x' => 100, 'y' => 100, 'meta' => ['sub_map_id' => $child->id]]);
        LibreNMS\\Plugins\\WeathermapNG\\Models\\Node::create(['map_id' => $child->id, 'label' => 'Child fixture', 'x' => 100, 'y' => 100]);
        $devices = [];
        foreach ([['Legacy A', 12.25, 0], ['Legacy B', 27, 100]] as [$label, $rtt, $loss]) {
            $device = Illuminate\\Support\\Facades\\DB::table('devices')->insertGetId([
                'hostname' => 'ping-' . $tag . '-' . count($devices) . '.invalid', 'status_reason' => '', 'disabled' => 1,
            ]);
            $devices[] = $device;
            Illuminate\\Support\\Facades\\DB::table('device_stats')->insert([
                'device_id' => $device, 'ping_last_timestamp' => now(), 'ping_rtt_last' => $rtt, 'ping_loss_last' => $loss,
            ]);
            $legacy->nodes()->where('label', $label)->update(['device_id' => $device]);
        }
        // A TIMESTAMP is displayed in the connection's time zone, which may differ from PHP.
        Illuminate\\Support\\Facades\\DB::statement("SET time_zone = '+05:30'");
        $oid = Illuminate\\Support\\Facades\\DB::table('customoids')->insertGetId([
            'device_id' => $devices[0], 'customoid_descr' => 'Fan speed', 'customoid_unit' => 'rpm',
            'customoid_passed' => 1, 'customoid_current' => 2500,
        ]);
        $reading = LibreNMS\\Plugins\\WeathermapNG\\Services\\CustomOidMetrics::forNodes([
            (object) ['id' => 1, 'device_id' => $devices[0], 'meta' => ['custom_oid' => ['id' => $oid, 'label' => 'Fan']]],
        ]);
        echo json_encode(['reading' => $reading[1]['value'] ?? null, 'oid' => $oid, 'devices' => $devices, 'map' => $map->id, 'child' => $child->id, 'legacy' => $legacy->id, 'user' => $user->user_id, 'username' => $user->username, 'password' => $password, 'token' => config('weathermapng.security.embed_token')]);
    `));
    let browser;
    try {
        assert.equal(fixture.reading, 2500, 'Fresh OID in a different SQL time zone');
        browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
        const context = await browser.newContext();
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        await page.goto(`${base}/plugin/WeathermapNG/embed/${fixture.map}?interval=1&max=5`);
        assert.ok(new URL(page.url()).pathname.endsWith('/login'));
        await page.locator('[name=username]').fill(fixture.username);
        await page.locator('[name=password]').fill(fixture.password);
        await Promise.all([
            page.waitForURL(url => !url.pathname.endsWith('/login')),
            page.locator('button[type=submit]').click(),
        ]);
        assert.ok(new URL(page.url()).pathname.endsWith(`/embed/${fixture.map}`));
        await checkEmbedLayout(page, fixture.child);
        assert.equal((await page.goto(`${base}/plugin/WeathermapNG`)).status(), 200);
        // Chromium can evict response bodies across navigation. Check the actual
        // editor request and loaded graph, then read saved JSON through the API.
        const editorData = page.waitForResponse(r => r.url().endsWith(`/api/maps/${fixture.child}/json`));
        await page.goto(`${base}/plugin/WeathermapNG/editor/${fixture.child}`);
        assert.equal((await editorData).status(), 200);
        await page.waitForFunction(() => window.WMNG?.EditorState?.mapDataLoaded);
        assert.deepEqual(await page.evaluate(() => WMNG.EditorState.nodes.map(n => n.label)), ['Child fixture']);
        const saved = page.waitForResponse(r => r.url().endsWith(`/api/maps/${fixture.child}/save`));
        await page.locator('[onclick="saveMap()"]').click();
        assert.equal((await saved).status(), 200);
        const savedMap = await (await context.request.get(`${base}/plugin/WeathermapNG/api/maps/${fixture.child}/json`)).json();
        assert.equal(savedMap.id, fixture.child);
        assert.deepEqual(savedMap.nodes.map(n => n.label), ['Child fixture']);
        console.log('PASS: browser login, index, editor JSON load, and save preserve map content');

        for (const [id, width, height] of [[fixture.legacy, 1173, 641], [fixture.child, 1013, 619]]) {
            const api = `${base}/plugin/WeathermapNG/api/maps/${id}`;
            const before = await (await context.request.get(`${api}/json`)).json();
            assert.deepEqual([before.width, before.height], [width, height]);
            await page.goto(`${base}/plugin/WeathermapNG/editor/${id}`);
            await page.waitForFunction(() => window.WMNG?.EditorState?.mapDataLoaded);
            assert.equal(await page.locator('#map-width').inputValue(), String(width));
            assert.equal(await page.locator('#map-height').inputValue(), String(height));
            assert.deepEqual(await page.evaluate(() => [WMNG.EditorState.mapWidth, WMNG.EditorState.mapHeight]), [width, height]);
            const csrf = await page.evaluate(() => getCsrfToken());
            const versionResponse = await context.request.post(`${api}/versions`, {
                headers: { 'X-CSRF-TOKEN': csrf, 'Accept': 'application/json' },
                data: { name: 'Dimensions before save', description: 'Browser regression' },
            });
            assert.equal(versionResponse.status(), 201);
            const version = (await versionResponse.json()).version;
            assert.deepEqual([version.config_snapshot.map.width, version.config_snapshot.map.height], [width, height]);
            const savedDimensions = page.waitForResponse(r => r.url().endsWith(`/api/maps/${id}/save`));
            await page.locator('[onclick="saveMap()"]').click();
            assert.equal((await savedDimensions).status(), 200);
            const after = await (await context.request.get(`${api}/json`)).json();
            assert.deepEqual([after.width, after.height], [width, height]);
            const graph = data => ({
                nodes: data.nodes.map(n => [n.label, n.x, n.y]).sort((a, b) => a[0].localeCompare(b[0])),
                links: data.links.map(l => [
                    data.nodes.find(n => n.id === l.src).label,
                    data.nodes.find(n => n.id === l.dst).label,
                    l.bandwidth_bps,
                ]),
            });
            assert.deepEqual(graph(after), graph(before));
            const historical = await (await context.request.get(`${base}/plugin/WeathermapNG/api/versions/${version.id}`)).json();
            assert.deepEqual(historical.snapshot, version.config_snapshot);
            await page.reload();
            await page.waitForFunction(() => window.WMNG?.EditorState?.mapDataLoaded);
            assert.equal(await page.locator('#map-width').inputValue(), String(width));
            assert.equal(await page.locator('#map-height').inputValue(), String(height));
        }
        console.log('PASS: legacy dimensions and modern options survive editor save/reload and version capture');

        await page.goto(`${base}/plugin/WeathermapNG/editor/${fixture.legacy}`);
        await page.waitForFunction(() => window.WMNG?.EditorState?.mapDataLoaded);
        const openMetric = async () => {
            await page.locator('.node-list-item').filter({ hasText: 'Legacy A' }).click();
            await page.locator('#node-oid-panel summary').click();
            await page.waitForFunction(() => !document.querySelector('#node-oid').disabled);
        };
        await openMetric();
        await page.selectOption('#node-oid', String(fixture.oid));
        assert.equal(await page.inputValue('#node-oid-label'), 'Fan speed');
        assert.equal(await page.inputValue('#node-oid-unit'), 'rpm');
        await page.fill('#node-oid-label', 'Fan <A>');
        await page.fill('#node-oid-unit', 'krpm');
        await page.fill('#node-oid-scale', '0.001');
        const applied = page.waitForResponse(r => r.request().method() === 'PATCH' && r.url().includes('/node/'));
        await page.getByRole('button', { name: 'Apply node changes' }).click();
        assert.equal((await applied).status(), 200);
        const persisted = await (await context.request.get(`${base}/plugin/WeathermapNG/api/maps/${fixture.legacy}/json`)).json();
        const patched = persisted.nodes.find(node => node.label === 'Legacy A');
        assert.equal(patched.meta.interface_id, 77, 'Applying a metric must preserve the saved interface');
        assert.equal(patched.meta.custom_oid.id, fixture.oid);
        const metricSave = page.waitForResponse(r => r.url().endsWith(`/api/maps/${fixture.legacy}/save`));
        await page.locator('[onclick="saveMap()"]').click();
        assert.equal((await metricSave).status(), 200);
        await page.reload();
        await page.waitForFunction(() => window.WMNG?.EditorState?.mapDataLoaded);
        await openMetric();
        assert.equal(await page.inputValue('#node-prop-interface'), '77');
        assert.equal(await page.inputValue('#node-oid'), String(fixture.oid));
        assert.equal(await page.inputValue('#node-oid-scale'), '0.001');
        await checkExports(page, fixture.legacy, true);
        await page.goto(`${base}/plugin/WeathermapNG/embed/${fixture.legacy}?sse=0`);
        await checkExports(page, fixture.legacy, false);
        const pingUrl = `${base}/plugin/WeathermapNG/embed/${fixture.legacy}?sse=0&interval=1&graphs=0`;
        await page.goto(pingUrl);
        const hover = async x => {
            const point = await page.evaluate(x => {
                const rect = canvas.getBoundingClientRect();
                return [rect.left + viewOffsetX + x * viewScale, rect.top + viewOffsetY + 150 * viewScale];
            }, x);
            await page.mouse.move(...point);
            return page.locator('#tooltip').innerText();
        };
        assert.match(await hover(100), /Poller to device: RTT 12.25 ms · Loss 0%/);
        assert.match(await page.locator('#tooltip').innerText(), /Fan <A>: 2\.5 krpm/);
        php(`Illuminate\\Support\\Facades\\DB::table('customoids')->where('customoid_id', ${fixture.oid})
            ->update(['customoid_current' => 0]);`);
        await page.waitForFunction(() => document.querySelector('#tooltip').innerText.includes('Fan <A>: 0 krpm'));
        const linkTooltip = await hover(150);
        assert.match(linkTooltip, /Legacy A: RTT 12.25 ms · Loss 0%/);
        assert.match(linkTooltip, /Legacy B: Loss 100%/);
        assert.doesNotMatch(linkTooltip, /27 ms/);
        php(`Illuminate\\Support\\Facades\\DB::table('device_stats')->where('device_id', ${fixture.devices[0]})
            ->update(['ping_loss_last' => 2.5]);`);
        await page.waitForFunction(() => mapData.nodes.some(n => n.metrics?.packet_loss_pct === 2.5));
        // Keep the pointer still through polling and SSE so a mousemove cannot mask stale text.
        const tooltip = page.locator('#tooltip');
        assert.match(await tooltip.innerText(), /Legacy A: RTT 12.25 ms · Loss 2.5%/);
        await page.goto(pingUrl.replace('sse=0', 'sse=1') + '&max=5');
        await page.waitForFunction(() => currentTransport === 'sse');
        assert.match(await hover(100), /RTT 12.25 ms · Loss 2.5%/);
        php(`Illuminate\\Support\\Facades\\DB::table('device_stats')->where('device_id', ${fixture.devices[0]})
            ->update(['ping_last_timestamp' => now()->subHour()]);
            Illuminate\\Support\\Facades\\DB::table('customoids')->where('customoid_id', ${fixture.oid})
                ->update(['lastupdate' => now()->subHour()]);`);
        await page.waitForFunction(() => mapData.nodes.every(n => n.metrics?.latency_ms === null && !n.metrics.custom_oid));
        assert.match(await tooltip.innerText(), /Legacy A/);
        assert.doesNotMatch(await tooltip.innerText(), /Poller to device|Loss|RTT|Fan <A>/);
        console.log('PASS: custom OID picker, save/reload, scale, zero reading and expiry');
        assert.match(await hover(150), /Legacy B: Loss 100%/);
        await page.locator('#map-canvas').dispatchEvent('mouseleave');
        await tooltip.waitFor({ state: 'hidden' });
        php(`Illuminate\\Support\\Facades\\DB::table('customoids')->where('customoid_id', ${fixture.oid})
            ->update(['lastupdate' => now()]);`);
        await page.goto(pingUrl + '&metrics=0');
        assert.doesNotMatch(await hover(100), /Fan <A>/);
        assert.doesNotMatch(await hover(150), /Poller to device|Loss|RTT/);
        console.log('PASS: initial ICMP stats, endpoint tooltips, total loss, polling, SSE expiry and metrics toggle');

        const live = page.waitForResponse(r => r.url().includes(`/api/maps/${fixture.map}/live`));
        await page.goto(`${base}/plugin/WeathermapNG/embed/${fixture.map}?sse=0&interval=1`);
        assert.equal((await live).status(), 200);
        assert.equal(await page.evaluate(() => WMNG.EmbedConfig.embedToken), null);
        console.log('PASS: session viewer polls without an embed token');

        const tokenContext = await browser.newContext();
        const tokenPage = await tokenContext.newPage();
        tokenPage.on('pageerror', error => errors.push(error.message));
        const url = `${base}/plugin/WeathermapNG/embed/${fixture.map}?token=${encodeURIComponent(fixture.token)}&interval=1&max=5`;
        // Observe both promises even if navigation fails, so closing the page
        // can't produce an unhandled rejection before fixture cleanup.
        const [appStream] = await Promise.all([
            tokenPage.waitForResponse(r => r.url().includes(`/api/maps/${fixture.map}/sse`)),
            tokenPage.goto(url).then(response => assert.equal(response.status(), 200)),
        ]);
        assert.equal(appStream.status(), 200);
        assert.equal(new URL(appStream.url()).searchParams.get('token'), fixture.token);
        await tokenPage.waitForFunction(() => currentTransport === 'sse' && mapData.nodes.length > 0);
        const stream = await tokenPage.evaluate(() => new Promise((resolve, reject) => {
            const events = new EventSource(embedUrl(`${baseUrl}/plugin/WeathermapNG/api/maps/${mapId}/sse?interval=1&max=5`));
            const timer = setTimeout(() => { events.close(); reject(new Error('SSE timed out')); }, 10000);
            events.onmessage = event => { clearTimeout(timer); events.close(); resolve(JSON.parse(event.data)); };
            events.onerror = () => { clearTimeout(timer); events.close(); reject(new Error('SSE rejected')); };
        }));
        assert.ok(Object.keys(stream.nodes).length > 0);
        const jsonResponse = tokenPage.waitForResponse(r => r.url().includes(`/api/maps/${fixture.map}/json`));
        await tokenPage.evaluate(() => fetchMapData());
        assert.equal((await jsonResponse).status(), 200);
        await tokenPage.evaluate(child => navigateToSubMap(child), fixture.child);
        await tokenPage.waitForURL(url => url.pathname.endsWith(`/embed/${fixture.child}`));
        assert.equal(new URL(tokenPage.url()).searchParams.get('token'), fixture.token);
        await tokenPage.locator('[data-crumb-id]').first().click();
        await tokenPage.waitForURL(url => url.pathname.endsWith(`/embed/${fixture.map}`));
        console.log('PASS: anonymous token viewer renders, refreshes JSON, streams live data, and navigates nested maps');

        await tokenPage.goto(url + '&sse=0&kiosk=1&cycle=5');
        await tokenPage.waitForURL(next => next.pathname.endsWith(`/embed/${fixture.child}`), { timeout: 15000 });
        assert.equal(new URL(tokenPage.url()).searchParams.get('token'), fixture.token);
        const tokenLive = tokenPage.waitForResponse(r => r.url().includes(`/api/maps/${fixture.child}/live`));
        await tokenPage.locator('#kiosk-exit').click();
        await tokenPage.waitForURL(next => !next.searchParams.has('kiosk'));
        assert.equal(new URL(tokenPage.url()).searchParams.get('token'), fixture.token);
        assert.equal((await tokenLive).status(), 200);
        assert.equal((await tokenContext.request.get(`${base}/plugin/WeathermapNG/api/maps/${fixture.map}/json?token=invalid`)).status(), 401);
        assert.deepEqual(errors, []);
        console.log('PASS: token polling, kiosk cycling/exit, invalid-token denial, and no browser script errors');
    } finally {
        await browser?.close();
        php(`
            foreach ([${fixture.legacy}, ${fixture.child}, ${fixture.map}] as $id) {
                $map = LibreNMS\\Plugins\\WeathermapNG\\Models\\Map::findOrFail($id);
                $map->links()->delete();
                LibreNMS\\Plugins\\WeathermapNG\\Models\\MapVersion::where('map_id', $id)->delete();
                $map->nodes()->delete();
                $map->delete();
            }
            Illuminate\\Support\\Facades\\DB::table('customoids')->where('customoid_id', ${fixture.oid})->delete();
            Illuminate\\Support\\Facades\\DB::table('devices')->whereIn('device_id', [${fixture.devices.join(',')}])->delete();
            App\\Models\\User::findOrFail(${fixture.user})->delete();
        `);
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
