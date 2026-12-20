// TogOtter Watch Party Bridge v6.1 - Background (brings you back to the TogOtter tab)
var TOGOTTER_HOME = 'https://martkasobie.github.io/TogOtter/';

function focusTogOtter(host) {
    chrome.storage.local.get('veeveeTogTab', function (res) {
        var t = res && res.veeveeTogTab;
        var openNew = function () { chrome.tabs.create({ url: (t && t.url) || TOGOTTER_HOME }); };
        if (!t) { openNew(); return; }
        chrome.tabs.get(t.tabId, function (tab) {
            if (chrome.runtime.lastError || !tab) { openNew(); return; }   // TogOtter tab was closed
            try { chrome.tabs.update(t.tabId, { active: true }); } catch (e) {}
            try { chrome.windows.update(tab.windowId, { focused: true }); } catch (e) {}
            chrome.storage.local.set({ veeveeFocusShare: { at: Date.now(), host: String(host || '').slice(0, 80) } });
        });
    });
}

chrome.runtime.onMessage.addListener(function (msg, sender) {
    if (!msg || typeof msg !== 'object' || !sender || !sender.tab) return;
    if (msg.type === 'togotter-here') {
        // the TogOtter tab says where it is
        var url = String(sender.url || sender.tab.url || '').split('?')[0].split('#')[0];
        chrome.storage.local.set({ veeveeTogTab: { tabId: sender.tab.id, windowId: sender.tab.windowId, url: url, at: Date.now() } });
    } else if (msg.type === 'togotter-focus') {
        // the "Show this movie on TogOtter" button in a movie tab
        focusTogOtter(msg.host);
    }
});

// Toolbar button (like Teleparty): from the movie tab, go to TogOtter and show this movie to the room
if (chrome.action && chrome.action.onClicked) {
    chrome.action.onClicked.addListener(function (tab) {
        var host = '';
        try { host = new URL(tab.url).hostname; } catch (e) {}
        focusTogOtter(host);
    });
}
