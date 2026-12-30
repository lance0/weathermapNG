// WeathermapNG embed view application logic.
// Extracted from resources/views/embed.blade.php (v1.13.0) with no behavior change.
// The Blade template initializes window.WMNG.EmbedConfig / window.WMNG.EmbedData
// (server-rendered values) and includes this file before them.

function escapeHtml(s){return String(s||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}

const CFG = window.WMNG.EmbedConfig || {};
// Pure render helpers (node style contract, particle budget, label
// degradation) and the static SVG exporter. Loaded before this file by
// embed.blade.php; the guards keep a missing module from breaking the map.
const svgExport = (window.WMNG && window.WMNG.SvgExport) || null;
function embedUrl(path) {
    const url = new URL(path, window.location.origin);
    if (CFG.embedToken) url.searchParams.set('token', CFG.embedToken);
    return url.toString();
}
        const mapDataIn = window.WMNG.EmbedData || {};
        const mapId = CFG.mapId ?? '';
        const baseUrl = CFG.baseUrl ?? '';
        const deviceBaseUrl = CFG.deviceBaseUrl ?? '';
        const graphBaseUrl = CFG.graphBaseUrl ?? '';
        const WMNG_CONFIG = {
            kioskEnabled: !!CFG.kioskEnabled,
            cycleSeconds: CFG.cycleSeconds ?? null,
            linkTarget: CFG.linkTarget ?? 'self',
            mapList: CFG.mapList ?? [],
            thresholds: CFG.thresholds ?? [50, 80, 95],
            colors: CFG.colors ?? {
                link_normal: '#28a745',
                link_warning: '#ffc107',
                link_critical: '#dc3545',
                node_up: '#28a745',
                node_down: '#dc3545',
                node_warning: '#ffc107',
                node_unknown: '#6c757d'
            },
            enable_sse: CFG.enable_sse ?? true,
            client_refresh: CFG.client_refresh ?? 60,
            scale: CFG.scale ?? 'bits',
            link_style: CFG.link_style ?? 'straight',
            show_bandwidth: CFG.show_bandwidth ?? true,
            show_percentages: CFG.show_percentages ?? true,
            show_node_metrics: CFG.show_node_metrics ?? true,
        };
        const urlParams = new URLSearchParams(window.location.search);
        const param = (k, d) => urlParams.has(k) ? urlParams.get(k) : d;
        let scale = (param('scale', WMNG_CONFIG.scale) || '').toLowerCase();
        if (scale !== 'bytes') scale = 'bits';
        let intervalSec = parseInt(param('interval', WMNG_CONFIG.client_refresh), 10) || WMNG_CONFIG.client_refresh;
        let sseEnabled = param('sse', WMNG_CONFIG.enable_sse ? '1' : '0') !== '0' && !!window.EventSource;
        let sseMax = parseInt(param('max', 300), 10) || 300;  // 5 minutes default
        let graphsEnabled = param('graphs', '1') !== '0' && !WMNG_CONFIG.kioskEnabled;
        let nodeMetricsEnabled = param('metrics', WMNG_CONFIG.show_node_metrics ? '1' : '0') !== '0';
        // ?debugDots=1 — diagnostic overlay: draws a small cross at each
        // particle's computed pixel position (plus transform values in the
        // corner). If crosses hug the lines but the particles don't, the bug
        // is in the render/compositing layer of the viewer's environment;
        // if crosses sit off-line too, the math itself is wrong. Added after
        // a user report showed dots off-line in ways headless tests could
        // never reproduce.
        let debugDots = param('debugDots', ''); // '' (off) | '1' (crosses + readout) | '2' (full panel)
        let eventSourceRef = null;
        let sseReconnectAttempts = 0;
        const maxReconnectAttempts = 5;
        const reconnectDelay = 2000; // 2 seconds
        let sseReconnectTimer = null;
        let currentTransport = 'none';
        let mapData = {};
        try {
            mapData = mapDataIn.mapData ?? {};
            // Apply initial live data if provided
            const initialLive = mapDataIn.liveData ?? [];
            if (initialLive) {
                if (initialLive.links && Array.isArray(mapData.links)) {
                    mapData.links.forEach(l => {
                        const id = l.id ?? l.link_id ?? null;
                        if (id && initialLive.links[id]) {
                            l.live = initialLive.links[id];
                        }
                    });
                }
                // Apply initial node status, metrics, and traffic.
                if (initialLive.nodes && Array.isArray(mapData.nodes)) {
                    mapData.nodes.forEach(n => {
                        const id = n.id ?? n.node_id ?? null;
                        if (id && initialLive.nodes[id]) {
                            const ln = initialLive.nodes[id];
                            n.status = ln.status || n.status;
                            if (ln.metrics) n.metrics = ln.metrics;
                            if (ln.traffic) {
                                n.traffic = ln.traffic;
                                const sum = Number(ln.traffic.sum_bps || 0);
                                n.current_value = isFinite(sum) ? sum : null;
                            }
                        }
                    });
                }
                // Apply initial alert overlays.
                if (initialLive.alerts) {
                    if (initialLive.alerts.nodes && Array.isArray(mapData.nodes)) {
                        mapData.nodes.forEach(n => {
                            const id = n.id ?? n.node_id ?? null;
                            n.alerts = (id && initialLive.alerts.nodes[id]) ? initialLive.alerts.nodes[id] : { count: 0, severity: 'ok' };
                        });
                    }
                    if (initialLive.alerts.links && Array.isArray(mapData.links)) {
                        mapData.links.forEach(l => {
                            const id = l.id ?? l.link_id ?? null;
                            l.alerts = (id && initialLive.alerts.links[id]) ? initialLive.alerts.links[id] : { count: 0, severity: 'ok' };
                        });
                    }
                }
                lastDataUpdate = Date.now();
            }
        } catch (e) {
            console.error('Failed to parse map data:', e);
            mapData = { error: 'Invalid map data' };
        }
    // nodeById lookup map — rebuilt whenever mapData.nodes changes,
    // eliminates O(L*N) Array.find() per render frame in drawLink.
    let nodeById = new Map();
    rebuildNodeIndex();
    let canvas, ctx, overlayCanvas, overlayCtx, minimap;
    let viewScale = 1, viewOffsetX = 0, viewOffsetY = 0;
    // Transform snapshot of the last static frame — renderOverlay composes
    // dynamic content (flow particles, debug crosses) at this transform so
    // both layers always share one geometry, even if pan/zoom/SSE mutates
    // the module-level transform values between the static draw and the
    // overlay draw.
    let lastFrameTransform = { scale: 1, ox: 0, oy: 0 };
    let staticDirty = true;
    let hasActiveTraffic = false;
    let animationId;
    let lastUpdate = Date.now();
    let animTick = 0;
    let bgImg = null;
    let currentMetric = (param('metric', 'percent') || 'percent').toLowerCase();
    // Navigation (pan/zoom)
    const navEnabled = (param('nav', '1') !== '0');
    const MIN_ZOOM = parseFloat(param('minz', '0.5')) || 0.5;
    const MAX_ZOOM = parseFloat(param('maxz', '4')) || 4;
    let baseScale = 1, baseOffsetX = 0, baseOffsetY = 0;
    let userScale = 1, userOffsetX = 0, userOffsetY = 0;
    let isPanning = false, panLastX = 0, panLastY = 0;
    
    // Flow animation particles
    let particles = [];
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let flowAnimationEnabled = !reducedMotion;
    let particleDensity = 1.0; // 0.5 to 2.0
    let particleSpeed = 1.0; // 0.5 to 2.0
    // Compute initial traffic state from any inline live data so the RAF
    // loop starts animating immediately when the page loads with traffic.
    hasActiveTraffic = Array.isArray(mapData.links) &&
        mapData.links.some(l => (l.live?.in_bps > 0 || l.live?.out_bps > 0));
    function rebuildNodeIndex() {
        nodeById = new Map();
        if (Array.isArray(mapData.nodes)) {
            for (const n of mapData.nodes) {
                nodeById.set(n.id ?? n.src_node_id, n);
            }
        }
    }
    
    document.addEventListener('DOMContentLoaded', function() {
        initCanvas();
        renderBreadcrumb();
        initKioskMode();
        // Sync flow toggle button with prefers-reduced-motion default
        const _flowBtn = document.getElementById('toggle-flow');
        if (_flowBtn && !flowAnimationEnabled) {
            _flowBtn.classList.remove('btn-primary');
            _flowBtn.classList.add('btn-secondary');
        }
        if (mapData && !mapData.error) {
            renderMap();
            startLiveUpdates();
            renderLegend();
            const ms = document.getElementById('metric-select');
            if (ms) { ms.value = currentMetric; ms.addEventListener('change', () => { currentMetric = ms.value; renderLegend(); staticDirty = true; renderMap(); }); }
            const ex = document.getElementById('export-png');
            if (ex) ex.addEventListener('click', exportPNG);
            const exSvg = document.getElementById('export-svg');
            if (exSvg) exSvg.addEventListener('click', exportSVG);
            window.WMNG.MapExport?.bind(() => ({
                id: mapId,
                svg: buildMapSvg(),
                viewport: { width: canvas.width, height: canvas.height,
                    scale: viewScale, x: viewOffsetX, y: viewOffsetY },
            }));
            if (navEnabled) initNavControls();
        } else {
            showError(mapData.error || 'Failed to load map');
        }
    });

    // Pause RAF animation and SSE polling when the tab is backgrounded
    // to save CPU and backend resources in long-lived kiosk operation.
    document.addEventListener('visibilitychange', function() {
        if (document.hidden) {
            if (animationId) { cancelAnimationFrame(animationId); animationId = null; }
            if (typeof stopSSE === 'function' && sseEnabled) stopSSE();
            if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        } else if (mapData && !mapData.error) {
            if (!animationId) startAnimationLoop();
            if (sseEnabled) startSSE();
            else if (!pollTimer) startAutoUpdate();
        }
    });

    function syncOverlayCanvas() {
        // Both canvases are position:absolute at 0,0. Copy bitmap + CSS
        // size only — never pin left/top to a live layout measurement.
        // The header can wrap or disappear without moving either origin.
        overlayCanvas.style.left = '0';
        overlayCanvas.style.top = '0';
        overlayCanvas.style.width = canvas.clientWidth + 'px';
        overlayCanvas.style.height = canvas.clientHeight + 'px';
        overlayCanvas.width = canvas.width;
        overlayCanvas.height = canvas.height;
    }

    function initCanvas() {
        canvas = document.getElementById('map-canvas');
        ctx = canvas.getContext('2d');
        overlayCanvas = document.getElementById('overlay-canvas');
        overlayCtx = overlayCanvas.getContext('2d');

        // Hide the loader before the first canvas measurement.
        document.getElementById('loading').style.display = 'none';

        const container = document.getElementById('map-container');
        canvas.width = container.clientWidth;
        canvas.height = container.clientHeight;
        syncOverlayCanvas();
        minimap = document.getElementById('minimap');
        const bgUrl = mapData.options?.background_image;
        if (bgUrl) {
            bgImg = new Image();
            bgImg.onload = () => { staticDirty = true; renderMap(); };
            bgImg.src = bgUrl;
        }
    }

    // Avoid off-screen O(N+L) work on pan/zoom: compute the visible map
    // rect (world coords) once per frame and skip nodes/links entirely
    // outside it. A node is drawn iff its center is inside (plus a margin);
    // a link is drawn unless its segment bounding-box misses the rect
    // entirely, so links that cross the viewport still render.
    function worldViewRect() {
        const margin = 24 / viewScale; // world units of padding past the edge
        return {
            left: (0 - viewOffsetX) / viewScale - margin,
            right: (canvas.width - viewOffsetX) / viewScale + margin,
            top: (0 - viewOffsetY) / viewScale - margin,
            bottom: (canvas.height - viewOffsetY) / viewScale + margin,
        };
    }
    function nodeInView(n, v) {
        const x = (n.position?.x ?? n.x) || 0;
        const y = (n.position?.y ?? n.y) || 0;
        return x >= v.left && x <= v.right && y >= v.top && y <= v.bottom;
    }
    function linkInView(link, v) {
        const srcId = link.source ?? link.src ?? link.source_id;
        const dstId = link.target ?? link.dst ?? link.destination_id;
        const srcNode = nodeById.get(srcId);
        const dstNode = nodeById.get(dstId);
        if (!srcNode && !dstNode) return false;
        if (!srcNode) return nodeInView(dstNode, v);
        if (!dstNode) return nodeInView(srcNode, v);
        // Build the path point list (endpoints + via_points) and test
        // the union AABB against the view rect, so bent links whose path
        // dips into the viewport stay visible even with off-screen ends.
        const ax = srcNode.position?.x ?? srcNode.x ?? 0;
        const ay = srcNode.position?.y ?? srcNode.y ?? 0;
        const bx = dstNode.position?.x ?? dstNode.x ?? 0;
        const by = dstNode.position?.y ?? dstNode.y ?? 0;
        const viaPoints = (link.style && link.style.via_points) || [];
        const viaStyle = (link.style && link.style.via_style) || defaultLinkStyle.via_style || WMNG_CONFIG.link_style || 'straight';
        const pts = [{x: ax, y: ay}, ...viaPoints, {x: bx, y: by}];
        let minX = Math.min(ax, bx), maxX = Math.max(ax, bx);
        let minY = Math.min(ay, by), maxY = Math.max(ay, by);
        for (const p of viaPoints) {
            if (p.x < minX) minX = p.x; else if (p.x > maxX) maxX = p.x;
            if (p.y < minY) minY = p.y; else if (p.y > maxY) maxY = p.y;
        }
        // For curved (Catmull-Rom → cubic bezier) links, the control
        // points cp1/cp2 can extend beyond the point hull and cause the
        // rendered curve to bulge outside the AABB. Include them so
        // on-screen curve segments aren't incorrectly culled.
        if (viaStyle === 'curved' && pts.length > 2) {
            for (let i = 0; i < pts.length - 1; i++) {
                const p0 = pts[Math.max(0, i - 1)];
                const p1 = pts[i];
                const p2 = pts[i + 1];
                const p3 = pts[Math.min(pts.length - 1, i + 2)];
                const cp1x = p1.x + (p2.x - p0.x) / 6;
                const cp1y = p1.y + (p2.y - p0.y) / 6;
                const cp2x = p2.x - (p3.x - p1.x) / 6;
                const cp2y = p2.y - (p3.y - p1.y) / 6;
                for (const cp of [{x: cp1x, y: cp1y}, {x: cp2x, y: cp2y}]) {
                    if (cp.x < minX) minX = cp.x; else if (cp.x > maxX) maxX = cp.x;
                    if (cp.y < minY) minY = cp.y; else if (cp.y > maxY) maxY = cp.y;
                }
            }
        }
        return Math.max(minX, v.left) <= Math.min(maxX, v.right)
            && Math.max(minY, v.top) <= Math.min(maxY, v.bottom);
    }

    function renderMap(skipMinimap = false) {
        if (!mapData || !mapData.nodes) return;

        // Clear geometry arrays for hover/click detection
        nodeGeoms.length = 0;
        linkGeoms.length = 0;

        // Clear main canvas
        ctx.clearRect(0, 0, canvas.width, canvas.height);

        // Draw background
        if (bgImg) {
            ctx.drawImage(bgImg, 0, 0, canvas.width, canvas.height);
        } else {
            ctx.fillStyle = mapData.background || '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        // Calculate scale to fit map in canvas
        const mapWidth = mapData?.width || (mapData?.metadata && mapData.metadata.width) || 800;
        const mapHeight = mapData?.height || (mapData?.metadata && mapData.metadata.height) || 600;
        const scaleX = canvas.width / mapWidth;
        const scaleY = canvas.height / mapHeight;
        baseScale = Math.min(scaleX, scaleY, 1); // Don't scale up

        // Center the map (base)
        baseOffsetX = (canvas.width - mapWidth * baseScale) / 2;
        baseOffsetY = (canvas.height - mapHeight * baseScale) / 2;

        // Effective transform for rendering and hit testing
        viewScale = baseScale * userScale;
        viewOffsetX = baseOffsetX + userOffsetX;
        viewOffsetY = baseOffsetY + userOffsetY;

        // Snapshot for the overlay layer: renderOverlay always composes the
        // dynamic layer at the SAME transform the static frame was drawn
        // with, even if pan/zoom/SSE mutates the globals before the overlay
        // actually paints. Divergence between the two layers here is what
        // makes flow dots float off their line on some machines. (Fix for
        // the "pulses aren't on the lines" report that reproduced only in
        // the reporter's browser.)
        lastFrameTransform = { scale: viewScale, ox: viewOffsetX, oy: viewOffsetY };

        ctx.save();
        ctx.translate(viewOffsetX, viewOffsetY);
        ctx.scale(viewScale, viewScale);
        // Compute the visible world rect ONCE per frame (avoids
        // 600+ redundant worldViewRect() calls on large maps).
        const vr = worldViewRect();

        // Draw static link parts (line stroke, color, width, labels, badges)
        if (Array.isArray(mapData.links)) {
            for (const link of mapData.links) {
                if (linkInView(link, vr)) drawLink(link);
            }
        }

        // Draw nodes
        if (Array.isArray(mapData.nodes)) {
            for (const node of mapData.nodes) {
                if (nodeInView(node, vr)) drawNode(node);
            }
        }

        ctx.restore();

        // Static layer is now current; only the overlay needs per-frame work.
        staticDirty = false;

        // Draw dynamic overlay immediately so a single renderMap() call
        // (e.g. from pan/zoom) shows a complete frame.
        renderOverlay();

        // Update status and overlays
        updateStatus();
        if (!skipMinimap) drawMinimap();
    }

    // Draw only the dynamic layer (particles / animated dashes) onto the
    // overlay canvas. Runs every RAF tick; the main canvas is untouched.
    function renderOverlay() {
        if (!mapData || !mapData.links) return;
        overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
        overlayCtx.save();
        overlayCtx.translate(lastFrameTransform.ox, lastFrameTransform.oy);
        overlayCtx.scale(lastFrameTransform.scale, lastFrameTransform.scale);
        const vr = worldViewRect();
        if (Array.isArray(mapData.links)) {
            for (const link of mapData.links) {
                if (linkInView(link, vr)) drawLinkDynamic(link, overlayCtx);
            }
        }
        // Down-node pulse rings (dynamic, drawn on overlay canvas).
        if (Array.isArray(mapData.nodes)) {
            for (const node of mapData.nodes) {
                if ((node.status || 'unknown') === 'down' && nodeInView(node, vr)) {
                    drawNodePulse(node, overlayCtx);
                }
            }
        }
        overlayCtx.restore();
        if (debugDots) drawDebugTransformCenter(overlayCtx, viewScale);
    }

    function initKioskMode() {
        if (!WMNG_CONFIG.kioskEnabled) return;

        const body = document.body;
        body.classList.add('kiosk-mode');

        let activityTimer = null;
        const hideChrome = () => body.classList.remove('show-chrome');
        const showChrome = () => {
            body.classList.add('show-chrome');
            window.clearTimeout(activityTimer);
            activityTimer = window.setTimeout(hideChrome, 3500);
        };

        // An unattended wall display may never send an initial input event.
        showChrome();
        document.addEventListener('mousemove', showChrome);
        document.addEventListener('click', showChrome);
        document.addEventListener('touchstart', showChrome);
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                window.clearTimeout(activityTimer);
                body.classList.toggle('show-chrome');
                return;
            }
            showChrome();
        });

        const exitBtn = document.getElementById('kiosk-exit');
        if (exitBtn) {
            exitBtn.addEventListener('click', () => {
                const url = new URL(window.location.href);
                url.searchParams.delete('kiosk');
                url.searchParams.delete('cycle');
                window.location.assign(embedUrl(url));
            });
        }

        // Cycle to next map on a timer if requested.
        const cycleSeconds = WMNG_CONFIG.cycleSeconds;
        const mapList = WMNG_CONFIG.mapList || [];
        if (cycleSeconds && mapList.length > 1) {
            const currentId = String(mapId);
            const idx = mapList.findIndex(m => String(m.id) === currentId);
            const next = mapList[(idx + 1) % mapList.length];
            if (next) {
                const nextUrl = new URL(window.location.pathname.replace(/\d+$/, String(next.id)) + window.location.search, window.location.origin);
                nextUrl.searchParams.set('kiosk', '1');
                nextUrl.searchParams.set('cycle', String(cycleSeconds));
                nextUrl.searchParams.set('target', WMNG_CONFIG.linkTarget === '_self' ? '_self' : '_blank');
                window.setTimeout(() => { window.location.assign(embedUrl(nextUrl)); }, cycleSeconds * 1000);
            }
        }
    }

    function initNavControls() {
        const controls = document.getElementById('controls');
        if (controls) {
            const group = document.createElement('div');
            group.style.display = 'inline-flex';
            group.style.gap = '4px';
            group.style.marginLeft = '6px';
            function createZoomButton(id, label, text) {
                const button = document.createElement('button');
                button.type = 'button';
                button.id = id;
                button.className = 'btn btn-light btn-sm';
                button.title = label;
                button.setAttribute('aria-label', label);
                button.textContent = text;
                return button;
            }
            group.appendChild(createZoomButton('zoom-in', 'Zoom In (+)', '+'));
            group.appendChild(createZoomButton('zoom-out', 'Zoom Out (-)', '-'));
            group.appendChild(createZoomButton('zoom-reset', 'Reset zoom', 'Reset'));
            controls.insertBefore(group, document.getElementById('map-export'));
            const c = canvas;
            document.getElementById('zoom-in').addEventListener('click', () => zoomAt(c.width/2, c.height/2, 1.2));
            document.getElementById('zoom-out').addEventListener('click', () => zoomAt(c.width/2, c.height/2, 1/1.2));
            document.getElementById('zoom-reset').addEventListener('click', resetView);
        }
        // Wheel zoom
        canvas.addEventListener('wheel', (e) => {
            e.preventDefault();
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            const factor = e.deltaY > 0 ? 0.9 : 1.1;
            zoomAt(x, y, factor);
        }, { passive: false });
        // Drag to pan
        canvas.addEventListener('mousedown', (e) => {
            isPanning = true; panLastX = e.clientX; panLastY = e.clientY; canvas.style.cursor = 'grabbing';
        });
        window.addEventListener('mousemove', (e) => {
            if (!isPanning) return;
            const dx = e.clientX - panLastX; const dy = e.clientY - panLastY;
            panLastX = e.clientX; panLastY = e.clientY;
            userOffsetX += dx; userOffsetY += dy;
            staticDirty = true;
            renderMap();
        });
        window.addEventListener('mouseup', () => { if (isPanning) { isPanning = false; canvas.style.cursor = 'default'; } });
        // Double-click zoom (Shift to zoom out)
        canvas.addEventListener('dblclick', (e) => {
            const rect = canvas.getBoundingClientRect();
            const x = e.clientX - rect.left;
            const y = e.clientY - rect.top;
            const factor = e.shiftKey ? 0.9 : 1.1;
            zoomAt(x, y, factor);
        });
    }

    function zoomAt(cx, cy, factor) {
        const newUserScale = clamp(userScale * factor, MIN_ZOOM, MAX_ZOOM);
        factor = newUserScale / userScale;
        // world coords before zoom
        const wx = (cx - (baseOffsetX + userOffsetX)) / (baseScale * userScale);
        const wy = (cy - (baseOffsetY + userOffsetY)) / (baseScale * userScale);
        userScale = newUserScale;
        // adjust offsets to keep cursor stable
        const vx = wx * (baseScale * userScale) + baseOffsetX;
        const vy = wy * (baseScale * userScale) + baseOffsetY;
        userOffsetX = cx - vx;
        userOffsetY = cy - vy;
        staticDirty = true;
        renderMap();
    }

    function resetView() { userScale = 1; userOffsetX = 0; userOffsetY = 0; staticDirty = true; renderMap(); }
    function clamp(v,a,b){ return Math.max(a, Math.min(b, v)); }

    const nodeGeoms = [];
    const linkGeoms = [];
    function getNodeType(node) {
        const label = (node.label || '').toLowerCase();
        if (label.includes('router') || label.includes('core')) return 'router';
        if (label.includes('switch')) return 'switch';
        if (label.includes('server') || label.includes('db') || label.includes('app') || label.includes('web') || label.includes('file')) return 'server';
        if (label.includes('firewall') || label.includes('fw')) return 'firewall';
        return 'default';
    }

    // These are independent ICMP readings from each device's LibreNMS poller.
    function customOidLabel(metrics) {
        const reading = metrics?.custom_oid;
        if (!nodeMetricsEnabled || !Number.isFinite(reading?.value)) return '';
        const value = Number(reading.value.toPrecision(6));
        return (reading.label + ': ' + value + ' ' + reading.unit).trim();
    }

    function pingLabel(metrics) {
        if (!nodeMetricsEnabled || !metrics) return '';
        const { latency_ms: rtt, packet_loss_pct: loss } = metrics;
        const parts = [];
        const format = value => value > 0 && value < 0.01 ? '<0.01' : String(Number(value.toFixed(2)));
        if (Number.isFinite(rtt) && rtt >= 0 && loss !== 100) parts.push('RTT ' + format(rtt) + ' ms');
        if (Number.isFinite(loss) && loss >= 0 && loss <= 100) {
            const percent = loss > 99.99 && loss < 100 ? '>99.99' : format(loss);
            parts.push('Loss ' + percent + '%');
        }
        return parts.join(' · ');
    }

    function endpointPings(link) {
        const endpoints = [
            nodeById.get(link.source ?? link.src ?? link.source_id),
            nodeById.get(link.target ?? link.dst ?? link.destination_id),
        ];
        const lines = [];
        for (const node of endpoints) {
            const label = pingLabel(node?.metrics);
            if (label) lines.push(escapeHtml(node.label || node.id) + ': ' + escapeHtml(label));
        }
        return lines.length ? '<br><b>Poller to device</b><br>' + lines.join('<br>') : '';
    }

    function drawNode(node) {
        const x = (node.position?.x ?? node.x) || 0;
        const y = (node.position?.y ?? node.y) || 0;
        // meta.shape / meta.size override the device-type shape; meta.color is
        // already applied by getNodeColor() and meta.label_color below.
        const metaStyle = (svgExport && typeof svgExport.nodeStyle === 'function')
            ? svgExport.nodeStyle(node.meta)
            : {};
        const nodeType = metaStyle.shape || getNodeType(node);
        const color = getNodeColor(node);
        const radius = 10; // Base radius for hit testing and badges
        const shapeScale = metaStyle.size ? svgExport.sizeScale(metaStyle.size) : 1;
        const visualRadius = radius * shapeScale;
        const status = node.status || 'unknown';

        // Draw the shape around the origin so meta.size can scale any shape
        // without duplicating its geometry.
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(shapeScale, shapeScale);
        ctx.fillStyle = color;
        ctx.strokeStyle = '#000';
        ctx.lineWidth = 1.5 / shapeScale;

        if (nodeType === 'router' || nodeType === 'diamond') {
            // Diamond
            ctx.beginPath();
            ctx.moveTo(0, -10);
            ctx.lineTo(10, 0);
            ctx.lineTo(0, 10);
            ctx.lineTo(-10, 0);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        } else if (nodeType === 'switch') {
            // Rounded rectangle (horizontal)
            const w = 18, h = 10, r = 3;
            ctx.beginPath();
            ctx.moveTo(-w/2 + r, -h/2);
            ctx.lineTo(w/2 - r, -h/2);
            ctx.quadraticCurveTo(w/2, -h/2, w/2, -h/2 + r);
            ctx.lineTo(w/2, h/2 - r);
            ctx.quadraticCurveTo(w/2, h/2, w/2 - r, h/2);
            ctx.lineTo(-w/2 + r, h/2);
            ctx.quadraticCurveTo(-w/2, h/2, -w/2, h/2 - r);
            ctx.lineTo(-w/2, -h/2 + r);
            ctx.quadraticCurveTo(-w/2, -h/2, -w/2 + r, -h/2);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        } else if (nodeType === 'square') {
            ctx.beginPath();
            ctx.rect(-8, -8, 16, 16);
            ctx.fill();
            ctx.stroke();
        } else if (nodeType === 'server') {
            // Tall rectangle (server rack style)
            ctx.beginPath();
            ctx.rect(-7, -12, 14, 24);
            ctx.fill();
            ctx.stroke();
            // Rack lines
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 1 / shapeScale;
            ctx.beginPath();
            ctx.moveTo(-5, -6); ctx.lineTo(5, -6);
            ctx.moveTo(-5, 0); ctx.lineTo(5, 0);
            ctx.moveTo(-5, 6); ctx.lineTo(5, 6);
            ctx.stroke();
            ctx.strokeStyle = '#000';
            ctx.lineWidth = 1.5 / shapeScale;
        } else if (nodeType === 'firewall') {
            // Shield shape
            ctx.beginPath();
            ctx.moveTo(0, -12);
            ctx.lineTo(10, -6);
            ctx.lineTo(10, 4);
            ctx.quadraticCurveTo(10, 12, 0, 14);
            ctx.quadraticCurveTo(-10, 12, -10, 4);
            ctx.lineTo(-10, -6);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        } else if (nodeType === 'triangle') {
            ctx.beginPath();
            ctx.moveTo(0, -11);
            ctx.lineTo(10, 8);
            ctx.lineTo(-10, 8);
            ctx.closePath();
            ctx.fill();
            ctx.stroke();
        } else {
            // Default: circle
            ctx.beginPath();
            ctx.arc(0, 0, 10, 0, 2 * Math.PI);
            ctx.fill();
            ctx.stroke();
        }
        ctx.restore();
        // Static status-based rings (drawn on main canvas).
        // Warning nodes (up but CPU/MEM high): yellow dashed ring.
        if (isWarningNode(node)) {
            ctx.beginPath();
            ctx.arc(x, y, visualRadius + 5, 0, 2 * Math.PI);
            ctx.strokeStyle = 'rgba(255, 193, 7, 0.7)';
            ctx.lineWidth = 2;
            ctx.setLineDash([4, 3]);
            ctx.stroke();
            ctx.setLineDash([]);
        }
        // Unknown nodes: subtle gray dashed outline.
        else if (status === 'unknown') {
            ctx.beginPath();
            ctx.arc(x, y, visualRadius + 4, 0, 2 * Math.PI);
            ctx.strokeStyle = 'rgba(108, 117, 125, 0.5)';
            ctx.lineWidth = 1.5;
            ctx.setLineDash([2, 2]);
            ctx.stroke();
            ctx.setLineDash([]);
        }

        // Node label
        ctx.fillStyle = metaStyle.label_color || defaultNodeStyle.label_color || '#000';
        ctx.font = '12px Arial';
        ctx.textAlign = 'center';
        const labelY = y - ((nodeType === 'server') ? 18 : 16) * shapeScale;
        ctx.fillText(node.label || node.id, x, labelY);

        // Secondary text (Σ traffic aggregate + CPU/MEM) is dropped when the
        // map is zoomed out past readability; node labels stay visible and
        // link labels are unaffected.
        const secondaryLabels = (svgExport && typeof svgExport.showSecondaryLabels === 'function')
            ? svgExport.showSecondaryLabels(userScale)
            : userScale >= 0.6;
        if (secondaryLabels) {
            // Aggregate traffic indicator: node.current_value is sum_bps
            // (in_bps + out_bps across attached links). The "Σ " prefix
            // signals it's a total, not a single direction; the tooltip
            // breaks down In/Out/Sum and shows the source.
            if (node.current_value !== null && node.current_value !== undefined) {
                ctx.font = '10px Arial';
                ctx.fillStyle = '#666';
                const value = humanBits(node.current_value);
                if (value) {
                    ctx.fillText('Σ ' + value, x, y + visualRadius + 15);
                }
            }

            const hasUsage = nodeMetricsEnabled && (node.metrics?.cpu != null || node.metrics?.mem != null);
            if (hasUsage) {
                ctx.font = '9px Arial';
                ctx.fillStyle = '#888';
                let metricText = '';
                if (node.metrics.cpu != null) metricText += 'CPU ' + Math.max(0, Math.min(100, Math.round(node.metrics.cpu))) + '%';
                if (node.metrics.mem != null) {
                    metricText += (metricText ? '  ' : '') + 'MEM ' + Math.max(0, Math.min(100, Math.round(node.metrics.mem))) + '%';
                }
                if (metricText) ctx.fillText(metricText, x, y + visualRadius + 26);
            }
            const ping = pingLabel(node.metrics);
            if (ping) {
                const loss = node.metrics.packet_loss_pct;
                ctx.font = '10px Arial';
                ctx.fillStyle = loss === 100 ? '#b42318' : loss > 0 ? '#995500' : '#495867';
                ctx.fillText(ping, x, y + visualRadius + (hasUsage ? 38 : 26));
            }
            const custom = customOidLabel(node.metrics);
            if (custom) {
                ctx.font = '10px Arial';
                ctx.fillStyle = '#495867';
                ctx.fillText(custom, x, y + visualRadius + 26 + (hasUsage ? 12 : 0) + (ping ? 12 : 0));
            }
        }

        // Alert badge (if any)
        if (node.alerts && node.alerts.count > 0) {
            const bx = x + visualRadius - 3;
            const by = y - visualRadius + 3;
            ctx.beginPath();
            ctx.arc(bx, by, 5, 0, Math.PI * 2);
            const sev = (node.alerts.severity || 'warning');
            ctx.fillStyle = (sev === 'severe' || sev === 'critical') ? '#dc3545' : '#ffc107';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#fff';
            ctx.stroke();
        }

        // store geometry for hover
        nodeGeoms.push({ x, y, r: visualRadius, node });
    }

    // Draw a pulsing red ring around down nodes on the overlay canvas.
    // Uses animTick for the animation phase so it syncs with the RAF loop.
    function drawNodePulse(node, octx) {
        const x = (node.position?.x ?? node.x) || 0;
        const y = (node.position?.y ?? node.y) || 0;
        // Follow the same meta.size scale as the node shape; the old fixed
        // radius drew the "down" pulse inside large nodes.
        const pulseStyle = (svgExport && typeof svgExport.nodeStyle === 'function')
            ? svgExport.nodeStyle(node.meta)
            : {};
        const pulseScale = pulseStyle.size && svgExport ? svgExport.sizeScale(pulseStyle.size) : 1;
        const radius = 10 * pulseScale;
        const phase = reducedMotion ? 0 : animTick * 0.1;
        const pulseRadius = radius + 4 + 3 * Math.sin(phase);
        octx.beginPath();
        octx.arc(x, y, pulseRadius, 0, 2 * Math.PI);
        octx.strokeStyle = 'rgba(220, 53, 69, ' + (0.4 + 0.3 * Math.sin(phase)) + ')';
        octx.lineWidth = 3;
        octx.stroke();
    }

    function buildLinkPath(link, x1, y1, x2, y2) {
        const viaPoints = (link.style && link.style.via_points) || [];
        const viaStyle = (link.style && link.style.via_style) || defaultLinkStyle.via_style || WMNG_CONFIG.link_style || 'straight';
        const points = [{x: x1, y: y1}];
        for (const vp of viaPoints) { points.push({x: vp.x, y: vp.y}); }
        points.push({x: x2, y: y2});
        return { points, viaStyle };
    }

    /**
     * Sample a link's path into a dense polyline so length/point-at-progress
     * math follows the VISIBLY drawn curve.
     *
     * traceLinkPath renders >2-point curved links as a Catmull-Rom spline
     * (bezierCurveTo), while getPointOnPath/pathLength/getPathMidpoint
     * interpolate straight chords between the raw via-points. On curved
     * links that puts flow particles, link labels, and alert badges on the
     * chord — visibly off the bulging curve. Sampling the same bezier into
     * ~small chords makes the chord interpolation track the curve to
     * sub-pixel accuracy.
     */
    function densePathPoints(points, viaStyle) {
        if (viaStyle !== 'curved' || points.length <= 2) return points;
        const steps = 24; // per segment; ~1-2px chords at typical scales
        const dense = [points[0]];
        for (let i = 0; i < points.length - 1; i++) {
            const p0 = points[Math.max(0, i - 1)];
            const p1 = points[i];
            const p2 = points[i + 1];
            const p3 = points[Math.min(points.length - 1, i + 2)];
            const cp1x = p1.x + (p2.x - p0.x) / 6;
            const cp1y = p1.y + (p2.y - p0.y) / 6;
            const cp2x = p2.x - (p3.x - p1.x) / 6;
            const cp2y = p2.y - (p3.y - p1.y) / 6;
            for (let sIdx = 1; sIdx <= steps; sIdx++) {
                const t = sIdx / steps;
                const t2 = t * t, t3 = t2 * t;
                const mt = 1 - t, mt2 = mt * mt, mt3 = mt2 * mt;
                dense.push({
                    x: mt3 * p1.x + 3 * mt2 * t * cp1x + 3 * mt * t2 * cp2x + t3 * p2.x,
                    y: mt3 * p1.y + 3 * mt2 * t * cp1y + 3 * mt * t2 * cp2y + t3 * p2.y,
                });
            }
        }
        return dense;
    }

    function traceLinkPath(ctx, points, viaStyle) {
        ctx.beginPath();
        ctx.moveTo(points[0].x, points[0].y);
        if (points.length === 2) {
            ctx.lineTo(points[1].x, points[1].y);
            return;
        }
        if (viaStyle === 'curved') {
            for (let i = 0; i < points.length - 1; i++) {
                const p0 = points[Math.max(0, i - 1)];
                const p1 = points[i];
                const p2 = points[i + 1];
                const p3 = points[Math.min(points.length - 1, i + 2)];
                const cp1x = p1.x + (p2.x - p0.x) / 6;
                const cp1y = p1.y + (p2.y - p0.y) / 6;
                const cp2x = p2.x - (p3.x - p1.x) / 6;
                const cp2y = p2.y - (p3.y - p1.y) / 6;
                ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
            }
        } else {
            for (let i = 1; i < points.length; i++) {
                ctx.lineTo(points[i].x, points[i].y);
            }
        }
    }

    function getPathMidpoint(points) {
        // A plain two-point link used to return the DESTINATION, so labels and
        // alert badges sat on the target node instead of the link midpoint.
        if (points.length === 2) {
            return {
                x: (points[0].x + points[1].x) / 2,
                y: (points[0].y + points[1].y) / 2,
            };
        }
        let totalLen = 0;
        const segs = [];
        for (let i = 1; i < points.length; i++) {
            const dx = points[i].x - points[i-1].x;
            const dy = points[i].y - points[i-1].y;
            const len = Math.sqrt(dx*dx + dy*dy);
            segs.push(len);
            totalLen += len;
        }
        let half = totalLen / 2, accum = 0;
        for (let i = 0; i < segs.length; i++) {
            if (accum + segs[i] >= half) {
                const t = (half - accum) / Math.max(segs[i], 0.001);
                return {
                    x: points[i].x + (points[i+1].x - points[i].x) * t,
                    y: points[i].y + (points[i+1].y - points[i].y) * t
                };
            }
            accum += segs[i];
        }
        return points[Math.floor(points.length / 2)];
    }

    function getPointOnPath(points, progress) {
        let totalLen = 0;
        const segs = [];
        for (let i = 1; i < points.length; i++) {
            const dx = points[i].x - points[i-1].x;
            const dy = points[i].y - points[i-1].y;
            const len = Math.sqrt(dx*dx + dy*dy);
            segs.push(len);
            totalLen += len;
        }
        if (totalLen === 0) return points[0];
        const target = progress * totalLen;
        let accum = 0;
        for (let i = 0; i < segs.length; i++) {
            if (accum + segs[i] >= target) {
                const t = (target - accum) / Math.max(segs[i], 0.001);
                return {
                    x: points[i].x + (points[i+1].x - points[i].x) * t,
                    y: points[i].y + (points[i+1].y - points[i].y) * t
                };
            }
            accum += segs[i];
        }
        return points[points.length - 1];
    }

    function pathLength(points) {
        let len = 0;
        for (let i = 1; i < points.length; i++) {
            const dx = points[i].x - points[i-1].x;
            const dy = points[i].y - points[i-1].y;
            len += Math.sqrt(dx*dx + dy*dy);
        }
        return len;
    }

    
    function drawLink(link) {
        const srcId = link.source ?? link.src ?? link.source_id;
        const dstId = link.target ?? link.dst ?? link.destination_id;
        const sourceNode = nodeById.get(srcId);
        const targetNode = nodeById.get(dstId);

        if (!sourceNode || !targetNode) return;

        const x1 = (sourceNode.position?.x ?? sourceNode.x) || 0;
        const y1 = (sourceNode.position?.y ?? sourceNode.y) || 0;
        const x2 = (targetNode.position?.x ?? targetNode.x) || 0;
        const y2 = (targetNode.position?.y ?? targetNode.y) || 0;

        const { points: rawPoints, viaStyle } = buildLinkPath(link, x1, y1, x2, y2);
        const points = densePathPoints(rawPoints, viaStyle);
        const metric = getLinkMetric(link);
        const pct = getLinkPct(link, metric);
        const linkStyle = link.style || {};
        const width = Math.max(0.5, linkStyle.width || link.width || defaultLinkStyle.width || 2);

        // Draw link line (static). In flow mode the line is solid; in dash
        // mode the line stroke is delegated to the overlay (drawLinkDynamic)
        // so the animated dash offset doesn't force a main-canvas redraw.
        if (flowAnimationEnabled) {
            traceLinkPath(ctx, rawPoints, viaStyle);
            ctx.strokeStyle = (linkStyle.color !== undefined && linkStyle.color !== null) ? linkStyle.color : getLinkColor(pct);
            ctx.lineWidth = width;
            ctx.stroke();
        }
        // Dash-mode line and particles are drawn on the overlay by drawLinkDynamic.
        // Link utilization label
        if (metric !== null && metric !== undefined) {
            const showLabel = (currentMetric === 'percent')
                ? WMNG_CONFIG.show_percentages !== false
                : WMNG_CONFIG.show_bandwidth !== false;
            if (showLabel) {
                const mid = getPathMidpoint(points);
                ctx.fillStyle = '#111';
                ctx.font = '11px Arial';
                ctx.textAlign = 'center';
                const label = (currentMetric === 'percent') ? (Math.round(pct) + '%') : humanBits(metric);
                ctx.strokeStyle = '#fff';
                ctx.lineWidth = 3;
                ctx.strokeText(label, mid.x, mid.y - 5);
                ctx.fillText(label, mid.x, mid.y - 5);
            }
        }
        // Link alert badge (diamond)
        if (link.alerts && link.alerts.count > 0) {
            const mid = getPathMidpoint(points);
            const size = 5;
            ctx.save();
            ctx.translate(mid.x + 10, mid.y - 10);
            ctx.rotate(Math.PI / 4);
            const sev = (link.alerts.severity || 'warning');
            ctx.fillStyle = (sev === 'severe' || sev === 'critical') ? '#dc3545' : '#ffc107';
            ctx.strokeStyle = '#fff';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.rect(-size, -size, size * 2, size * 2);
            ctx.fill();
            ctx.stroke();
            ctx.restore();
        }
        // store geometry for hover (dense points, so hover hit-testing
        // follows the curve too)
        storeLinkGeom(link, x1, y1, x2, y2, pct, points);
    }

    // Draw the dynamic parts of a link onto the overlay canvas:
    // - flow mode: particles via drawFlowParticles
    // - dash mode: dashed line stroke with animated lineDashOffset
    function drawLinkDynamic(link, octx) {
        const srcId = link.source ?? link.src ?? link.source_id;
        const dstId = link.target ?? link.dst ?? link.destination_id;
        const sourceNode = nodeById.get(srcId);
        const targetNode = nodeById.get(dstId);
        if (!sourceNode || !targetNode) return;

        const x1 = (sourceNode.position?.x ?? sourceNode.x) || 0;
        const y1 = (sourceNode.position?.y ?? sourceNode.y) || 0;
        const x2 = (targetNode.position?.x ?? targetNode.x) || 0;
        const y2 = (targetNode.position?.y ?? targetNode.y) || 0;

        const { points: rawPoints, viaStyle } = buildLinkPath(link, x1, y1, x2, y2);
        const points = densePathPoints(rawPoints, viaStyle);
        const metric = getLinkMetric(link);
        const pct = getLinkPct(link, metric);
        const linkStyle = link.style || {};
        const width = Math.max(0.5, linkStyle.width || link.width || defaultLinkStyle.width || 2);

        if (flowAnimationEnabled) {
            drawFlowParticles(link, x1, y1, x2, y2, pct, points, octx);
        } else {
            // Dash-mode: draw the dashed line with animated offset.
            traceLinkPath(octx, rawPoints, viaStyle);
            octx.strokeStyle = (linkStyle.color !== undefined && linkStyle.color !== null) ? linkStyle.color : getLinkColor(pct);
            octx.lineWidth = width;
            const dash = Math.max(6, width * 3);
            octx.setLineDash([dash, dash]);
            if (!reducedMotion) {
                const speed = Math.max(0.5, Math.min(5, ((pct ?? 10)) / 20));
                octx.lineDashOffset = -(animTick * speed);
            }
            octx.stroke();
            octx.setLineDash([]);
        }
    }
    // The particle budget only depends on the map's link count, so memoize it
    // instead of rebuilding the object for every link on every frame.
    let particleBudgetCache = { linkCount: -1, budget: null };
    function particleBudgetForMap() {
        const linkCount = Array.isArray(mapData.links) ? mapData.links.length : 0;
        if (particleBudgetCache.linkCount !== linkCount || !particleBudgetCache.budget) {
            particleBudgetCache = {
                linkCount,
                budget: (svgExport && typeof svgExport.particleBudget === 'function')
                    ? svgExport.particleBudget(linkCount)
                    : { multiplier: 1, perLinkCap: 1500 }
            };
        }
        return particleBudgetCache.budget;
    }

    function drawFlowParticles(link, x1, y1, x2, y2, pct, pathPoints, drawCtx) {
        const live = link.live || {};
        const inBps = live.in_bps || 0;
        const outBps = live.out_bps || 0;
        
        if (inBps === 0 && outBps === 0) return;

        const points = pathPoints || [{x:x1,y:y1},{x:x2,y:y2}];
        const length = pathLength(points);
        if (length === 0) return;
        
        const relativeFlow = pct ? pct / 100 : 0.5;
        const requested = Math.max(1, Math.floor((length / 50) * relativeFlow * particleDensity));
        // Map-wide particle budget: density shrinks as the map's link count
        // grows, and perLinkCap keeps the total across the map under the hard
        // cap. The user's Density/Speed controls still apply to `requested`.
        const budget = particleBudgetForMap();
        const particleCount = Math.min(budget.perLinkCap, Math.max(1, Math.floor(requested * budget.multiplier)));
        if (particleCount <= 0) return;
        const speedFactor = 0.5 + (relativeFlow * 1.5) * particleSpeed;
        
        const linkId = `${link.id || (x1 + '-' + y1 + '-' + x2 + '-' + y2)}`;
        
        if (!particles[linkId]) {
            const totalBps = inBps + outBps + 0.001;
            // forward + backward never exceed particleCount, so the map-wide
            // cap holds even when both directions are active.
            const forwardCount = outBps > 0 ? Math.round(particleCount * (outBps / totalBps)) : 0;
            const backwardCount = inBps > 0 ? particleCount - forwardCount : 0;
            particles[linkId] = { forward: [], backward: [] };
            
            if (forwardCount > 0) {
                for (let i = 0; i < forwardCount; i++) {
                    particles[linkId].forward.push({
                        progress: (i / forwardCount),
                        speed: speedFactor * (0.8 + Math.random() * 0.4),
                        size: 2 + Math.random() * 2,
                        opacity: 0.6 + Math.random() * 0.4
                    });
                }
            }
            
            if (backwardCount > 0) {
                for (let i = 0; i < backwardCount; i++) {
                    particles[linkId].backward.push({
                        progress: (i / backwardCount),
                        speed: speedFactor * (0.8 + Math.random() * 0.4),
                        size: 2 + Math.random() * 2,
                        opacity: 0.6 + Math.random() * 0.4
                    });
                }
            }
        }
        
        const linkParticles = particles[linkId];
        
        drawCtx.save();
        if (linkParticles.forward && Array.isArray(linkParticles.forward)) {
            linkParticles.forward.forEach(particle => {
            particle.progress += (particle.speed * 0.005);
            if (particle.progress > 1) particle.progress -= 1;
            
            const pos = getPointOnPath(points, particle.progress);
            
            drawCtx.globalAlpha = particle.opacity * 0.3;
            drawCtx.fillStyle = '#00ff00';
            drawCtx.beginPath();
            drawCtx.arc(pos.x, pos.y, particle.size * 2, 0, Math.PI * 2);
            drawCtx.fill();
            drawCtx.globalAlpha = particle.opacity;
            drawCtx.fillStyle = '#40ff40';
            if (debugDots) drawDebugCross(drawCtx, pos);
            drawCtx.beginPath();
            drawCtx.arc(pos.x, pos.y, particle.size, 0, Math.PI * 2);
            drawCtx.fill();
            });
        }
        
        if (linkParticles.backward && Array.isArray(linkParticles.backward)) {
            linkParticles.backward.forEach(particle => {
            particle.progress += (particle.speed * 0.005);
            if (particle.progress > 1) particle.progress -= 1;
            
            const pos = getPointOnPath(points, 1 - particle.progress);
            
            drawCtx.globalAlpha = particle.opacity * 0.3;
            drawCtx.fillStyle = '#0080ff';
            drawCtx.beginPath();
            drawCtx.arc(pos.x, pos.y, particle.size * 2, 0, Math.PI * 2);
            drawCtx.fill();
            drawCtx.globalAlpha = particle.opacity;
            drawCtx.fillStyle = '#40a0ff';
            if (debugDots) drawDebugCross(drawCtx, pos);
            drawCtx.beginPath();
            drawCtx.arc(pos.x, pos.y, particle.size, 0, Math.PI * 2);
            drawCtx.fill();
            });
        }
        drawCtx.restore();
    }

    /**
     * Diagnostic cross at a canvas point (same coordinate space as the
     * particles). ?debugDots=1. Bright magenta so it can't be confused with
     * any flow color. If the crosses sit on the lines while the particles
     * don't, the viewer's environment is compositing the overlay canvas
     * off-position; if the crosses are off too, the geometry math is wrong.
     */
    function drawDebugCross(drawCtx, pos) {
        drawCtx.save();
        drawCtx.globalAlpha = 1;
        drawCtx.strokeStyle = '#ff00ff';
        drawCtx.lineWidth = 1;
        drawCtx.beginPath();
        drawCtx.moveTo(pos.x - 7, pos.y);
        drawCtx.lineTo(pos.x + 7, pos.y);
        drawCtx.moveTo(pos.x, pos.y - 7);
        drawCtx.lineTo(pos.x, pos.y + 7);
        drawCtx.stroke();
        drawCtx.restore();
    }
    // Overlay debug readout: transform + canvas metrics. Drawn in the
    // canvas's own coordinate space (identity transform) so it doesn't
    // track pan/zoom. Debug-only.
    function drawDebugTransformCenter(ctx, s) {
        if (!debugDots) return;
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.font = '11px monospace';
        ctx.fillStyle = '#ff00ff';
        ctx.fillText('debug: scale=' + s.toFixed(3) + ' ox=' + Math.round(viewOffsetX) + ' oy=' + Math.round(viewOffsetY) + ' dpr=' + window.devicePixelRatio, 8, 14);
        ctx.restore();
    }


    // On-screen diagnostic panel — ?debugDots=2. Dumps the whole render
    // (map data, live attachment, transport, RAF, transforms, canvas sizes)
    // without devtools, since their environment shows behaviors that differ
    // from every probe I can run.
    let debugPanelEl = null;
    let debugTickActive = false;
    function ensureDebugPanel() {
        if (debugPanelEl) return debugPanelEl;
        debugPanelEl = document.createElement('pre');
        debugPanelEl.id = 'debug-panel';
        debugPanelEl.style.cssText = 'position:fixed;top:0;left:0;z-index:99999;background:rgba(0,0,0,0.85);color:#0f0;font:10px/1.4 monospace;padding:8px;border-radius:0 0 6px 0;overflow:auto;max-height:50%;max-width:50%;pointer-events:none;white-space:pre;';
        document.body.appendChild(debugPanelEl);
        return debugPanelEl;
    }

    function updateDebugPanel() {
        if (!debugDots || debugDots !== '2') { if (debugPanelEl) { debugPanelEl.remove(); debugPanelEl = null; } return; }
        var el = ensureDebugPanel();
        var info = [];
        info.push('== WeathermapNG debug panel ==');
        info.push('href: ' + window.location.href);
        info.push('mapId: ' + (typeof mapId !== 'undefined' ? mapId : 'n/a'));
        info.push('mapData: nodes=' + (mapData?.nodes || []).length + ' links=' + (mapData?.links || []).length);
        var liveAttached = (mapData?.links || []).filter((l) => l.live).length;
        info.push('live attached to: ' + liveAttached + '/' + (mapData?.links || []).length + ' links');
        info.push('demoMode: ' + (typeof demoMode !== 'undefined' ? demoMode : 'n/a'));
        info.push('transport: ' + (typeof currentTransport !== 'undefined' ? currentTransport : 'n/a'));
        info.push('sseEnabled: ' + (typeof sseEnabled !== 'undefined' ? sseEnabled : 'n/a'));
        info.push('hasActiveTraffic: ' + (typeof hasActiveTraffic !== 'undefined' ? hasActiveTraffic : 'n/a'));
        info.push('RAF running: ' + (typeof animationId !== 'undefined' ? !!animationId : 'n/a'));
        info.push('flowAnimation: ' + (typeof flowAnimationEnabled !== 'undefined' ? flowAnimationEnabled : 'n/a'));
        info.push('particles cache: ' + Object.keys(typeof particles !== 'undefined' ? particles : {}).length);
        info.push('transform: scale=' + (typeof viewScale !== 'undefined' ? viewScale.toFixed(3) : '?') +
            ' ox=' + (typeof viewOffsetX !== 'undefined' ? Math.round(viewOffsetX) : '?') +
            ' oy=' + (typeof viewOffsetY !== 'undefined' ? Math.round(viewOffsetY) : '?'));
        var mc = document.getElementById('map-canvas'), oc = document.getElementById('overlay-canvas');
        info.push('static canvas: ' + (mc ? mc.width + 'x' + mc.height + ' css ' + mc.clientWidth + 'x' + mc.clientHeight : 'MISSING'));
        info.push('overlay canvas: ' + (oc ? oc.width + 'x' + oc.height + ' css ' + oc.clientWidth + 'x' + oc.clientHeight : 'MISSING'));
        info.push('overlay style.pos: ' + (oc ? getComputedStyle(oc).position + ' left=' + getComputedStyle(oc).left + ' top=' + getComputedStyle(oc).top : '?'));
        info.push('dpr: ' + window.devicePixelRatio);
        info.push('browser zoom: ' + Math.round((window.outerWidth / window.innerWidth) * 100) + '% (approx)');
        info.push('reducedMotion: ' + (typeof reducedMotion !== 'undefined' ? reducedMotion : 'n/a'));
        info.push('nodeById size: ' + (typeof nodeById !== 'undefined' ? nodeById.size : 'n/a'));
        info.push('pct labels config: show_pct=' + WMNG_CONFIG.show_percentages + ' show_bw=' + WMNG_CONFIG.show_bandwidth);
        var metrics = mapData.links.map((l) => getLinkMetric(l)).join(',');
        info.push('links live metrics: [' + metrics + ']');
        info.push('link styles: ' + mapData.links.map((l) => JSON.stringify(l.style || {})).join(' | '));
        el.textContent = info.join('\\n');
    }

    // Hook updateDebugPanel into the render cycle: after each renderOverlay
    // and after each applyLiveUpdate.
    (function () {
        var origRenderOverlay = renderOverlay;
        renderOverlay = function () {
            origRenderOverlay.apply(this, arguments);
            updateDebugPanel();
        };
        var origApplyLive = applyLiveUpdate;
        applyLiveUpdate = function (live) {
            origApplyLive.call(this, live);
            updateDebugPanel();
        };
    })();


    const defaultNodeStyle = mapData.options?.default_node_style || {};
    const defaultLinkStyle = mapData.options?.default_link_style || {};

    // Reusable threshold check: returns true if a CPU/MEM value exceeds
    // the warning threshold (second element of WMNG_CONFIG.thresholds).
    function warnThreshold(v) {
        return typeof v === 'number' && v >= ((WMNG_CONFIG.thresholds && WMNG_CONFIG.thresholds[1]) || 80);
    }

    function isWarningNode(node) {
        const status = node.status || 'unknown';
        return status === 'up' && (warnThreshold(node.metrics?.cpu) || warnThreshold(node.metrics?.mem));
    }

    function getNodeColor(node) {
        const colors = WMNG_CONFIG.colors || {};
        if (node?.meta?.color) return node.meta.color;

        const status = node.status || 'unknown';
        if (status === 'down') return colors.node_down || '#dc3545';
        if (isWarningNode(node)) return colors.node_warning || '#ffc107';
        if (status === 'up') return defaultNodeStyle.color || colors.node_up || '#28a745';
        return defaultNodeStyle.color || colors.node_unknown || '#6c757d';
    }

    function getLinkMetric(link) {
        const live = link.live || {};
        if (currentMetric === 'in') return (typeof live.in_bps === 'number') ? live.in_bps : null;
        if (currentMetric === 'out') return (typeof live.out_bps === 'number') ? live.out_bps : null;
        if (currentMetric === 'sum') {
            const a = (typeof live.in_bps === 'number') ? live.in_bps : 0;
            const b = (typeof live.out_bps === 'number') ? live.out_bps : 0;
            return (a + b) || null;
        }
        // percent - return the max of in/out bps for calculation
        const inBps = (typeof live.in_bps === 'number') ? live.in_bps : 0;
        const outBps = (typeof live.out_bps === 'number') ? live.out_bps : 0;
        return Math.max(inBps, outBps) || null;
    }

    function getLinkPct(link, metricBps) {
        // If we have a pre-calculated pct from live data, use it
        const live = link.live || {};
        if (typeof live.pct === 'number') return Math.max(0, Math.min(100, live.pct));

        // Otherwise calculate from bps and bandwidth
        if (typeof metricBps === 'number') {
            const bw = link.bandwidth_bps || link.bandwidth || null;
            if (bw) return Math.max(0, Math.min(100, (metricBps / bw) * 100));
            return null;
        }
        return null;
    }

    function getLinkColor(pct) {
        if (pct === null) return defaultLinkStyle.color || WMNG_CONFIG.colors.link_normal || '#28a745';
        const [t1, t2, t3] = WMNG_CONFIG.thresholds || [50, 80, 95];
        if (pct >= t2) return WMNG_CONFIG.colors.link_critical || '#dc3545';
        if (pct >= t1) return WMNG_CONFIG.colors.link_warning || '#ffc107';
        return WMNG_CONFIG.colors.link_normal || '#28a745';
    }

    // Single RAF loop helper. The loop redraws the overlay every frame
    // but only redraws the static (main canvas) layer when staticDirty.
    // When there is no active traffic (hasActiveTraffic === false) the
    // loop stops entirely to avoid burning a 60fps redraw cycle for a
    // static map. applyLiveUpdate() restarts the loop when traffic
    // reappears. When reduced-motion is preferred and flow animation is
    // disabled, the loop also stops (animationId nulled).
    function startAnimationLoop() {
        function tick() {
            animTick += 1;
            if (staticDirty) {
                renderMap(true);
            } else {
                renderOverlay();
            }
            const hasDownNode = Array.isArray(mapData.nodes) &&
                mapData.nodes.some(n => (n.status || 'unknown') === 'down');
            if ((hasActiveTraffic && (flowAnimationEnabled || !reducedMotion)) ||
                (hasDownNode && !reducedMotion)) {
                animationId = requestAnimationFrame(tick);
            } else {
                animationId = null;
            }
        }
        if (animationId) { cancelAnimationFrame(animationId); }
        animationId = requestAnimationFrame(tick);
    }

    // Live updates via SSE (fallback to polling)
    function startLiveUpdates() {
        updateTransportButton();
        if (sseEnabled) {
            startSSE();
        } else {
            startAutoUpdate();
        }
        const btn = document.getElementById('toggle-transport');
        btn.addEventListener('click', () => {
            if (currentTransport === 'sse') {
                stopSSE();
                sseEnabled = false;
                startAutoUpdate();
            } else {
                stopPolling();
                sseEnabled = true;
                startSSE();
            }
        });
        
        // Flow animation controls
        document.getElementById('toggle-flow').addEventListener('click', () => {
            flowAnimationEnabled = !flowAnimationEnabled;
            const btn = document.getElementById('toggle-flow');
            if (flowAnimationEnabled) {
                btn.classList.remove('btn-secondary');
                btn.classList.add('btn-primary');
            } else {
                btn.classList.remove('btn-primary');
                btn.classList.add('btn-secondary');
                particles = []; // Clear particles when disabled
            }
            // The static layer changes (solid line ↔ no line), so force a
            // full redraw. Then restart the RAF loop if appropriate.
            staticDirty = true;
            renderMap();
            if (!animationId && (hasActiveTraffic && (flowAnimationEnabled || !reducedMotion))) {
                startAnimationLoop();
            }
        });

        // Visualization settings menu toggle
        const options = document.getElementById('viz-options');
        const settings = document.getElementById('viz-settings');
        const menu = document.getElementById('viz-menu');
        function showSettings(open) {
            menu.hidden = !open;
            settings.setAttribute('aria-expanded', String(open));
        }
        settings.addEventListener('click', () => showSettings(menu.hidden));
        document.addEventListener('click', event => {
            if (!options.contains(event.target)) showSettings(false);
        });
        options.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || menu.hidden) return;
            event.stopPropagation();
            showSettings(false);
            settings.focus();
        });
        
        document.getElementById('particle-density').addEventListener('input', (e) => {
            particleDensity = parseFloat(e.target.value);
            document.getElementById('density-value').textContent = particleDensity.toFixed(1);
            particles = []; // Reset particles to apply new density
        });
        
        document.getElementById('particle-speed').addEventListener('input', (e) => {
            particleSpeed = parseFloat(e.target.value);
            document.getElementById('speed-value').textContent = particleSpeed.toFixed(1);
        });


        // Start animation loop — only needed when something actually animates.
        // When reduced-motion is preferred and flow is disabled, render once
        // and rely on live-update polls / manual interactions to re-render.
        startAnimationLoop();
    }

    function startSSE() {
        try {
            stopPolling();
            if (eventSourceRef) { try { eventSourceRef.close(); } catch {} }
            const url = `${baseUrl}/plugin/WeathermapNG/api/maps/${mapId}/sse?interval=${intervalSec}&max=${sseMax}`;
            const es = new EventSource(embedUrl(url));
            eventSourceRef = es;
            currentTransport = 'sse';
            updateTransportButton();
            es.onmessage = (e) => {
                try {
                    sseReconnectAttempts = 0; // Reset on successful message
                    const live = JSON.parse(e.data);
                    applyLiveUpdate(live);
                } catch {}
            };
            es.onerror = () => {
                es.close();
                eventSourceRef = null;
                // Try to reconnect if SSE was enabled
                if (sseEnabled && sseReconnectAttempts < maxReconnectAttempts) {
                    sseReconnectTimer = setTimeout(() => {
                        sseReconnectTimer = null;
                        if (sseEnabled) startSSE();
                    }, reconnectDelay);
                } else {
                    // Fall back to polling after max attempts
                    currentTransport = 'poll';
                    sseEnabled = false;
                    sseReconnectAttempts = 0;
                    startAutoUpdate();
                }
            };
        } catch (e) {
            currentTransport = 'poll';
            sseEnabled = false;
            startAutoUpdate();
        }
    }
    function stopSSE() {
        if (sseReconnectTimer) { clearTimeout(sseReconnectTimer); sseReconnectTimer = null; }
        if (eventSourceRef) {
            try { eventSourceRef.close(); } catch {}
            eventSourceRef = null;
        }
    }

    function applyLiveUpdate(live) {
        lastDataUpdate = Date.now();
        // Attach link live data by id
        if (live && live.links && Array.isArray(mapData.links)) {
            mapData.links.forEach(l => {
                const id = l.id ?? l.link_id ?? null;
                if (id && live.links[id]) {
                    l.live = live.links[id];
                }
            });
        }
        // Update node status by id
        if (live && live.nodes && Array.isArray(mapData.nodes)) {
            mapData.nodes.forEach(n => {
                const id = n.id ?? n.node_id ?? null;
                if (id && live.nodes[id]) {
                    n.status = live.nodes[id].status || n.status;
                    if (live.nodes[id].metrics) n.metrics = live.nodes[id].metrics;
                    // Attach aggregated traffic and expose a simple value for label
                    if (live.nodes[id].traffic) {
                        n.traffic = live.nodes[id].traffic;
                        const sum = Number(live.nodes[id].traffic.sum_bps || 0);
                        n.current_value = isFinite(sum) ? sum : null;
                    }
                }
            });
        }
        // Alert overlays
        if (live && live.alerts) {
            if (live.alerts.nodes && Array.isArray(mapData.nodes)) {
                mapData.nodes.forEach(n => {
                    const id = n.id ?? n.node_id ?? null;
                    n.alerts = (id && live.alerts.nodes[id]) ? live.alerts.nodes[id] : { count: 0, severity: 'ok' };
                });
            }
            if (live.alerts.links && Array.isArray(mapData.links)) {
                mapData.links.forEach(l => {
                    const id = l.id ?? l.link_id ?? null;
                    l.alerts = (id && live.alerts.links[id]) ? live.alerts.links[id] : { count: 0, severity: 'ok' };
                });
            }
        }
        // Nodes may have been added/removed by the live update; keep the
        // lookup map in sync before re-rendering.
        rebuildNodeIndex();
        staticDirty = true;
        // Compute whether any link has active traffic so the RAF loop
        // can pause when the map is idle (zero bps on every link).
        hasActiveTraffic = Array.isArray(mapData.links) &&
            mapData.links.some(l => (l.live?.in_bps > 0 || l.live?.out_bps > 0));
        renderMap();
        // Hit-test the new geometry even when the pointer hasn't moved.
        if (hoverPoint) updateHover(hoverPoint);
        // Restart the animation loop if traffic appeared or a down-node
        // pulse is needed while it was paused.
        const hasDownNode = Array.isArray(mapData.nodes) &&
            mapData.nodes.some(n => (n.status || 'unknown') === 'down');
        if ((hasActiveTraffic || hasDownNode) && !animationId) {
            startAnimationLoop();
        }
    }

    function updateStatus() {
        const statusBar = document.getElementById('status-bar');
        const lastUpdated = document.getElementById('last-updated');

        if (lastDataUpdate) {
            const seconds = Math.floor((Date.now() - lastDataUpdate) / 1000);
            if (seconds < 5) {
                lastUpdated.textContent = 'Just now';
            } else if (seconds < 60) {
                lastUpdated.textContent = `${seconds}s ago`;
            } else {
                const mins = Math.floor(seconds / 60);
                lastUpdated.textContent = `${mins}m ago`;
            }
        } else {
            lastUpdated.textContent = 'Waiting...';
        }
        statusBar.style.display = 'block';
    }

    function renderLegend() {
        const rows = document.getElementById('legend-rows');
        if (!rows) return;
        rows.innerHTML = '';
        const [t1, t2, t3] = WMNG_CONFIG.thresholds || [50,80,95];
        const items = [
            { c: WMNG_CONFIG.colors.link_normal || '#28a745', l: `< ${t1}%` },
            { c: WMNG_CONFIG.colors.link_warning || '#ffc107', l: `${t1}–${t2}%` },
            { c: WMNG_CONFIG.colors.link_critical || '#dc3545', l: `≥ ${t2}%` }
        ];
        items.forEach(it => {
            const div = document.createElement('div');
            div.style.display = 'flex';
            div.style.alignItems = 'center';
            div.style.gap = '6px';
            div.innerHTML = `<span style="display:inline-block; width:18px; height:10px; background:${escapeHtml(it.c)}; border:1px solid #999;"></span><span>${escapeHtml(it.l)}</span>`;
            rows.appendChild(div);
        });
        const metricLabel = document.createElement('div');
        metricLabel.style.marginTop = '6px';
        metricLabel.style.color = '#444';
        metricLabel.textContent = `Metric: ${currentMetric}`;
        rows.appendChild(metricLabel);
    }

    function exportPNG() {
        try {
            const out = document.createElement('canvas');
            out.width = canvas.width; out.height = canvas.height;
            const octx = out.getContext('2d');
            // Composite the static main canvas then the dynamic overlay.
            octx.drawImage(canvas, 0, 0);
            octx.drawImage(overlayCanvas, 0, 0);
            const a = document.createElement('a');
            a.href = out.toDataURL('image/png');
            a.download = `weathermap-${mapId}.png`;
            a.click();
        } catch (e) { console.error('Export failed', e); }
    }

    function buildMapSvg() {
        // mapData carries the live values applied by applyLiveUpdate();
        // the server-rendered EmbedData.liveData seeds the first export
        // before any live update has landed.
        return svgExport.build(mapData, mapDataIn.liveData || null, {
            colors: WMNG_CONFIG.colors,
            thresholds: WMNG_CONFIG.thresholds,
            link_style: WMNG_CONFIG.link_style,
            scale: scale,
            // Match the on-screen labels: the current metric and the same
            // show_percentages/show_bandwidth switches the canvas uses.
            metric: currentMetric,
            show_percentages: WMNG_CONFIG.show_percentages,
            show_bandwidth: WMNG_CONFIG.show_bandwidth
        });
    }

    function exportSVG() {
        try {
            const svg = buildMapSvg();
            const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `weathermap-${mapId}.svg`;
            a.click();
            // Revoke on a later tick so the download can start.
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (e) { console.error('SVG export failed', e); }
    }

    let pollTimer = null;
    function stopPolling() {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
    }

    function startAutoUpdate() {
        stopPolling();
        currentTransport = 'poll';
        updateTransportButton();
        fetchLiveUpdate();
        pollTimer = setInterval(() => {
            fetchLiveUpdate();
        }, intervalSec * 1000);
    }

    function fetchLiveUpdate() {
        fetch(embedUrl(`${baseUrl}/plugin/WeathermapNG/api/maps/${mapId}/live`))
            .then(response => {
                if (!response.ok) { console.warn('Live update failed: HTTP ' + response.status); return null; }
                return response.json();
            })
            .then(live => {
                if (live && !live.error) applyLiveUpdate(live);
            })
            .catch(error => {
                console.error('Error fetching live update:', error);
            });
    }

    function fetchMapData() {
        fetch(embedUrl(`${baseUrl}/plugin/WeathermapNG/api/maps/${mapId}/json`))
            .then(response => {
                if (!response.ok) { console.warn('Map data fetch failed: HTTP ' + response.status); return null; }
                return response.json();
            })
            .then(data => {
                if (data && !data.error) {
                    mapData = data;
                    rebuildNodeIndex();
                    lastDataUpdate = Date.now();
                    staticDirty = true;
                    renderMap();
                }
            })
            .catch(error => {
                console.error('Error updating map:', error);
            });
    }

    function showError(message) {
        document.getElementById('loading').style.display = 'none';
        document.getElementById('map-container').innerHTML = `
            <div class="error">
                <div>${escapeHtml(message)}</div>
            </div>
        `;
    }

    // Handle window resize
    window.addEventListener('resize', function() {
        if (canvas) {
            const container = document.getElementById('map-container');
            canvas.width = container.clientWidth;
            canvas.height = container.clientHeight;
            syncOverlayCanvas();
            staticDirty = true;
            renderMap();
        }
    });

    // Hover tooltip for link bandwidth
    function storeLinkGeom(link, x1, y1, x2, y2, pct, pathPoints) {
        const inBps = link.live?.in_bps ?? 0;
        const outBps = link.live?.out_bps ?? 0;
        const bandwidth = link.bandwidth_bps || link.bandwidth || null;
        const points = pathPoints || [{x:x1,y:y1},{x:x2,y:y2}];
        linkGeoms.push({x1,y1,x2,y2,pct,inBps,outBps,bandwidth,link,points});
    }

    function distToSegment(px, py, x1, y1, x2, y2) {
        const dx = x2 - x1, dy = y2 - y1;
        const len2 = dx*dx + dy*dy;
        if (len2 === 0) return Math.hypot(px - x1, py - y1);
        let t = ((px - x1)*dx + (py - y1)*dy) / len2;
        t = Math.max(0, Math.min(1, t));
        const projX = x1 + t*dx, projY = y1 + t*dy;
        return Math.hypot(px - projX, py - projY);
    }

    function distToPath(px, py, points) {
        let minDist = Infinity;
        for (let i = 1; i < points.length; i++) {
            const d = distToSegment(px, py, points[i-1].x, points[i-1].y, points[i].x, points[i].y);
            if (d < minDist) minDist = d;
        }
        return minDist;
    }

    function humanBits(v) {
        if (scale === 'bytes') {
            if (v >= 8e9) return (v/8e9).toFixed(2) + ' GB/s';
            if (v >= 8e6) return (v/8e6).toFixed(2) + ' MB/s';
            if (v >= 8e3) return (v/8e3).toFixed(2) + ' KB/s';
            return (v/8).toFixed(0) + ' B/s';
        }
        if (v >= 1e9) return (v/1e9).toFixed(2) + ' Gb/s';
        if (v >= 1e6) return (v/1e6).toFixed(2) + ' Mb/s';
        if (v >= 1e3) return (v/1e3).toFixed(2) + ' Kb/s';
        return v + ' b/s';
    }

    function updateTransportButton() {
        const btn = document.getElementById('toggle-transport');
        if (!btn) return;
        if (currentTransport === 'sse') {
            btn.textContent = `Live: SSE (${intervalSec}s)`;
        } else if (currentTransport === 'poll') {
            btn.textContent = `Live: Poll (${intervalSec}s)`;
        } else {
            btn.textContent = 'Live: …';
        }
    }

    // --- Graph hover popup state ---
    let graphHoverTimer = null;
    let graphHoverTarget = null; // { type: 'node'|'link', id, data }
    let graphHoverImg = null; // in-flight Image, aborted on new hover
    const graphPopup = document.getElementById('graph-popup');

    function hideGraphPopup() {
        if (graphHoverTimer) { clearTimeout(graphHoverTimer); graphHoverTimer = null; }
        graphHoverTarget = null;
        if (graphHoverImg) { graphHoverImg.src = ''; graphHoverImg = null; }
        if (graphPopup) graphPopup.style.display = 'none';
    }

    function showGraphPopup(target, pageX, pageY) {
        if (!graphsEnabled || !target || !graphPopup) return;

        const now = Math.floor(Date.now() / 1000);
        const from = now - 3600; // last 1 hour
        let imgSrc = null;
        let caption = '';

        if (target.type === 'node' && target.data.device_id) {
            imgSrc = `${graphBaseUrl}?type=device_bits&id=${target.data.device_id}&from=${from}&to=${now}`;
            caption = escapeHtml(target.data.label || target.data.device_name || 'Device ' + target.data.device_id);
        } else if (target.type === 'link') {
            const link = target.data;
            const portId = link.port_id_a || link.port_id_b || null;
            if (portId) {
                imgSrc = `${graphBaseUrl}?type=port_bits&id=${portId}&from=${from}&to=${now}`;
                const portName = link.source_port_name || link.destination_port_name || '';
                caption = escapeHtml(portName ? 'Port: ' + portName : 'Port ' + portId);
            }
        }

        if (!imgSrc) return;

        // Position popup, clamping to viewport
        const popupW = 420, popupH = 220;
        let px = pageX + 14;
        let py = pageY + 14;
        if (px + popupW > window.innerWidth) px = pageX - popupW - 14;
        if (py + popupH > window.innerHeight) py = pageY - popupH - 14;
        if (px < 4) px = 4;
        if (py < 4) py = 4;

        graphPopup.style.left = px + 'px';
        graphPopup.style.top = py + 'px';
        graphPopup.innerHTML = `<div class="graph-loading"><i class="fas fa-spinner fa-spin"></i> Loading graph…</div>`;
        graphPopup.style.display = 'block';

        // Abort any prior in-flight graph image before starting a new one.
        if (graphHoverImg) { graphHoverImg.src = ''; graphHoverImg = null; }

        const img = new Image();
        graphHoverImg = img;
        img.onload = () => {
            // Only update if this popup is still for the same target
            if (graphHoverTarget !== target || graphHoverImg !== img) return;
            graphHoverImg = null;
            graphPopup.innerHTML = '';
            graphPopup.appendChild(img);
            if (caption) {
                const cap = document.createElement('div');
                cap.className = 'graph-caption';
                cap.textContent = caption;
                graphPopup.appendChild(cap);
            }
        };
        img.onerror = () => { if (graphHoverImg === img) graphHoverImg = null; hideGraphPopup(); };
        img.src = imgSrc;
    }

    let hoverPoint = null;
    document.getElementById('map-canvas').addEventListener('mousemove', ({ clientX, clientY, pageX, pageY }) => {
        hoverPoint = { clientX, clientY, pageX, pageY };
        updateHover(hoverPoint);
    });

    function updateHover(e) {
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const mx = (x - viewOffsetX) / Math.max(0.0001, viewScale);
        const my = (y - viewOffsetY) / Math.max(0.0001, viewScale);
        // Node hover first
        let nbest = null; let nd = 1e9;
        for (const g of nodeGeoms) {
            const d = Math.hypot(mx - g.x, my - g.y) - g.r;
            if (d < nd && d < 8) { nd = d; nbest = g; }
        }
        let best = null, bestDist = 12; // threshold px
        if (!nbest) {
            for (const g of linkGeoms) {
                if (g.points && g.points.length > 2) {
                    const pts = g.points.map(p => ({
                        x: p.x * viewScale + viewOffsetX,
                        y: p.y * viewScale + viewOffsetY
                    }));
                    const d = distToPath(x, y, pts);
                    if (d < bestDist) { bestDist = d; best = g; }
                } else {
                    const lx1 = g.x1 * viewScale + viewOffsetX;
                    const ly1 = g.y1 * viewScale + viewOffsetY;
                    const lx2 = g.x2 * viewScale + viewOffsetX;
                    const ly2 = g.y2 * viewScale + viewOffsetY;
                    const d = distToSegment(x, y, lx1, ly1, lx2, ly2);
                    if (d < bestDist) { bestDist = d; best = g; }
                }
            }
        }
        const tooltip = document.getElementById('tooltip');
        // Determine new hover target for graph popup
        let newTarget = null;
        if (nbest) {
            const n = nbest.node;
            const t = n.traffic || {};
            tooltip.style.display = 'block';
            tooltip.style.left = (e.pageX + 10) + 'px';
            tooltip.style.top = (e.pageY + 10) + 'px';
            const sum = t.sum_bps ?? n.current_value ?? 0;
            const srcMap = { ports: 'ports', links: 'links', device: 'device', device_guess: 'device*', none: 'unknown' };
            const src = t.source ? (srcMap[t.source] || 'unknown') : 'unknown';
            const ping = pingLabel(n.metrics);
            const custom = customOidLabel(n.metrics);
            tooltip.innerHTML = `${escapeHtml(n.label || n.id)}<br>` +
              `In: ${humanBits(t.in_bps ?? 0)}<br>` +
              `Out: ${humanBits(t.out_bps ?? 0)}<br>` +
              `Total (In + Out): ${humanBits(sum ?? 0)}<br>` +
              `<span style="opacity:0.75;">Source: ${src}</span>` +
              (ping ? `<br>Poller to device: ${escapeHtml(ping)}` : '') +
              (custom ? `<br>${escapeHtml(custom)}` : '') +
              (n.alerts && n.alerts.count > 0
                ? `<br><span style="color:#ffc107;">⚠ ${n.alerts.count} alert${n.alerts.count > 1 ? 's' : ''} (${n.alerts.severity || 'warning'})</span>`
                : '');
            if (n.device_id) newTarget = { type: 'node', id: n.id, data: n };
        } else if (best) {
            tooltip.style.display = 'block';
            tooltip.style.left = (e.pageX + 10) + 'px';
            tooltip.style.top = (e.pageY + 10) + 'px';
            const pctVal = best.pct !== null ? Math.round(best.pct) + '%' : 'N/A';
            const bwLine = best.bandwidth ? `<br><span style="opacity:0.75;">Capacity: ${humanBits(best.bandwidth)}</span>` : '';
            tooltip.innerHTML = `<b>Utilization: ${pctVal}</b><br>` +
                `<span style="color:#40ff40;">▼</span> In: ${humanBits(best.inBps)}<br>` +
                `<span style="color:#40a0ff;">▲</span> Out: ${humanBits(best.outBps)}` + bwLine +
                endpointPings(best.link) +
                (best.link && best.link.alerts && best.link.alerts.count > 0
                  ? `<br><span style="color:#ffc107;">⚠ ${best.link.alerts.count} alert${best.link.alerts.count > 1 ? 's' : ''} (${best.link.alerts.severity || 'warning'})</span>`
                  : '');
            const link = best.link;
            if (link && (link.port_id_a || link.port_id_b)) newTarget = { type: 'link', id: link.id, data: link };
        } else {
            tooltip.style.display = 'none';
        }
        // Graph popup: schedule or cancel based on hover target
        if (newTarget) {
            const targetKey = newTarget.type + ':' + newTarget.id;
            const prevKey = graphHoverTarget ? graphHoverTarget.type + ':' + graphHoverTarget.id : null;
            if (targetKey !== prevKey) {
                hideGraphPopup();
                graphHoverTarget = newTarget;
                const px = e.pageX, py = e.pageY;
                graphHoverTimer = setTimeout(() => {
                    if (graphHoverTarget === newTarget) showGraphPopup(newTarget, px, py);
                }, 300);
            }
        } else {
            hideGraphPopup();
        }
    }

    document.getElementById('map-canvas').addEventListener('mouseleave', () => {
        hoverPoint = null;
        document.getElementById('tooltip').style.display = 'none';
        hideGraphPopup();
    });
    // Click: node → device page; else link → port graphs
    document.getElementById('map-canvas').addEventListener('click', (e) => {
        const rect = canvas.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;
        const mx = (x - viewOffsetX) / Math.max(0.0001, viewScale);
        const my = (y - viewOffsetY) / Math.max(0.0001, viewScale);
        // Alert badge hit detection (before node/link) — opens device alerts.
        for (const g of nodeGeoms) {
            const n = g.node;
            if (n.alerts && n.alerts.count > 0) {
                const bx = g.x + g.r - 3;
                const by = g.y - g.r + 3;
                if (Math.hypot(mx - bx, my - by) < 10) {
                    const did = n.device_id || n.deviceId || n.deviceid;
                    if (did) {
                        window.open(deviceBaseUrl + '/' + did + '/tab=alerts/', WMNG_CONFIG.linkTarget || '_blank');
                    }
                    return;
                }
            }
        }
        // Link alert badge hit detection (diamond at midpoint offset).
        for (const g of linkGeoms) {
            const link = g.link;
            if (link && link.alerts && link.alerts.count > 0) {
                const mid = getPathMidpoint(g.points);
                const bx = mid.x + 10;
                const by = mid.y - 10;
                if (Math.hypot(mx - bx, my - by) < 12) {
                    const srcId = link.source ?? link.src ?? link.source_id;
                    const srcNode = nodeById.get(srcId);
                    const did = srcNode && (srcNode.device_id || srcNode.deviceId || srcNode.deviceid);
                    if (did) {
                        window.open(deviceBaseUrl + '/' + did + '/tab=alerts/', WMNG_CONFIG.linkTarget || '_blank');
                    }
                    return;
                }
            }
        }
        for (const g of nodeGeoms) {
            if (Math.hypot(mx - g.x, my - g.y) <= g.r + 4) {
                const n = g.node;
                // Sub-map drill-down takes priority over device click-through.
                if (n.sub_map_id) {
                    navigateToSubMap(n.sub_map_id);
                    return;
                }
                const did = n.device_id || n.deviceId || n.deviceid;
                if (did) {
                    const url = deviceBaseUrl + '/' + did;
                    window.open(url, WMNG_CONFIG.linkTarget || '_blank');
                    return;
                }
            }
        }
        // Else link
        let best = null, bestDist = 10;
        for (const g of linkGeoms) {
            if (g.points && g.points.length > 2) {
                const pts = g.points.map(p => ({
                    x: p.x * viewScale + viewOffsetX,
                    y: p.y * viewScale + viewOffsetY
                }));
                const d = distToPath(x, y, pts);
                if (d < bestDist) { bestDist = d; best = g; }
            } else {
                const lx1 = g.x1 * viewScale + viewOffsetX;
                const ly1 = g.y1 * viewScale + viewOffsetY;
                const lx2 = g.x2 * viewScale + viewOffsetX;
                const ly2 = g.y2 * viewScale + viewOffsetY;
                const d = distToSegment(x, y, lx1, ly1, lx2, ly2);
                if (d < bestDist) { bestDist = d; best = g; }
            }
        }
        if (best && best.link) {
            const pA = best.link.port_id_a || null;
            const pB = best.link.port_id_b || null;
            const now = Math.floor(Date.now()/1000);
            const from = now - 86400;
            const openGraph = (portId) => {
                if (!portId) return;
                const url = graphBaseUrl + '?type=port_bits&id=' + portId + '&from=' + from + '&to=' + now;
                window.open(url, WMNG_CONFIG.linkTarget || '_blank');
            };
            if (pA) openGraph(pA);
            if (pB) openGraph(pB);
        }
    });
    function drawMinimap() {
        if (!minimap || !Array.isArray(mapData.nodes) || mapData.nodes.length === 0) return;

        // Calculate actual bounds from node positions
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        mapData.nodes.forEach(n => {
            const nx = (n.position?.x ?? n.x) || 0;
            const ny = (n.position?.y ?? n.y) || 0;
            minX = Math.min(minX, nx);
            minY = Math.min(minY, ny);
            maxX = Math.max(maxX, nx);
            maxY = Math.max(maxY, ny);
        });

        // Use larger of map dimensions or node extent (with padding)
        const padding = 50;
        const mw = Math.max(mapData.width || 800, maxX + padding);
        const mh = Math.max(mapData.height || 600, maxY + padding);

        const w = minimap.width, h = minimap.height;
        const s = Math.min(w/mw, h/mh);
        // Center the map in minimap
        const offsetX = (w - mw * s) / 2;
        const offsetY = (h - mh * s) / 2;
        const ctxm = minimap.getContext('2d');
        ctxm.clearRect(0,0,w,h);
        ctxm.fillStyle = '#fafafa'; ctxm.fillRect(0,0,w,h);

        // Draw map boundary
        ctxm.strokeStyle = '#ddd';
        ctxm.strokeRect(offsetX, offsetY, mw * s, mh * s);

        // Draw nodes
        mapData.nodes.forEach(n => {
            const x = offsetX + ((n.position?.x ?? n.x)||0) * s;
            const y = offsetY + ((n.position?.y ?? n.y)||0) * s;
            ctxm.fillStyle = getNodeColor(n);
            ctxm.beginPath();
            ctxm.arc(x, y, 3, 0, Math.PI * 2);
            ctxm.fill();
        });

        // Draw viewport rectangle (what's currently visible)
        if (viewScale > 0 && canvas) {
            const vpLeft = (-viewOffsetX / viewScale) * s + offsetX;
            const vpTop = (-viewOffsetY / viewScale) * s + offsetY;
            const vpWidth = (canvas.width / viewScale) * s;
            const vpHeight = (canvas.height / viewScale) * s;
            ctxm.strokeStyle = 'rgba(0, 123, 255, 0.8)';
            ctxm.lineWidth = 2;
            ctxm.strokeRect(vpLeft, vpTop, vpWidth, vpHeight);
            ctxm.lineWidth = 1;
        }

        // Border
        ctxm.strokeStyle = '#ccc'; ctxm.strokeRect(0,0,w,h);
    }

// ===== Nested maps / drill-down navigation =====

function navigateToSubMap(subMapId) {
    if (!subMapId) return;
    const url = new URL(window.location.href);
    // Swap the map id in the embed path, preserving query params (kiosk,
    // scale, sse, etc.). The embed URL shape is /plugin/WeathermapNG/embed/{id}.
    const parts = url.pathname.split('/');
    const embedIdx = parts.lastIndexOf('embed');
    if (embedIdx !== -1 && embedIdx < parts.length - 1) {
        parts[embedIdx + 1] = String(subMapId);
        url.pathname = parts.join('/');
        window.location.assign(embedUrl(url));
    } else {
        // Fallback: unknown URL shape — navigate to the plugin embed root.
        window.location.assign(embedUrl(`${baseUrl}/plugin/WeathermapNG/embed/${subMapId}`));
    }
}

function renderBreadcrumb() {
    const bar = document.getElementById('breadcrumb-bar');
    if (!bar) return;
    const crumb = mapData.breadcrumb;
    const parentId = mapData.parent_map_id;
    if (!Array.isArray(crumb) || crumb.length < 2) {
        // No hierarchy — hide unless there's a parent link to go back to.
        bar.hidden = !(typeof parentId === 'number' && parentId > 0);
        if (!bar.hidden && parentId) {
            bar.innerHTML = `<a href="#" data-crumb-id="${parentId}">↑ Parent map</a>`;
        }
        return;
    }
    const html = crumb.map((c, i) => {
        const isLast = i === crumb.length - 1;
        return isLast
            ? `<span class="crumb-here">${escapeHtml(c.title || c.name)}</span>`
            : `<a href="#" data-crumb-id="${c.id}">${escapeHtml(c.title || c.name)}</a><span class="crumb-sep">›</span>`;
    }).join('');
    bar.innerHTML = html;
    bar.hidden = false;
}

document.addEventListener('DOMContentLoaded', () => {
    const bar = document.getElementById('breadcrumb-bar');
    if (!bar) return;
    bar.addEventListener('click', (e) => {
        const link = e.target.closest('a[data-crumb-id]');
        if (!link) return;
        e.preventDefault();
        navigateToSubMap(parseInt(link.dataset.crumbId, 10));
    });
    // Breadcrumb is rendered after mapData is populated. In the normal flow
    // initCanvas() runs after mapData load; call it from DOMContentLoaded too
    // so polling-only flows still show the bar.
    if (mapData && (mapData.breadcrumb || mapData.parent_map_id)) {
        renderBreadcrumb();
    }
});

const _origApplyLiveUpdate = typeof applyLiveUpdate === 'function' ? applyLiveUpdate : null;
// Render the breadcrumb after the first map data build regardless of transport.
document.addEventListener('DOMContentLoaded', () => {
    const orig = fetchMapData;
    fetchMapData = function (...args) {
        const res = orig.apply(this, args);
        if (res && typeof res.then === 'function') {
            res.then(() => renderBreadcrumb()).catch(() => {});
        } else {
            renderBreadcrumb();
        }
        return res;
    };
});
