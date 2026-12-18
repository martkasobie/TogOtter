// TogOtter Watch Party Bridge v5.3 - Isolated Content Script (relay between TogOtter tab and streaming tab)
(function () {
    'use strict';
    if (window.__veeveeContentLoaded) return;
    window.__veeveeContentLoaded = true;

    var VERSION = (function () {
        try { return chrome.runtime.getManifest().version; } catch (e) { return '5.3'; }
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

    // ---------- Movie tab: "Show this on TogOtter" button while the movie plays and nobody shares it ----------
    var pill = null;
    var pillClosed = false;
    var lastPlayingAt = 0;
    var togState = null;
    function pillParent() { return document.fullscreenElement || document.body; }
    function ensurePill() {
        if (pill) return pill;
        pill = document.createElement('button');
        pill.type = 'button';
        pill.setAttribute('aria-label', 'Show this movie on TogOtter');
        pill.style.cssText = 'position:fixed;top:18px;left:50%;transform:translateX(-50%);z-index:2147483647;display:flex;align-items:center;gap:10px;' +
            'padding:12px 20px;border:0;border-radius:999px;cursor:pointer;font:700 15px/1.2 system-ui,sans-serif;color:#13111C;text-align:left;' +
            'background:linear-gradient(90deg,#F472B6,#C084FC);box-shadow:0 10px 30px rgba(0,0,0,.45);';
        pill.innerHTML = '<span style="font-size:18px">&#9654;</span><span>Show this movie on TogOtter<br><span style="font-weight:600;font-size:12px;opacity:.8">Click, then pick this tab once</span></span>' +
            '<span data-close="1" style="margin-left:6px;font-size:20px;opacity:.7" title="Hide">&times;</span>';
        pill.addEventListener('click', function (e) {
            if (e.target && e.target.getAttribute && e.target.getAttribute('data-close')) { pillClosed = true; pill.remove(); return; }
            tellBackground({ type: 'togotter-focus', host: location.hostname });
        });
        return pill;
    }
    function updatePill() {
        if (isVeeVeePage()) return;
        var now = Date.now();
        var show = !pillClosed && togState && now - togState.at < 20000 && togState.inRoom && !togState.sharing && now - lastPlayingAt < 4000;
        if (show) {
            var el = ensurePill();
            if (el.parentNode !== pillParent()) pillParent().appendChild(el);
        } else if (pill && pill.parentNode) {
            pill.remove();
        }
    }
    if (!isVeeVeePage()) {
        try {
            chrome.storage.local.get('veeveeTogState', function (res) { togState = (res && res.veeveeTogState) || null; updatePill(); });
        } catch (e) {}
        document.addEventListener('fullscreenchange', updatePill);
        setInterval(updatePill, 1500);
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
            if (!data.payload.paused && data.payload.duration > 60) lastPlayingAt = Date.now();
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
