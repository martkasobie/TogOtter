// TogOtter Watch Party Bridge v6.0 - Isolated Content Script (relay between TogOtter tab and streaming tab)
(function () {
    'use strict';
    if (window.__veeveeContentLoaded) return;
    window.__veeveeContentLoaded = true;

    var VERSION = (function () {
        try { return chrome.runtime.getManifest().version; } catch (e) { return '6.0'; }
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
    var pillVideo = null, pillVideoKey = '', pillWakeUntil = 0;
    var pillShown = false;      // the otter peeks in only the first time, later the card just fades in
    var pillRoot = null;
    var CSS =
        ':host{all:initial}' +
        '.w{position:relative;display:flex;flex-direction:column;align-items:flex-end;font:600 13px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;color:#EDE7F6;transform-origin:100% 100%}' +
        '.top{display:flex;align-items:flex-end;gap:6px}' +
        '.peek{width:108px;height:104px;overflow:hidden;position:relative;margin-right:10px;margin-bottom:-2px}' +
        '.ot{position:absolute;left:6px;bottom:2px;width:96px;height:96px;cursor:pointer;filter:drop-shadow(0 5px 9px rgba(0,0,0,.45));transform-origin:50% 92%;animation:bob 3.2s ease-in-out infinite}' +
        '.w.enter .ot{animation:peek 1.1s cubic-bezier(.3,1.5,.5,1) both,bob 3.2s 1.3s ease-in-out infinite}' +
        '.ot.react{animation:wig .55s ease-in-out}' +
        '.sp{position:absolute;width:12px;height:12px;pointer-events:none;opacity:0;animation:tw 2.2s ease-in-out infinite}' +
        '.sp:before,.sp:after{content:"";position:absolute;left:5px;top:0;width:2px;height:12px;background:#FDE68A;border-radius:2px}.sp:after{transform:rotate(90deg)}' +
        '.s1{left:0;top:14px;animation-delay:.4s}.s2{right:2px;top:30px;animation-delay:1.3s}' +
        '.bub{position:relative;background:#fff;color:#2b1a35;font-weight:700;font-size:13px;padding:8px 12px;border-radius:16px;box-shadow:0 8px 20px rgba(0,0,0,.35);white-space:nowrap;margin-bottom:44px}' +
        '.bub:after{content:"";position:absolute;right:-7px;bottom:12px;border-left:10px solid #fff;border-top:7px solid transparent;border-bottom:7px solid transparent}' +
        '.w.enter .bub{animation:pop .45s .85s cubic-bezier(.3,1.6,.5,1) both}' +
        '.card{position:relative;z-index:1;background:rgba(19,17,28,.94);border:1px solid #352F4B;border-radius:16px;padding:10px 12px 12px;box-shadow:0 10px 26px rgba(0,0,0,.45);min-width:210px}' +
        '.w.enter .card{animation:rise .4s .15s ease-out both}' +
        '.who{display:flex;align-items:center;gap:7px;font-size:12.5px;font-weight:700;margin:0 26px 9px 0;white-space:nowrap}' +
        '.live{width:7px;height:7px;border-radius:50%;background:#34D399;box-shadow:0 0 0 3px rgba(52,211,153,.25);flex:none;animation:pulse 1.4s infinite}' +
        '.live.off{background:#A79FBF;box-shadow:none;animation:none}' +
        '.dots{display:flex}.dots i{width:20px;height:20px;border-radius:50%;border:2px solid #13111C;margin-left:-6px;display:grid;place-items:center;font-style:normal;font-size:9px;font-weight:800;color:#1a1020}.dots i:first-child{margin-left:0}' +
        '.go{all:unset;box-sizing:border-box;width:100%;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:7px;border-radius:999px;padding:9px 15px 9px 13px;font-weight:800;font-size:13.5px;color:#1a1020;' +
            'background:linear-gradient(135deg,#F9A8D4,#F472B6 55%,#C084FC);box-shadow:0 6px 18px rgba(244,114,182,.45),inset 0 1px 0 rgba(255,255,255,.5)}' +
        '.go:hover{filter:brightness(1.06)}.go:active{transform:scale(.98)}.go:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
        '.go svg{width:13px;height:13px}' +
        '.x{all:unset;position:absolute;top:3px;right:4px;width:28px;height:28px;border-radius:50%;color:#D6CDEA;font-size:18px;line-height:28px;text-align:center;cursor:pointer}.x:hover{background:#352F4B;color:#fff}.x:focus-visible{outline:2px solid #fff}' +
        '@keyframes peek{0%{transform:translateY(104px)}55%{transform:translateY(-10px)}75%{transform:translateY(2px)}100%{transform:none}}' +
        '@keyframes bob{0%,100%{transform:rotate(0)}25%{transform:rotate(-3deg)}75%{transform:rotate(3deg)}}' +
        '@keyframes wig{0%,100%{transform:rotate(0)}25%{transform:rotate(-8deg)}50%{transform:rotate(7deg)}75%{transform:rotate(-4deg)}}' +
        '@keyframes tw{0%,100%{opacity:0;transform:scale(.4)}50%{opacity:1;transform:scale(1)}}' +
        '@keyframes pop{from{opacity:0;transform:scale(.5) translateX(20px)}to{opacity:1;transform:none}}' +
        '@keyframes rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}' +
        '@keyframes pulse{50%{box-shadow:0 0 0 6px rgba(52,211,153,0)}}' +
        '@media (prefers-reduced-motion:reduce){*{animation:none!important}}';
    function otterUrl() { try { return chrome.runtime.getURL('ticket.webp'); } catch (e) { return ''; } }
    function ensurePill() {
        if (pill) return pill;
        pill = document.createElement('div');
        pill.style.cssText = 'position:fixed;z-index:2147483647;transition:opacity .25s ease;';
        pillRoot = pill.attachShadow({ mode: 'closed' });
        pillRoot.innerHTML = '<style>' + CSS + '</style>' +
            '<div class="w" role="group" aria-label="TogOtter">' +
              '<div class="top">' +
                '<div class="bub">Psst&hellip; watch together?</div>' +
                '<div class="peek"><img class="ot" alt="TogOtter otter with an Admit One ticket"><span class="sp s1"></span><span class="sp s2"></span></div>' +
              '</div>' +
              '<div class="card">' +
                  '<button type="button" class="x" data-close="1" aria-label="Hide" title="Hide">&times;</button>' +
                  '<div class="who"><span class="live"></span><span class="dots"></span><span class="txt"></span></div>' +
                  '<button type="button" class="go" data-go="1" aria-label="Watch this movie together on TogOtter">' +
                    '<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="7 4 20 12 7 20" fill="currentColor"/></svg>Watch on TogOtter</button>' +
              '</div>' +
            '</div>';
        var img = pillRoot.querySelector('.ot');
        img.onerror = function () { var pk = pillRoot.querySelector('.peek'); if (pk) pk.style.display = 'none'; var bb = pillRoot.querySelector('.bub'); if (bb) bb.style.marginBottom = '8px'; };
        img.src = otterUrl();
        img.addEventListener('mouseenter', function () { img.classList.remove('react'); void img.offsetWidth; img.classList.add('react'); });
        img.addEventListener('animationend', function (e) { if (e.animationName === 'wig') img.classList.remove('react'); });
        // keyboard (Enter / Space on a focused button) still arrives here
        pillRoot.addEventListener('click', function (e) { var t = e.target && e.target.closest ? e.target.closest('button,.ot') : null; if (t) { e.stopPropagation(); pillAction(t); } }, true);
        pill.addEventListener('mousemove', function () { lastMouseAt = Date.now(); });
        return pill;
    }
    var lastActionAt = 0;
    function pillAction(t) {
        if (!t || Date.now() - lastActionAt < 500) return;
        lastActionAt = Date.now();
        if (t.getAttribute('data-close')) { closePill(); return; }
        tellBackground({ type: 'togotter-focus', host: location.hostname });
    }
    function closePill() {
        pillClosed = true;
        if (pill) { pill.style.opacity = '0'; pill.style.pointerEvents = 'none'; setTimeout(function () { if (pill && pill.parentNode) pill.remove(); }, 260); }
    }
    // Players (Netflix, Max…) often catch clicks on the whole page before they reach anything else, so the
    // × and the button could do nothing. We listen first, on the window, and handle presses on our card there.
    function pressedInPill(e) {
        if (!pill || !pill.isConnected || !pillRoot) return null;
        var path = e.composedPath ? e.composedPath() : [];
        if (path.indexOf(pill) === -1) return null;
        var el = (e.type === 'click' && e.detail === 0) ? pillRoot.activeElement : pillRoot.elementFromPoint(e.clientX, e.clientY);
        return { el: el && el.closest ? el.closest('button,.ot') : null };
    }
    function onPress(e, type) {
        var hit = pressedInPill(e);
        if (!hit) return;
        e.stopImmediatePropagation();          // the player never sees presses on our card (no pause, no full screen)
        if (type === 'pointerup' || type === 'click') pillAction(hit.el);
    }
    if (!isVeeVeePage()) {
        // early.js (runs when the page starts) calls this before the player's own listeners;
        // without it (extension just reloaded, page not) we listen ourselves
        globalThis.__togotterPress = onPress;
        if (!globalThis.__togotterEarly) {
            ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchend'].forEach(function (type) {
                window.addEventListener(type, function (e) { onPress(e, type); }, true);
            });
        }
    }
    // "2 friends waiting in your room" from what the TogOtter tab last told us
    var lastWhoKey = '';
    function renderWho() {
        if (!pillRoot) return;
        var fresh = togState && Date.now() - togState.at < 30000;
        var n = fresh && togState.inRoom ? Math.max(0, togState.waiting | 0) : 0;
        var people = fresh && Array.isArray(togState.people) ? togState.people.slice(0, 3) : [];
        var text = n > 0 ? (n === 1 ? '1 friend waiting in your room' : n + ' friends waiting in your room')
            : (fresh && togState.inRoom ? 'Your room is open' : 'Start a room, invite friends');
        var key = text + '|' + people.map(function (p) { return p.i + p.c; }).join(',');
        if (key === lastWhoKey) return;
        lastWhoKey = key;
        pillRoot.querySelector('.txt').textContent = text;
        pillRoot.querySelector('.live').className = 'live' + (n > 0 ? '' : ' off');
        var dots = pillRoot.querySelector('.dots');
        dots.textContent = '';
        if (n > 0) people.forEach(function (p) {
            var i = document.createElement('i');
            i.textContent = String(p.i || '').slice(0, 2).toUpperCase();
            i.style.background = /^#[0-9a-fA-F]{3,8}$/.test(p.c || '') ? p.c : '#C084FC';
            dots.appendChild(i);
        });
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
        renderWho();
        var r = v.getBoundingClientRect();
        var right = Math.max(12, window.innerWidth - Math.min(window.innerWidth, r.right) + 24);
        var bottom = Math.max(12, window.innerHeight - Math.min(window.innerHeight, r.bottom) + 120);   // just above the player's control bar
        el.style.right = right + 'px';
        el.style.bottom = bottom + 'px';
        // visible together with the player controls: while the mouse moves, or when paused
        // a new movie: show the card right away for a few seconds, without waiting for the mouse
        var vkey = v.currentSrc || v.src || 'stream';
        if (v !== pillVideo || vkey !== pillVideoKey) { pillVideo = v; pillVideoKey = vkey; pillWakeUntil = Date.now() + 9000; }
        var awake = Date.now() - lastMouseAt < 3500 || Date.now() < pillWakeUntil || isPaused(v);
        el.style.opacity = awake ? '1' : '0';
        el.style.pointerEvents = awake ? 'auto' : 'none';
        // the otter peeks in the first time the card shows up
        if (awake && !pillShown) {
            pillShown = true;
            var w = pillRoot.querySelector('.w');
            w.classList.add('enter');
            setTimeout(function () { w.classList.remove('enter'); }, 2400);
        }
        // smaller on a small player (e.g. not in full screen on a laptop)
        var sc = r.height < 420 ? 0.8 : 1;
        pillRoot.querySelector('.w').style.transform = sc === 1 ? '' : 'scale(' + sc + ')';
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
            var ppl = Array.isArray(data.people) ? data.people.slice(0, 3).map(function (p) {
                return { i: String((p && p.i) || '').slice(0, 2), c: String((p && p.c) || '').slice(0, 9) };
            }) : [];
            safeSet({ veeveeTogState: { inRoom: !!data.inRoom, sharing: !!data.sharing, waiting: Math.max(0, Math.min(99, data.waiting | 0)), people: ppl, at: Date.now() } });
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
