// TogOtter Watch Party Bridge v5.2 - Background (brings you back to the TogOtter tab)
chrome.runtime.onMessage.addListener(function (msg, sender) {
    if (!msg || typeof msg !== 'object' || !sender || !sender.tab) return;
    if (msg.type === 'togotter-here') {
        // the TogOtter tab says where it is
        chrome.storage.local.set({ veeveeTogTab: { tabId: sender.tab.id, windowId: sender.tab.windowId, at: Date.now() } });
    } else if (msg.type === 'togotter-focus') {
        // a movie tab asks to go back to TogOtter to share it
        chrome.storage.local.get('veeveeTogTab', function (res) {
            var t = res && res.veeveeTogTab;
            if (!t) return;
            try { chrome.tabs.update(t.tabId, { active: true }); } catch (e) {}
            try { chrome.windows.update(t.windowId, { focused: true }); } catch (e) {}
            chrome.storage.local.set({ veeveeFocusShare: { at: Date.now(), host: String(msg.host || '').slice(0, 80) } });
        });
    }
});
