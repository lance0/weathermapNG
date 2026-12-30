// Use the disposable LibreNMS stack. All users and maps below belong to this run.
const assert = require('node:assert/strict');
const { randomBytes } = require('node:crypto');
const { execFileSync } = require('node:child_process');
const { chromium } = require('playwright-core');
const base = (process.argv[2] || 'http://localhost:8000') + '/plugin/WeathermapNG';
const prefix = 'wmng-views-' + randomBytes(5).toString('hex');
const php = code => execFileSync('docker', ['exec', '-u', 'librenms', 'librenms-dev', 'php', '-r', `
    require '/opt/librenms/vendor/autoload.php';
    $app = require '/opt/librenms/bootstrap/app.php';
    $app->make(Illuminate\\Contracts\\Console\\Kernel::class)->bootstrap();
    ${code}
`], { encoding: 'utf8' });

async function login(browser, user) {
    const page = await browser.newPage({ viewport: { width: 480, height: 800 } });
    await page.goto(base);
    await page.locator('[name=username]').fill(user.username);
    await page.locator('[name=password]').fill(user.password);
    await Promise.all([
        page.waitForURL(url => !url.pathname.endsWith('/login')),
        page.locator('button[type=submit]').click(),
    ]);
    await page.goto(base);
    await page.locator(`.map-card-col[data-name="${prefix}-a"]`).waitFor();
    return page;
}

const api = async (page, method = 'GET', path = '', data) => {
    const response = await page.request.fetch(base + '/api/views' + path, {
        method, data,
        headers: { Accept: 'application/json', 'X-CSRF-TOKEN': await page.locator('meta[name=csrf-token]').getAttribute('content') },
    });
    return { status: response.status(), body: await response.json() };
};

(async () => {
    const fixture = JSON.parse(php(`
        echo json_encode(Illuminate\\Support\\Facades\\DB::transaction(function () {
            $users = [];
            foreach (['a', 'b'] as $suffix) {
                $password = bin2hex(random_bytes(16));
                $user = new App\\Models\\User(['username'=>'${prefix}-'.$suffix, 'auth_type'=>'mysql', 'enabled'=>true]);
                $user->setPassword($password);
                $user->save();
                $users[] = ['id'=>$user->user_id, 'username'=>$user->username, 'password'=>$password];
            }
            $ids = [];
            foreach (['a', 'b', 'c', 'd'] as $suffix) {
                $map = LibreNMS\\Plugins\\WeathermapNG\\Models\\Map::create([
                    'name'=>'${prefix}-'.$suffix, 'title'=>'View '.$suffix,
                    'options'=>['tags'=>[$suffix === 'd' ? 'other' : '${prefix}']],
                ]);
                $ids[] = $map->id;
                if ($suffix === 'a' || $suffix === 'c') {
                    $a = $map->nodes()->create(['label'=>'A', 'x'=>20, 'y'=>20]);
                    $b = $map->nodes()->create(['label'=>'B', 'x'=>50, 'y'=>20]);
                    $map->links()->create(['src_node_id'=>$a->id, 'dst_node_id'=>$b->id]);
                }
                if ($suffix !== 'c') {
                    $map->favorites()->create(['user_id'=>$users[0]['id']]);
                }
            }
            return ['users'=>$users, 'ids'=>$ids];
        }));
    `));
    let browser;
    try {
        browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_PATH });
        const anonymous = await browser.newContext();
        const guest = await anonymous.request.get(base + '/api/views', { headers: { Accept: 'application/json' } });
        assert.equal(guest.status(), 401);
        await anonymous.close();

        const page = await login(browser, fixture.users[0]);
        const errors = [];
        page.on('pageerror', error => errors.push(error.message));
        const open = page.getByRole('button', { name: 'Saved views', exact: true });
        const dialog = page.getByRole('dialog', { name: 'Saved views' });
        const input = dialog.getByLabel('View name');
        const save = dialog.getByRole('button', { name: 'Save view', exact: true });
        const view = dialog.locator('.apply-view');
        const name = 'My <WAN> & "Core" 🌍';
        const search = page.locator('#map-search');
        const tag = page.locator('#map-tag-filter');
        const favorites = page.locator('#map-favorites-filter');
        const sort = page.locator('#map-filter');
        const visible = () => page.locator('.map-card-col:visible').evaluateAll(cards => cards.map(card => card.dataset.name));
        const total = await page.locator('.map-card-col').count();
        const reset = page.getByRole('button', { name: 'Reset view' });
        assert.equal(await reset.isVisible(), false);

        await search.fill(prefix);
        await tag.selectOption(prefix);
        await favorites.selectOption('favorites');
        await sort.selectOption('name-desc');
        assert.deepEqual(await visible(), [prefix + '-b', prefix + '-a']);
        await open.click();
        await dialog.getByText('No saved views yet.').waitFor();
        await input.fill(name);
        await input.press('Enter');
        await view.waitFor();
        assert.ok((await view.innerText()).startsWith(name));
        assert.equal(await dialog.evaluate(el => el.scrollWidth > el.clientWidth), false);
        await input.fill(name.toLowerCase());
        await save.click();
        await dialog.getByText('You already have a view with this name.').waitFor();
        await page.keyboard.press('Escape');

        const { body: { views } } = await api(page);
        assert.equal(views.length, 1);
        const { id, ...saved } = views[0];
        assert.deepEqual(saved, { name, search: prefix, tag: prefix, favorites: true, sort: 'name-desc' });
        const other = await login(browser, fixture.users[1]);
        assert.deepEqual((await api(other)).body.views, []);
        assert.equal((await api(other, 'DELETE', '/' + id)).status, 404);
        assert.equal((await api(other, 'POST', '', { ...saved, user_id: fixture.users[0].id })).status, 201);
        assert.equal((await api(other)).body.views.length, 1);
        assert.deepEqual((await api(page)).body.views, views);
        for (const invalid of [
            { name: '   ' }, { name: 'a'.repeat(41) }, { tag: ['wan'] },
            { sort: 'other' }, { favorites: 'no' }, { search: '"'.repeat(80) },
        ]) {
            const result = await api(page, 'POST', '', { ...saved, name: 'Invalid', ...invalid });
            assert.equal(result.status, 422);
        }
        assert.deepEqual((await api(page)).body.views, views, 'invalid requests leave saved views intact');

        await page.reload();
        await open.click();
        await view.focus();
        await page.keyboard.press('Enter');
        assert.equal(await search.inputValue(), prefix);
        assert.equal(await tag.inputValue(), prefix);
        assert.equal(await favorites.inputValue(), 'favorites');
        assert.equal(await sort.inputValue(), 'name-desc');
        assert.deepEqual(await visible(), [prefix + '-b', prefix + '-a']);
        assert.equal(await page.locator('#map-count').textContent(), '2 of ' + total);
        assert.equal(await page.locator('#node-count').textContent(), '2');
        assert.equal(await page.locator('#link-count').textContent(), '1');
        await reset.click();
        assert.equal(await page.locator('#map-count').textContent(), String(total));
        assert.equal(await reset.isVisible(), false);
        assert.equal(await sort.inputValue(), 'name-asc');
        assert.equal(await search.inputValue(), '');

        // Simulate the saved tag being removed from every map between visits.
        php(`LibreNMS\\Plugins\\WeathermapNG\\Models\\Map::whereIn('id',${JSON.stringify(fixture.ids)})->update(['options'=>'{}']);`);
        await page.reload();
        await open.click();
        await view.click();
        assert.deepEqual(await visible(), []);
        assert.equal(await page.locator('#node-count').textContent(), '0');
        assert.equal(await page.locator('#link-count').textContent(), '0');
        assert.equal(await tag.inputValue(), prefix);
        await page.locator('#clear-map-filters').click();
        assert.equal(await tag.inputValue(), '');
        assert.ok((await visible()).includes(prefix + '-a'));

        await open.click();
        const remove = dialog.getByRole('button', { name: 'Delete view ' + name });
        const cancel = dialog.getByRole('button', { name: 'Cancel' });
        await remove.click();
        await dialog.getByText('Delete saved view “' + name + '”?', { exact: true }).waitFor();
        assert.ok(await cancel.evaluate(button => button.matches(':focus')));
        await page.keyboard.press('Escape');
        assert.ok(await remove.evaluate(button => button.matches(':focus')));
        await remove.click();
        await cancel.click();
        assert.ok(await remove.evaluate(button => button.matches(':focus')));
        await remove.click();
        await dialog.getByRole('button', { name: 'Close saved views' }).click();
        await open.click();
        await view.waitFor();
        assert.equal(await cancel.isVisible(), false);
        assert.deepEqual((await api(page)).body.views, views);
        await remove.click();
        await dialog.getByRole('button', { name: 'Delete view', exact: true }).click();
        await dialog.getByText('View deleted.').waitFor();
        assert.ok(await input.evaluate(field => field.matches(':focus')));
        assert.deepEqual((await api(page)).body.views, []);
        assert.equal((await api(other)).body.views.length, 1);

        const defaults = { name: 'Default', sort: 'name-asc', favorites: false };
        const concurrent = await Promise.all([api(page, 'POST', '', defaults), api(page, 'POST', '', defaults)]);
        assert.deepEqual(concurrent.map(result => result.status).sort(), [201, 422]);
        assert.deepEqual((await api(page)).body.views.map(v => [v.search, v.tag, v.favorites]), [['', '', false]]);
        for (let i = 1; i < 20; i++) {
            assert.equal((await api(page, 'POST', '', { ...defaults, name: 'View ' + i })).status, 201);
        }
        assert.equal((await api(page, 'POST', '', { ...defaults, name: 'Over limit' })).status, 422);
        assert.equal((await api(page)).body.views.length, 20);
        assert.deepEqual(errors, []);
        console.log('PASS: non-admin view save, reload, filters, sorting, missing tag, account isolation and delete');
    } finally {
        await browser?.close();
        php(`
            LibreNMS\\Plugins\\WeathermapNG\\Models\\Map::whereIn('id',${JSON.stringify(fixture.ids)})->delete();
            foreach (${JSON.stringify(fixture.users.map(user => user.id))} as $id) {
                $user = App\\Models\\User::findOrFail($id);
                $user->preferences()->delete();
                $user->delete();
            }
        `);
    }
})().catch(error => { console.error(error); process.exitCode = 1; });
