// Fetch on demand so opening the map index never waits for user preferences.
window.WMNG.initSavedViews = function ({ url, csrf, sortOptions, read, apply }) {
    const dialog = document.getElementById('saved-views');
    const form = document.getElementById('save-view-form');
    const name = document.getElementById('view-name');
    const save = form.querySelector('button[type=submit]');
    const list = document.getElementById('saved-views-list');
    const status = document.getElementById('saved-views-status');
    const error = document.getElementById('saved-views-error');
    const content = document.getElementById('saved-views-content');
    const confirmation = document.getElementById('delete-view-confirmation');
    const cancel = document.getElementById('cancel-delete-view');
    const sortLabels = new Map(Array.from(sortOptions, option => [option.value, option.text]));
    let views = null;
    let busy = false;
    let pendingDelete = null;

    function summary(view) {
        return [
            view.search && '“' + view.search + '”',
            view.tag && '#' + view.tag,
            view.favorites ? 'Favorites only' : 'All maps',
            sortLabels.get(view.sort),
        ].filter(Boolean).join(' · ');
    }

    function render() {
        list.replaceChildren();
        views.sort((a, b) => a.name.localeCompare(b.name));
        for (const view of views) {
            const row = document.createElement('li');
            row.className = 'view-row';
            const select = document.createElement('button');
            select.type = 'button';
            select.className = 'btn apply-view';
            select.textContent = view.name;
            const details = document.createElement('small');
            details.textContent = summary(view);
            select.append(details);
            select.addEventListener('click', () => {
                apply(view);
                dialog.close();
            });

            const remove = document.createElement('button');
            remove.type = 'button';
            remove.className = 'btn btn-link';
            remove.textContent = 'Delete';
            remove.setAttribute('aria-label', 'Delete view ' + view.name);
            remove.addEventListener('click', () => {
                pendingDelete = { view, remove };
                document.getElementById('delete-view-prompt').textContent = 'Delete saved view “' + view.name + '”?';
                content.hidden = true;
                confirmation.hidden = false;
                cancel.focus();
            });
            row.append(select, remove);
            list.append(row);
        }
    }

    function dismissConfirmation() {
        confirmation.hidden = true;
        content.hidden = false;
        pendingDelete = null;
    }

    function cancelDelete() {
        const { remove } = pendingDelete;
        dismissConfirmation();
        remove.focus();
    }

    cancel.addEventListener('click', cancelDelete);
    dialog.addEventListener('cancel', event => {
        if (!pendingDelete) return;
        event.preventDefault();
        cancelDelete();
    });
    dialog.addEventListener('close', dismissConfirmation);
    document.getElementById('confirm-delete-view').addEventListener('click', () => {
        const { view } = pendingDelete;
        dismissConfirmation();
        name.focus();
        request('DELETE', view);
    });

    async function request(method, view) {
        if (busy) return;
        busy = true;
        error.textContent = '';
        status.textContent = method === 'GET' ? 'Loading saved views…' : 'Updating saved views…';
        list.inert = true;
        save.disabled = true;
        name.readOnly = method === 'POST';
        try {
            const response = await fetch(method === 'DELETE' ? url + '/' + view.id : url, {
                method,
                headers: {
                    'Accept': 'application/json',
                    'Content-Type': 'application/json',
                    'X-CSRF-TOKEN': csrf(),
                },
                body: method === 'POST' ? JSON.stringify(view) : undefined,
            });
            status.textContent = '';
            if (!response.ok) {
                if (response.status === 422) {
                    error.textContent = (await response.json()).message;
                    name.focus();
                } else if (response.status === 401 || response.status === 419) {
                    error.textContent = 'Your session expired. Reload the page to sign in again.';
                } else {
                    error.textContent = 'Saved views are unavailable. Reopen the dialog to refresh.';
                }
                return;
            }
            const data = await response.json();
            if (method === 'GET') {
                views = data.views;
                if (!views.length) status.textContent = 'No saved views yet.';
            } else if (method === 'POST') {
                views.push(data.view);
                form.reset();
                status.textContent = 'View saved.';
            } else {
                views = views.filter(item => item.id !== view.id);
                status.textContent = 'View deleted.';
            }
            render();
        } catch {
            status.textContent = '';
            error.textContent = 'Could not reach saved views. Reopen the dialog to try again.';
        } finally {
            list.inert = false;
            save.disabled = !views;
            name.readOnly = false;
            busy = false;
        }
    }

    document.getElementById('open-saved-views').addEventListener('click', () => {
        document.getElementById('current-view-summary').textContent = summary(read());
        dialog.showModal();
        if (!busy) {
            views = null;
            form.reset();
            list.replaceChildren();
            request('GET');
        }
    });
    document.getElementById('close-saved-views').addEventListener('click', () => dialog.close());
    form.addEventListener('submit', event => {
        event.preventDefault();
        request('POST', { ...read(), name: name.value.trim() });
    });
};
