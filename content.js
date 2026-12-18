// TogOtter Watch Party Bridge v5.6 - Isolated Content Script (relay between TogOtter tab and streaming tab)
(function () {
    'use strict';
    if (window.__veeveeContentLoaded) return;
    window.__veeveeContentLoaded = true;

    var VERSION = (function () {
        try { return chrome.runtime.getManifest().version; } catch (e) { return '5.6'; }
    })();

    function isVeeVeePage() {
        return !!(document.getElementById('stage-container') && document.getElementById('main-screen-video'));
    }

    function extensionAlive() {
        try { return !!(chrome.runtime && chrome.runtime.id); } catch (e) { return false; }
    }

    function safeSet(obj) {
        if (!extensionAlive()) return;
        try {
            var p = chrome.storage.local.set(obj);
            if (p && typeof p.catch === 'function') p.catch(function () {});
        } catch (e) {}
    }

    function announce() {
        if (isVeeVeePage()) window.postMessage({ type: 'VEEVEE_EXTENSION_READY', version: VERSION }, '*');
    }

    announce();

    function tellBackground(msg) {
        if (!extensionAlive()) return;
        try {
            var r = chrome.runtime.sendMessage(msg);
            if (r && typeof r.catch === 'function') r.catch(function () {});
        } catch (e) {}
    }

    // ---------- TogOtter tab: say where it is ----------
    if (isVeeVeePage()) {
        tellBackground({ type: 'togotter-here' });
        setInterval(function () { tellBackground({ type: 'togotter-here' }); }, 15000);
    }

    // ---------- Movie tab: "Watch on TogOtter" button next to the player's own controls (like Teleparty) ----------
    // Shows over the bottom-right of the movie, appears with the player controls (mouse move or pause)
    // and stays hidden only while TogOtter is already showing a movie.
    var pill = null;
    var pillClosed = false;
    var lastMouseAt = 0;
    var togState = null;
    var lastTele = null;
    // every <video>, also inside open shadow roots (Disney+ keeps its player there)
    function allVideos(root, out, depth) {
        out = out || []; depth = depth || 0;
        if (!root || depth > 6) return out;
        var vids = root.querySelectorAll ? root.querySelectorAll('video') : [];
        for (var i = 0; i < vids.length; i++) out.push(vids[i]);
        var all = root.querySelectorAll ? root.querySelectorAll('*') : [];
        for (var j = 0; j < all.length; j++) if (all[j].shadowRoot) allVideos(all[j].shadowRoot, out, depth + 1);
        return out;
    }
    var videoCache = null, videoCacheAt = 0;
    function biggestVideo() {
        if (videoCache && videoCache.isConnected && Date.now() - videoCacheAt < 3000) return videoCache;
        var best = null, bestArea = 0;
        var vids = allVideos(document);
        for (var i = 0; i < vids.length; i++) {
            var r = vids[i].getBoundingClientRect();
            var area = Math.max(0, r.width) * Math.max(0, r.height);
            if (area > bestArea) { bestArea = area; best = vids[i]; }
        }
        videoCache = best; videoCacheAt = Date.now();
        return best;
    }
    function pillParent() { return document.fullscreenElement || document.body; }
    function ensurePill() {
        if (pill) return pill;
        pill = document.createElement('div');
        pill.setAttribute('role', 'group');
        pill.style.cssText = 'position:fixed;z-index:2147483647;display:flex;align-items:center;gap:2px;padding:4px;border-radius:999px;' +
            'background:rgba(19,17,28,.86);box-shadow:0 8px 24px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.14);transition:opacity .25s ease;font:700 14px/1.1 system-ui,sans-serif;';
        pill.innerHTML =
            '<button type="button" data-go="1" aria-label="Watch this movie together on TogOtter" style="all:unset;cursor:pointer;display:flex;align-items:center;gap:8px;padding:8px 14px 8px 10px;border-radius:999px;' +
            'background:linear-gradient(90deg,#F472B6,#C084FC);color:#13111C;">' +
            '<span style="width:22px;height:22px;border-radius:999px;background:#13111C;color:#F472B6;display:flex;align-items:center;justify-content:center;font-size:12px">&#9654;</span>' +
            '<span>Watch on TogOtter</span></button>' +
            '<button type="button" data-close="1" aria-label="Hide" title="Hide" style="all:unset;cursor:pointer;color:#B8AECF;font-size:18px;padding:4px 10px">&times;</button>';
        pill.addEventListener('click', function (e) {
            var t = e.target.closest ? e.target.closest('button') : null;
            if (!t) return;
            e.stopPropagation();
            if (t.getAttribute('data-close')) { pillClosed = true; pill.remove(); return; }
            tellBackground({ type: 'togotter-focus', host: location.hostname });
        }, true);
        pill.addEventListener('mousemove', function () { lastMouseAt = Date.now(); });
        return pill;
    }
    var STREAMING_HOST = /(^|\.)(netflix\.com|disneyplus\.com|max\.com|hbomax\.com|primevideo\.com|amazon\.[a-z.]+|hulu\.com|paramountplus\.com|skyshowtime\.com|canalplus\.com|player\.pl|appletv\.apple\.com|tv\.apple\.com)$/i;
    function isMovie(v) {
        if (!v) return false;
        // what the bridge reports (works on any site)
        if (lastTele && Date.now() - lastTele.at < 6000 && lastTele.duration > 300) return true;
        // streaming sites often report no real length (endless stream): a big player on a streaming site is enough
        if (!STREAMING_HOST.test(location.hostname)) return false;
        var r = v.getBoundingClientRect();
        return v.readyState >= 1 && r.width >= window.innerWidth * 0.45 && r.height >= window.innerHeight * 0.35;
    }
    function isPaused(v) {
        if (lastTele && Date.now() - lastTele.at < 6000) return lastTele.paused;
        return !!(v && v.paused);
    }
    function updatePill() {
        if (isVeeVeePage()) return;
        var sharingNow = togState && Date.now() - togState.at < 30000 && togState.sharing;
        var cand = !pillClosed && !sharingNow ? biggestVideo() : null;
        var v = isMovie(cand) ? cand : null;
        if (!v) { if (pill && pill.parentNode) pill.remove(); return; }
        var el = ensurePill();
        if (el.parentNode !== pillParent()) pillParent().appendChild(el);
        var r = v.getBoundingClientRect();
        var right = Math.max(12, window.innerWidth - Math.min(window.innerWidth, r.right) + 24);
        var bottom = Math.max(12, window.innerHeight - Math.min(window.innerHeight, r.bottom) + 120);   // just above the player's control bar
        el.style.right = right + 'px';
        el.style.bottom = bottom + 'px';
        // visible together with the player controls: while the mouse moves, or when paused
        var awake = Date.now() - lastMouseAt < 3500 || isPaused(v);
        el.style.opacity = awake ? '1' : '0';
        el.style.pointerEvents = awake ? 'auto' : 'none';
    }
    if (!isVeeVeePage()) {
        try {
            chrome.storage.local.get('veeveeTogState', function (res) { togState = (res && res.veeveeTogState) || null; updatePill(); });
        } catch (e) {}
        ['mousemove', 'pointermove', 'keydown', 'touchstart'].forEach(function (ev) {
            document.addEventListener(ev, function () { lastMouseAt = Date.now(); updatePill(); }, { passive: true, capture: true });
        });
        document.addEventListener('fullscreenchange', updatePill);
        window.addEventListener('resize', updatePill);
        setInterval(updatePill, 500);
    }

    window.addEventListener('message', function (event) {
        if (event.source !== window) return;
        var data = event.data;
        if (!data || typeof data !== 'object') return;

        // TogOtter tab -> extension
        if (data.type === 'VEEVEE_EXTENSION_PING' && isVeeVeePage()) {
            announce();
        } else if (data.type === 'VEEVEE_EXTENSION_COMMAND' && isVeeVeePage()) {
            safeSet({
                veeveeCommand: {
                    action: data.action,
                    value: data.value === undefined ? null : data.value,
                    target: data.target || null,
                    timestamp: Date.now() + Math.random()
                }
            });
        }
        else if (data.type === 'VEEVEE_TOGOTTER_STATE' && isVeeVeePage()) {
            safeSet({ veeveeTogState: { inRoom: !!data.inRoom, sharing: !!data.sharing, at: Date.now() } });
        }
        // Streaming tab (page-bridge.js) -> extension
        else if (data.type === 'VEEVEE_MAIN_WORLD_TELEMETRY' && data.payload && !isVeeVeePage()) {
            safeSet({ veeveeTelemetry: Object.assign({}, data.payload, { timestamp: Date.now() }) });
            lastTele = { duration: Number(data.payload.duration) || 0, paused: !!data.payload.paused, at: Date.now() };
            updatePill();
        }
    });

    try {
        chrome.storage.onChanged.addListener(function (changes, areaName) {
            if (areaName !== 'local') return;

            // Command -> streaming tab (page-bridge.js decides if the command is for this tab)
            if (changes.veeveeCommand && changes.veeveeCommand.newValue && !isVeeVeePage()) {
                window.postMessage({ type: 'VEEVEE_MAIN_WORLD_EXEC', cmd: changes.veeveeCommand.newValue }, '*');
            }

            if (changes.veeveeTogState && !isVeeVeePage()) {
                togState = changes.veeveeTogState.newValue || null;
                updatePill();
            }

            // A movie tab asked to come back and share it
            if (changes.veeveeFocusShare && changes.veeveeFocusShare.newValue && isVeeVeePage()) {
                window.postMessage({ type: 'VEEVEE_FOCUS_SHARE', host: changes.veeveeFocusShare.newValue.host || '' }, '*');
            }

            // Telemetry -> TogOtter tab
            if (changes.veeveeTelemetry && changes.veeveeTelemetry.newValue && isVeeVeePage()) {
                window.postMessage({ type: 'VEEVEE_EXTENSION_TELEMETRY', telemetry: changes.veeveeTelemetry.newValue }, '*');
            }
        });
    } catch (e) {}
})();
