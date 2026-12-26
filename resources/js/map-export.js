// Shared by the editor and embed. Each click captures one immutable SVG snapshot.
(function (wmng) {
    'use strict';

    function download(blob, name) {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 30000);
    }

    function frame(svg, viewport) {
        const root = new DOMParser().parseFromString(svg, 'image/svg+xml').documentElement;
        if (root.localName !== 'svg') throw new Error('Could not render map.');
        if (viewport) {
            // Invert the canvas world-to-buffer transform, including letterboxing.
            const { width, height, x, y, scale } = viewport;
            const box = [-x / scale, -y / scale, width / scale, height / scale];
            root.setAttribute('viewBox', box.join(' '));
            root.setAttribute('width', width);
            root.setAttribute('height', height);
            const background = root.querySelector(':scope > rect');
            ['x', 'y', 'width', 'height'].forEach((key, i) => background.setAttribute(key, box[i]));
        }
        return root;
    }

    function svgBlob(root) {
        return new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' });
    }

    async function png(root, width, height) {
        // Render vectors directly at the target size to preserve label and edge detail.
        root.setAttribute('width', width);
        root.setAttribute('height', height);
        const image = new Image();
        image.src = URL.createObjectURL(svgBlob(root));
        const canvas = document.createElement('canvas');
        try {
            await image.decode();
            canvas.width = width;
            canvas.height = height;
            const context = canvas.getContext('2d');
            if (!context) throw new Error('Canvas unavailable.');
            context.drawImage(image, 0, 0);
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
            if (!blob) throw new Error('PNG encoding failed.');
            return blob;
        } finally {
            URL.revokeObjectURL(image.src);
            canvas.width = canvas.height = 0;
        }
    }

    function printPreview(root, name, grid) {
        const preview = window.open('', '_blank');
        if (!preview) throw new Error('Allow pop-ups for this site to open print preview.');
        preview.opener = null;
        const doc = preview.document;
        doc.title = name;
        const box = root.viewBox.baseVal;
        const w = box.width / grid;
        const h = box.height / grid;
        const style = doc.createElement('style');
        style.textContent = `
            @page { size: A4 ${w >= h ? 'landscape' : 'portrait'}; margin: 10mm; }
            body { margin: 0; background: #e9edf2; }
            button { position: sticky; top: 12px; margin: 12px; padding: 10px 16px; cursor: pointer; }
            section { display: grid; place-items: center; container-type: size;
                background: white; margin: 12px auto; width: 95%; height: 82vh; }
            svg { width: min(100cqw, ${100 * w / h}cqh); height: auto; overflow: hidden; }
            @media print {
                button { display: none; }
                body { background: white; print-color-adjust: exact; }
                section { margin: 0; width: 100%; height: 99vh; break-inside: avoid; }
                section + section { break-before: page; }
            }`;
        doc.head.append(style);
        const button = doc.createElement('button');
        button.textContent = 'Print / Save as PDF';
        button.onclick = () => preview.print();
        doc.body.append(button);
        for (let row = 0; row < grid; row++) {
            for (let col = 0; col < grid; col++) {
                const tile = doc.importNode(root, true);
                tile.setAttribute('viewBox', [box.x + col * w, box.y + row * h, w, h].join(' '));
                // Clip letterboxed tiles exactly to the selected world rectangle.
                tile.style.aspectRatio = `${w} / ${h}`;
                tile.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
                const sheet = doc.createElement('section');
                sheet.append(tile);
                doc.body.append(sheet);
            }
        }
    }

    function bind(snapshot) {
        const trigger = document.getElementById('map-export');
        if (!trigger) return;
        const dialog = document.createElement('dialog');
        dialog.className = 'wmng-export';
        dialog.setAttribute('aria-labelledby', 'export-title');
        dialog.innerHTML = `
            <form>
                <h2 id="export-title">Export map</h2>
                <label>Format<select name="format">
                    <option value="png">PNG image</option>
                    <option value="svg">SVG vector</option>
                    <option value="pdf">Print / Save as PDF</option>
                </select></label>
                <label>Area<select name="area">
                    <option value="full">Full map</option>
                    <option value="view">Current viewport</option>
                </select></label>
                <label>Resolution<select name="resolution">
                    <option value="1">1×</option><option value="2" selected>2×</option><option value="4">4×</option>
                </select></label>
                <label>Pages<select name="pages">
                    <option value="1">Fit on one page</option>
                    <option value="2">2 × 2 tiles</option>
                    <option value="3">3 × 3 tiles</option>
                </select></label>
                <p>Static map with labels. Excludes animations, background images and interface controls.</p>
                <p class="wmng-export-warning" role="status"></p>
                <output aria-live="polite"></output>
                <footer><button type="button">Cancel</button><button type="submit">Download</button></footer>
            </form>`;
        document.body.append(dialog);
        dialog.addEventListener('keydown', event => event.stopPropagation());
        const form = dialog.querySelector('form');
        const { format, area, resolution, pages } = form.elements;
        const status = form.querySelector('output');
        const warning = form.querySelector('.wmng-export-warning');
        const submit = form.querySelector('[type=submit]');
        const cancel = form.querySelector('[type=button]');
        let data;
        dialog.addEventListener('close', () => { data = null; });
        dialog.addEventListener('cancel', event => {
            if (cancel.disabled) event.preventDefault();
        });

        function dimensions() {
            const view = area.value === 'view';
            const key = view ? 'crop' : 'full';
            if (!data[key]) data[key] = frame(data.svg, view ? data.viewport : null);
            const root = data[key];
            const factor = format.value === 'png' ? Number(resolution.value) : 1;
            const width = Math.round(Number(root.getAttribute('width')) * factor);
            const height = Math.round(Number(root.getAttribute('height')) * factor);
            return { root, width, height };
        }

        function refresh() {
            const raster = format.value === 'png';
            const print = format.value === 'pdf';
            resolution.parentElement.hidden = !raster;
            pages.parentElement.hidden = !print;
            warning.textContent = format.value === 'svg' && area.value === 'view'
                ? 'This SVG still contains off-screen nodes and labels. Choose PNG to share only the visible area.'
                : '';
            submit.textContent = print ? 'Open print preview' : 'Download';
            submit.disabled = true;
            try {
                const { width, height } = dimensions();
                if (raster && (width > 16384 || height > 16384 || width * height > 32000000)) {
                    status.value = 'PNG too large. Choose a lower resolution, a smaller area or SVG.';
                    return;
                }
                status.value = print
                    ? `${Number(pages.value) ** 2} ${pages.value === '1' ? 'page' : 'pages'} · A4`
                    : `${width} × ${height} px`;
                submit.disabled = false;
            } catch (err) {
                status.value = err.message;
            }
        }

        trigger.addEventListener('click', () => {
            dialog.showModal();
            try {
                data = snapshot();
                refresh();
            } catch (err) {
                data = null;
                status.value = err.message;
                submit.disabled = true;
            }
        });
        cancel.onclick = () => dialog.close();
        form.onchange = () => { if (data) refresh(); };
        form.onsubmit = async event => {
            event.preventDefault();
            if (submit.disabled) return;
            const { root, width, height } = dimensions();
            const name = `weathermap-${data.id}`;
            const controls = form.querySelectorAll('select, button');
            controls.forEach(control => control.disabled = true);
            try {
                if (format.value === 'pdf') {
                    printPreview(root, name, Number(pages.value));
                } else if (format.value === 'svg') {
                    download(svgBlob(root), name + '.svg');
                } else {
                    status.value = 'Rendering PNG…';
                    download(await png(root.cloneNode(true), width, height), name + '.png');
                }
                dialog.close();
            } catch (err) {
                status.value = format.value === 'png' ? 'PNG failed. Try a lower resolution or SVG.' : err.message;
            } finally {
                controls.forEach(control => control.disabled = false);
            }
        };
    }

    wmng.MapExport = { bind };
})(window.WMNG = window.WMNG || {});
